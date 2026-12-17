import { Router } from 'express';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

const router = Router();

/**
 * Receive automated alerts from external repositories or monitoring tools.
 * Protected via x-webhook-secret header.
 */
router.post('/alert', async (req, res, next) => {
  try {
    const expectedSecret = process.env.WEBHOOK_SECRET || 'cloudpulse-webhook-secret';
    if (req.headers['x-webhook-secret'] !== expectedSecret) {
      return res.status(401).json({ message: 'Invalid webhook secret.' });
    }

    const { serviceName, title, description, severity = 'P2-High' } = req.body;
    if (!serviceName || !title || !description) {
      return res.status(400).json({ message: 'serviceName, title, and description are required.' });
    }

    const service = await Service.findOne({ name: serviceName });
    if (!service) {
      return res.status(404).json({ message: `Service "${serviceName}" not found.` });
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
