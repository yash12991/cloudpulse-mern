import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { syncServiceHealth } from './healthSyncService.js';

const AUTO_PREFIX = '[Auto-Monitor]';

/**
 * Ping a service's healthUrl and automatically open or resolve
 * an [Auto-Monitor] incident based on the HTTP outcome.
 */
export async function checkSingleService(service) {
  if (!service.healthUrl) return null;

  const startedAt = Date.now();
  let ok = false;
  let statusCode = 0;
  let errorDetail = '';
  let subServices = [];

  try {
    const response = await fetch(service.healthUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'CloudPulse-Monitor/1.0' },
    });
    statusCode = response.status;
    ok = response.ok;

    const contentType = response.headers?.get?.('content-type') || '';
    if (contentType.includes('application/json') && typeof response.json === 'function') {
      const body = await response.json().catch(() => null);
      if (body && body.services && typeof body.services === 'object') {
        subServices = Object.entries(body.services).map(([name, val]) => ({
          name,
          status: String(val),
        }));
        const failingSub = subServices.find((s) => !['ok', 'up', 'operational'].includes(s.status.toLowerCase()));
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

  await Service.findByIdAndUpdate(service._id, {
    lastCheckedAt: new Date(),
    lastResponseTimeMs: responseTimeMs,
    ...(subServices.length > 0 ? { subServices } : {}),
  });

  const existingAutoIncident = await Incident.findOne({
    service: service._id,
    status: { $ne: 'Resolved' },
    title: { $regex: `^\\[Auto-Monitor\\]` },
  });

  if (ok) {
    if (existingAutoIncident) {
      existingAutoIncident.status = 'Resolved';
      existingAutoIncident.resolvedAt = new Date();
      existingAutoIncident.resolutionNotes = `Automated health check recovered (HTTP ${statusCode} in ${responseTimeMs}ms).`;
      await existingAutoIncident.save();
    }
  } else if (!existingAutoIncident) {
    const severity = statusCode >= 400 && statusCode < 500 ? 'P2-High' : 'P1-Critical';
    await Incident.create({
      user: service.user,
      title: `${AUTO_PREFIX} ${service.name} health check failed`,
      description: `${service.healthUrl} failed automated check: ${errorDetail}.`,
      service: service._id,
      severity,
      status: 'Open',
      runbookSteps: [
        { step: `Inspect ${service.name} server logs and recent deployments` },
        { step: `Verify ${service.healthUrl} responds with HTTP 200` },
        { step: 'Confirm automated monitor resolves the incident' },
      ],
    });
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
 * Run health checks for all services that define a healthUrl (optionally scoped to one user).
 */
export async function runAllHealthChecks(userId = null) {
  const query = { healthUrl: { $ne: '' } };
  if (userId) query.user = userId;
  const services = await Service.find(query);
  const results = [];
  for (const service of services) {
    const result = await checkSingleService(service);
    if (result) results.push(result);
  }
  return results;
}
