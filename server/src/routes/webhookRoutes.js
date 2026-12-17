import { Router } from 'express';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

const router = Router();

/**
 * Receive automated alerts from external repositories or monitoring tools.
 * Supports either per-service `x-api-key` or shared `x-webhook-secret`.
 */
router.post('/alert', async (req, res, next) => {
  try {
    const apiKey = req.headers['x-api-key'];
    const webhookSecret = req.headers['x-webhook-secret'];
    const expectedSecret = process.env.WEBHOOK_SECRET || 'cloudpulse-webhook-secret';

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
    } else if (webhookSecret === expectedSecret) {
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
      title,
      description,
      service: service._id,
      severity,
      status: 'Open',
      runbookSteps: [{ step: `Inspect ${service.name} logs from webhook alert` }],
    });

    await syncServiceHealth(service._id);
    return res.status(201).json(incident);
  } catch (err) {
    return next(err);
  }
});

export default router;
