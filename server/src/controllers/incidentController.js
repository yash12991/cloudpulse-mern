import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

/**
 * List incidents with optional status, severity, service, and search filters.
 */
export async function getIncidents(req, res, next) {
  try {
    const { status, severity, service, search } = req.query;
    const filter = {};

    if (status && status !== 'All') filter.status = status;
    if (severity && severity !== 'All') filter.severity = severity;
    if (service && service !== 'All') filter.service = service;
    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { rootCause: regex }];
    }

    const incidents = await Incident.find(filter)
      .populate('service', 'name environment ownerTeam status')
      .sort({ createdAt: -1 });

    return res.json(incidents);
  } catch (err) {
    return next(err);
  }
}

/**
 * Return summary metrics for the operations dashboard.
 */
export async function getIncidentStats(req, res, next) {
  try {
    const [total, open, investigating, resolved, p1Active, degradedServices] = await Promise.all([
      Incident.countDocuments(),
      Incident.countDocuments({ status: 'Open' }),
      Incident.countDocuments({ status: 'Investigating' }),
      Incident.countDocuments({ status: 'Resolved' }),
      Incident.countDocuments({ severity: 'P1-Critical', status: { $ne: 'Resolved' } }),
      Service.countDocuments({ status: { $ne: 'Operational' } }),
    ]);

    return res.json({ total, open, investigating, resolved, p1Active, degradedServices });
  } catch (err) {
    return next(err);
  }
}

/**
 * Create a new incident and sync the target service's health status.
 */
export async function createIncident(req, res, next) {
  try {
    const { title, description, service, severity, runbookSteps } = req.body;

    const targetService = await Service.findById(service);
    if (!targetService) {
      return res.status(404).json({ message: 'Target service not found' });
    }

    const incident = await Incident.create({
      title,
      description,
      service,
      severity,
      runbookSteps: Array.isArray(runbookSteps) ? runbookSteps : [],
    });

    await syncServiceHealth(service);
    const populated = await incident.populate('service', 'name environment ownerTeam status');

    return res.status(201).json(populated);
  } catch (err) {
    return next(err);
  }
}

/**
 * Update an incident (status, severity, runbook steps, root cause, resolution notes)
 * and re-sync the parent service's health status.
 */
export async function updateIncident(req, res, next) {
  try {
    const existing = await Incident.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: 'Incident not found' });
    }

    const allowedFields = [
      'title',
      'description',
      'severity',
      'status',
      'runbookSteps',
      'rootCause',
      'resolutionNotes',
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        existing[field] = req.body[field];
      }
    }

    if (existing.status === 'Resolved' && !existing.resolvedAt) {
      existing.resolvedAt = new Date();
    } else if (existing.status !== 'Resolved') {
      existing.resolvedAt = null;
    }

    await existing.save();
    await syncServiceHealth(existing.service);

    const populated = await existing.populate('service', 'name environment ownerTeam status');
    return res.json(populated);
  } catch (err) {
    return next(err);
  }
}

/**
 * Delete an incident and re-sync the parent service's health status.
 */
export async function deleteIncident(req, res, next) {
  try {
    const incident = await Incident.findByIdAndDelete(req.params.id);
    if (!incident) {
      return res.status(404).json({ message: 'Incident not found' });
    }

    await syncServiceHealth(incident.service);
    return res.json({ message: 'Incident deleted', id: req.params.id });
  } catch (err) {
    return next(err);
  }
}
