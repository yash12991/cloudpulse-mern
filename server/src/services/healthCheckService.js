import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { syncServiceHealth } from './healthSyncService.js';
import { safeFetch, readBoundedJson } from '../utils/ssrfGuard.js';

const AUTO_PREFIX = '[Auto-Monitor]';
const CONCURRENCY_LIMIT = 5;
const DEFAULT_FAILURE_THRESHOLD = 2;
const inFlightChecks = new Map();

function getFailureThreshold() {
  const parsed = Number.parseInt(process.env.AUTO_MONITOR_FAILURE_THRESHOLD || '', 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_FAILURE_THRESHOLD;
}

/**
 * Ping a service's healthUrl with SSRF protection and deduplicated concurrent execution.
 */
export function checkSingleService(service) {
  if (!service?.healthUrl) return Promise.resolve(null);

  const key = service._id.toString();
  if (inFlightChecks.has(key)) {
    return inFlightChecks.get(key);
  }

  const promise = performHealthCheck(service).finally(() => {
    inFlightChecks.delete(key);
  });
  inFlightChecks.set(key, promise);
  return promise;
}

async function performHealthCheck(service) {
  const startedAt = Date.now();
  let ok = false;
  let statusCode = 0;
  let errorDetail = '';
  let subServices = [];

  try {
    const response = await safeFetch(service.healthUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'CloudPulse-Monitor/1.0' },
    });
    statusCode = response.status;
    ok = response.ok;

    const contentType = response.headers?.get?.('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = await readBoundedJson(response).catch(() => null);
      if (body && body.services && typeof body.services === 'object') {
        subServices = Object.entries(body.services).map(([name, val]) => ({
          name: String(name).slice(0, 40),
          status: String(val).slice(0, 24),
        }));
        const failingSub = subServices.find(
          (s) => !['ok', 'up', 'operational'].includes(s.status.toLowerCase())
        );
        if (failingSub) {
          ok = false;
          errorDetail = `Sub-service "${failingSub.name}" reported ${failingSub.status}`;
        }
      }
    }

    if (!ok && !errorDetail) {
      errorDetail = `Endpoint returned HTTP ${statusCode}`;
    }
  } catch (err) {
    errorDetail = err.name === 'TimeoutError' ? 'Request timed out after 5s' : err.message;
  }

  const responseTimeMs = Date.now() - startedAt;
  const threshold = getFailureThreshold();
  const nextFailures = ok ? 0 : (service.consecutiveFailures || 0) + 1;

  await Service.findByIdAndUpdate(service._id, {
    lastCheckedAt: new Date(),
    lastResponseTimeMs: responseTimeMs,
    consecutiveFailures: nextFailures,
    ...(subServices.length > 0 ? { subServices } : {}),
  });

  const existingAutoIncident = await Incident.findOne({
    service: service._id,
    status: { $ne: 'Resolved' },
    isAutoMonitor: true,
  });

  if (ok) {
    if (existingAutoIncident) {
      existingAutoIncident.status = 'Resolved';
      existingAutoIncident.resolvedAt = new Date();
      existingAutoIncident.resolutionNotes = `Automated health check recovered (HTTP ${statusCode} in ${responseTimeMs}ms).`;
      await existingAutoIncident.save();
    }
  } else if (!existingAutoIncident && nextFailures >= threshold) {
    const severity = statusCode >= 400 && statusCode < 500 ? 'P2-High' : 'P1-Critical';
    try {
      await Incident.create({
        user: service.user,
        title: `${AUTO_PREFIX} ${service.name} health check failed`,
        description: `${service.healthUrl} failed ${nextFailures} consecutive automated checks: ${errorDetail}.`,
        service: service._id,
        severity,
        status: 'Open',
        isAutoMonitor: true,
        runbookSteps: [
          { step: `Inspect ${service.name} server logs and recent deployments` },
          { step: `Verify ${service.healthUrl} responds with HTTP 200` },
          { step: 'Confirm automated monitor resolves the incident' },
        ],
      });
    } catch (err) {
      // Ignore duplicate key error if another instance created the active auto-incident concurrently
      if (err.code !== 11000) throw err;
    }
  }

  const updatedService = await syncServiceHealth(service._id);
  return {
    serviceId: service._id,
    name: service.name,
    ok,
    statusCode,
    responseTimeMs,
    status: updatedService.status,
  };
}

/**
 * Run health checks with bounded concurrency (optionally scoped to one user).
 */
export async function runAllHealthChecks(userId = null) {
  const query = { healthUrl: { $ne: '' } };
  if (userId) query.user = userId;
  const services = await Service.find(query);

  const results = [];
  let index = 0;

  async function worker() {
    while (index < services.length) {
      const current = services[index++];
      const result = await checkSingleService(current);
      if (result) results.push(result);
    }
  }

  const workerCount = Math.min(CONCURRENCY_LIMIT, services.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
