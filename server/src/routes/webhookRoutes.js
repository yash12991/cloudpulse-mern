import { Router } from 'express';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

const router = Router();

/**
 * Receive automated alerts from external repositories or monitoring tools.
 * Supports:
 * - HTTP Basic Auth (`Authorization: Basic base64(service:apiKey)`) via CloudPulse Connection URI
 * - Per-service `x-api-key` header
 * - Shared `x-webhook-secret` header
 */
router.post('/alert', async (req, res, next) => {
  try {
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
    const expectedSecret = process.env.WEBHOOK_SECRET;

    const { serviceName, title, description, severity = 'P2-High' } = req.body;
    if (!title || !description) {
      return res.status(400).json({ message: 'title and description are required.' });
    }

    let service = null;
    if (typeof apiKey === 'string' && apiKey.trim()) {
      service = await Service.findOne({ apiKey: apiKey.trim() });
      if (!service) {
        return res.status(401).json({ message: 'Invalid service API key.' });
      }
    } else if (expectedSecret && webhookSecret === expectedSecret) {
      if (!serviceName) {
        return res.status(400).json({ message: 'serviceName is required when using x-webhook-secret.' });
      }
      service = await Service.findOne({ name: serviceName });
      if (!service) {
        return res.status(404).json({ message: `Service "${serviceName}" not found.` });
      }
    } else {
      return res.status(401).json({ message: 'Valid x-api-key or x-webhook-secret header required.' });
    }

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
