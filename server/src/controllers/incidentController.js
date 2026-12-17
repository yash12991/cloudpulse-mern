import mongoose from 'mongoose';
import Incident from '../models/Incident.js';
import Service from '../models/Service.js';
import { syncServiceHealth } from '../services/healthSyncService.js';
import { suggestRunbookSteps } from '../services/runbookAiService.js';

const VALID_STATUSES = new Set(['Open', 'Investigating', 'Resolved']);
const VALID_SEVERITIES = new Set(['P1-Critical', 'P2-High', 'P3-Medium', 'P4-Low']);

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * List incidents with optional filters and pagination (page, limit).
 */
export async function getIncidents(req, res, next) {
  try {
    const { status, severity, service, search } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = { user: req.user.id };

    if (status !== undefined && status !== 'All') {
      if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
        return res.status(400).json({ message: 'Invalid status filter.' });
      }
      filter.status = status;
    }
    if (severity !== undefined && severity !== 'All') {
      if (typeof severity !== 'string' || !VALID_SEVERITIES.has(severity)) {
        return res.status(400).json({ message: 'Invalid severity filter.' });
      }
      filter.severity = severity;
    }
    if (service !== undefined && service !== 'All') {
      if (typeof service !== 'string' || !mongoose.isValidObjectId(service)) {
        return res.status(400).json({ message: 'Invalid service filter.' });
      }
      filter.service = service;
    }
    const searchTerm = typeof search === 'string' ? search.trim() : '';
    if (searchTerm) {
      const regex = new RegExp(escapeRegex(searchTerm), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { rootCause: regex }];
    }

    const [incidents, total] = await Promise.all([
      Incident.find(filter)
        .populate('service', 'name environment ownerTeam status')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Incident.countDocuments(filter),
    ]);

    return res.json({
      incidents,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Return summary metrics for the operations dashboard.
 */
export async function getIncidentStats(req, res, next) {
  try {
    const userId = req.user.id;
    const [total, open, investigating, resolved, p1Active, degradedServices] = await Promise.all([
      Incident.countDocuments({ user: userId }),
      Incident.countDocuments({ user: userId, status: 'Open' }),
      Incident.countDocuments({ user: userId, status: 'Investigating' }),
      Incident.countDocuments({ user: userId, status: 'Resolved' }),
      Incident.countDocuments({ user: userId, severity: 'P1-Critical', status: { $ne: 'Resolved' } }),
      Service.countDocuments({ user: userId, status: { $ne: 'Operational' } }),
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

    if (!isNonEmptyString(title) || !isNonEmptyString(description) || !isNonEmptyString(service) || !isNonEmptyString(severity)) {
      return res.status(400).json({ message: 'title, description, service, and severity are required.' });
    }
    if (runbookSteps !== undefined && !Array.isArray(runbookSteps)) {
      return res.status(400).json({ message: 'runbookSteps must be an array.' });
    }

    const targetService = await Service.findOne({ _id: service, user: req.user.id });
    if (!targetService) {
      return res.status(404).json({ message: 'Target service not found' });
    }

    const incident = await Incident.create({
      user: req.user.id,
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
    const existing = await Incident.findOne({ _id: req.params.id, user: req.user.id });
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
        if ((field === 'title' || field === 'description') && !isNonEmptyString(req.body[field])) {
          return res.status(400).json({ message: `${field} must be a non-empty string.` });
        }
        if (field === 'runbookSteps' && !Array.isArray(req.body[field])) {
          return res.status(400).json({ message: 'runbookSteps must be an array.' });
        }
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
    const incident = await Incident.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    if (!incident) {
      return res.status(404).json({ message: 'Incident not found' });
    }

    await syncServiceHealth(incident.service);
    return res.json({ message: 'Incident deleted', id: req.params.id });
  } catch (err) {
    return next(err);
  }
}

/**
 * Toggle or set completion state of a single runbook step by its subdocument _id.
 */
export async function toggleRunbookStep(req, res, next) {
  try {
    const incident = await Incident.findOne({ _id: req.params.id, user: req.user.id });
    if (!incident) {
      return res.status(404).json({ message: 'Incident not found' });
    }

    const step = incident.runbookSteps.id(req.params.stepId);
    if (!step) {
      return res.status(404).json({ message: 'Runbook step not found' });
    }

    if (req.body?.completed !== undefined && typeof req.body.completed !== 'boolean') {
      return res.status(400).json({ message: 'completed must be a boolean.' });
    }

    if (typeof req.body?.completed === 'boolean') {
      step.completed = req.body.completed;
    } else {
      step.completed = !step.completed;
    }

    await incident.save();
    const populated = await incident.populate('service', 'name environment ownerTeam status');
    return res.json(populated);
  } catch (err) {
    return next(err);
  }
}

/**
 * Suggest remediation runbook steps from incident title/description.
 */
export async function generateRunbookSuggestions(req, res, next) {
  try {
    const { title, description = '', severity = 'P3-Medium' } = req.body;
    if (!isNonEmptyString(title)) {
      return res.status(400).json({ message: 'title is required to suggest runbook steps.' });
    }

    const result = await suggestRunbookSteps({ title, description, severity });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
