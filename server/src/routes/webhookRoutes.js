import { Router } from 'express';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

const router = Router();

async function resolveServiceFromHeaders(req, serviceName) {
  let apiKey = req.headers['x-api-key'];
  const authHeader = req.headers.authorization || '';
  if (!apiKey && authHeader.startsWith('Basic ')) {
    const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
    const colonIdx = decoded.indexOf(':');
    if (colonIdx !== -1) {
      apiKey = decoded.slice(colonIdx + 1);
    }
  }

  const webhookSecret = req.headers['x-webhook-secret'];
  const expectedSecret = process.env.WEBHOOK_SECRET || 'cloudpulse-webhook-secret';

  if (typeof apiKey === 'string' && apiKey.trim()) {
    const service = await Service.findOne({ apiKey: apiKey.trim() });
    if (!service) return { error: { status: 401, message: 'Invalid service API key.' } };
    return { service };
  }

  if (webhookSecret === expectedSecret) {
    if (!serviceName) {
      return { error: { status: 400, message: 'serviceName is required when using x-webhook-secret.' } };
    }
    const service = await Service.findOne({ name: serviceName });
    if (!service) return { error: { status: 404, message: `Service "${serviceName}" not found.` } };
    return { service };
  }

  return { error: { status: 401, message: 'Valid x-api-key or x-webhook-secret header required.' } };
}

/**
 * Handshake endpoint so a connected project can mark itself Connected on startup
 * without creating an incident.
 */
router.post('/connect', async (req, res, next) => {
  try {
    const { service, error } = await resolveServiceFromHeaders(req, req.body?.serviceName);
    if (error) return res.status(error.status).json({ message: error.message });

    const updates = { lastWebhookAt: new Date() };
    if (req.body?.services && typeof req.body.services === 'object') {
      updates.subServices = Object.entries(req.body.services).map(([name, val]) => ({
        name,
        status: String(val),
      }));
    }
    if (typeof req.body?.healthUrl === 'string' && req.body.healthUrl.startsWith('http')) {
      updates.healthUrl = req.body.healthUrl.trim();
    }

    await Service.findByIdAndUpdate(service._id, updates);
    return res.json({ connected: true, service: service.name });
  } catch (err) {
    return next(err);
  }
});

/**
 * Receive automated alerts from external repositories or monitoring tools.
 */
router.post('/alert', async (req, res, next) => {
  try {
    const { serviceName, title, description, severity = 'P2-High' } = req.body;
    if (!title || !description) {
      return res.status(400).json({ message: 'title and description are required.' });
    }

    const { service, error } = await resolveServiceFromHeaders(req, serviceName);
    if (error) return res.status(error.status).json({ message: error.message });

    const incident = await Incident.create({
      user: service.user,
      title,
      description,
      service: service._id,
      severity,
      status: 'Open',
      runbookSteps: [{ step: `Inspect ${service.name} logs from webhook alert` }],
    });

    await Service.findByIdAndUpdate(service._id, { lastWebhookAt: new Date() });
    await syncServiceHealth(service._id);
    return res.status(201).json(incident);
  } catch (err) {
    return next(err);
  }
});

export default router;
