import jwt from 'jsonwebtoken';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import { runAllHealthChecks, checkSingleService } from '../services/healthCheckService.js';

/**
 * List all services along with their active incident counts.
 */
export async function getServices(req, res, next) {
  try {
    const services = await Service.find().sort({ name: 1 }).lean();
    const activeCounts = await Incident.aggregate([
      { $match: { status: { $ne: 'Resolved' } } },
      { $group: { _id: '$service', count: { $sum: 1 } } },
    ]);

    const header = req.headers.authorization || '';
    let isAuthenticated = false;
    if (header.startsWith('Bearer ')) {
      try {
        jwt.verify(header.slice(7), process.env.JWT_SECRET || 'cloudpulse-dev-secret');
        isAuthenticated = true;
      } catch {
        isAuthenticated = false;
      }
    }

    const countMap = new Map(activeCounts.map((item) => [item._id.toString(), item.count]));
    const enriched = services.map((service) => {
      const { apiKey, ...publicFields } = service;
      return {
        ...(isAuthenticated ? service : publicFields),
        activeIncidentCount: countMap.get(service._id.toString()) || 0,
      };
    });

    return res.json(enriched);
  } catch (err) {
    return next(err);
  }
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function isValidHttpUrl(val) {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Create a new monitored service.
 */
export async function createService(req, res, next) {
  try {
    const { name, environment, ownerTeam, healthUrl } = req.body;
    if (!isNonEmptyString(name) || !isNonEmptyString(ownerTeam)) {
      return res.status(400).json({ message: 'Service name and ownerTeam are required non-empty strings.' });
    }
    if (environment !== undefined && typeof environment !== 'string') {
      return res.status(400).json({ message: 'environment must be a string.' });
    }
    if (healthUrl !== undefined && healthUrl !== '') {
      if (typeof healthUrl !== 'string' || !isValidHttpUrl(healthUrl.trim())) {
        return res.status(400).json({ message: 'healthUrl must be a valid http(s) URL.' });
      }
    }

    const service = await Service.create({
      name,
      environment,
      ownerTeam,
      healthUrl: healthUrl ? healthUrl.trim() : '',
    });
    return res.status(201).json({ ...service.toObject(), activeIncidentCount: 0 });
  } catch (err) {
    return next(err);
  }
}

/**
 * Run automated HTTP health checks for all services with a healthUrl.
 */
export async function triggerHealthChecks(req, res, next) {
  try {
    const results = await runAllHealthChecks();
    return res.json({ checked: results.length, results });
  } catch (err) {
    return next(err);
  }
}

function parseGithubRepo(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const match = trimmed.match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

/**
 * Connect any public GitHub repository as a monitored service and run an initial check.
 */
export async function connectGithubRepo(req, res, next) {
  try {
    const { repoUrl, environment = 'production' } = req.body;
    const parsed = parseGithubRepo(repoUrl);

    let serviceName;
    let ownerTeam;
    let healthUrl;

    if (parsed) {
      healthUrl = `https://github.com/${parsed.owner}/${parsed.repo}`;
      const ghRes = await fetch(healthUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': 'CloudPulse-Monitor/1.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!ghRes.ok) {
        return res.status(404).json({ message: `GitHub repository ${parsed.owner}/${parsed.repo} not found.` });
      }
      serviceName = `${parsed.owner}/${parsed.repo}`;
      ownerTeam = `@${parsed.owner}`;
    } else if (typeof repoUrl === 'string' && isValidHttpUrl(repoUrl.trim())) {
      healthUrl = repoUrl.trim();
      const urlObj = new URL(healthUrl);
      serviceName = urlObj.host.slice(0, 60);
      ownerTeam = 'External Endpoint';
    } else {
      return res.status(400).json({
        message: 'Provide a valid URL (https://...) or GitHub repo (owner/repo).',
      });
    }

    const service = await Service.create({
      name: serviceName,
      environment,
      ownerTeam,
      healthUrl,
    });

    await checkSingleService(service);
    const refreshed = await Service.findById(service._id).lean();
    return res.status(201).json({ ...refreshed, activeIncidentCount: 0 });
  } catch (err) {
    return next(err);
  }
}

/**
 * Update a service's metadata.
 */
export async function updateService(req, res, next) {
  try {
    const { name, environment, ownerTeam } = req.body;
    const updates = {};
    if (name !== undefined) {
      if (!isNonEmptyString(name)) {
        return res.status(400).json({ message: 'Service name must be a non-empty string.' });
      }
      updates.name = name;
    }
    if (ownerTeam !== undefined) {
      if (!isNonEmptyString(ownerTeam)) {
        return res.status(400).json({ message: 'ownerTeam must be a non-empty string.' });
      }
      updates.ownerTeam = ownerTeam;
    }
    if (environment !== undefined) {
      if (typeof environment !== 'string') {
        return res.status(400).json({ message: 'environment must be a string.' });
      }
      updates.environment = environment;
    }

    const service = await Service.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    return res.json(service);
  } catch (err) {
    return next(err);
  }
}

/**
 * Delete a service if it has no associated incidents.
 */
export async function deleteService(req, res, next) {
  try {
    const linkedIncidents = await Incident.countDocuments({ service: req.params.id });
    if (linkedIncidents > 0) {
      return res.status(400).json({
        message: 'Cannot delete a service with existing incidents. Delete its incidents first.',
      });
    }

    const deleted = await Service.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: 'Service not found' });
    }

    return res.json({ message: 'Service deleted', id: req.params.id });
  } catch (err) {
    return next(err);
  }
}
