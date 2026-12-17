import crypto from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import Service from '../models/Service.js';
import Incident from '../models/Incident.js';
import User from '../models/User.js';
import { syncServiceHealth } from '../services/healthSyncService.js';

const router = Router();
const VALID_SEVERITIES = new Set(['P1-Critical', 'P2-High', 'P3-Medium', 'P4-Low']);
const REPLAY_WINDOW_MS = 5 * 60 * 1000;
const seenSignatures = new Map();

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { message: 'Webhook rate limit exceeded.' },
});

router.use(webhookLimiter);

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneReplayCache(now) {
  for (const [key, ts] of seenSignatures.entries()) {
    if (now - ts > REPLAY_WINDOW_MS) {
      seenSignatures.delete(key);
    }
  }
}

function verifyHmacSignature(req, secret) {
  const sigHeader = req.headers['x-cloudpulse-signature'];
  const tsHeader = req.headers['x-cloudpulse-timestamp'];
  if (typeof sigHeader !== 'string' || typeof tsHeader !== 'string') {
    return { present: false };
  }

  const tsMs = Number(tsHeader) * (tsHeader.length <= 10 ? 1000 : 1);
  const now = Date.now();
  if (!Number.isFinite(tsMs) || Math.abs(now - tsMs) > REPLAY_WINDOW_MS) {
    return { present: true, valid: false, reason: 'Webhook timestamp outside allowed 5-minute window.' };
  }

  pruneReplayCache(now);
  const replayKey = `${sigHeader}:${tsHeader}`;
  if (seenSignatures.has(replayKey)) {
    return { present: true, valid: false, reason: 'Replay detected: webhook signature already used.' };
  }

  const rawPayload = typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {});
  const payload = `${tsHeader}.${rawPayload}`;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;
  if (!safeEqual(sigHeader, expected)) {
    return { present: true, valid: false, reason: 'Invalid HMAC webhook signature.' };
  }

  seenSignatures.set(replayKey, now);
  return { present: true, valid: true };
}

async function resolveServiceFromRequest(req, serviceName) {
  let apiKey = req.headers['x-api-key'];
  const authHeader = req.headers.authorization || '';
  if (!apiKey && authHeader.startsWith('Basic ')) {
    const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
    const colonIdx = decoded.indexOf(':');
    if (colonIdx !== -1) {
      apiKey = decoded.slice(colonIdx + 1);
    }
  }

  if (typeof apiKey === 'string' && apiKey.trim()) {
    const trimmedKey = apiKey.trim();
    const service = await Service.findOne({
      $or: [{ apiKey: trimmedKey }, { previousApiKey: trimmedKey }],
    });
    if (!service) return { error: { status: 401, message: 'Invalid service API key.' } };

    const matchingSecret = safeEqual(trimmedKey, service.apiKey)
      ? service.apiKey
      : safeEqual(trimmedKey, service.previousApiKey)
        ? service.previousApiKey
        : null;
    if (!matchingSecret) {
      return { error: { status: 401, message: 'Invalid service API key.' } };
    }

    const hmacCheck = verifyHmacSignature(req, matchingSecret);
    if (hmacCheck.present && !hmacCheck.valid) {
      return { error: { status: 401, message: hmacCheck.reason } };
    }

    return { service };
  }

  const webhookSecret = req.headers['x-webhook-secret'];
  const expectedSecret = process.env.WEBHOOK_SECRET;
  if (expectedSecret && typeof webhookSecret === 'string' && safeEqual(webhookSecret, expectedSecret)) {
    if (typeof serviceName !== 'string' || !serviceName.trim()) {
      return { error: { status: 400, message: 'serviceName must be a non-empty string when using x-webhook-secret.' } };
    }
    const trimmedName = serviceName.trim();
    const { userId, userEmail } = req.body || {};
    let service = null;

    if (userId !== undefined) {
      if (typeof userId !== 'string' || !mongoose.isValidObjectId(userId)) {
        return { error: { status: 400, message: 'userId must be a valid ObjectId.' } };
      }
      service = await Service.findOne({ name: trimmedName, user: userId });
    } else if (userEmail !== undefined) {
      if (typeof userEmail !== 'string' || !userEmail.trim()) {
        return { error: { status: 400, message: 'userEmail must be a non-empty string.' } };
      }
      const owner = await User.findOne({ email: userEmail.trim().toLowerCase() }).select('_id').lean();
      if (!owner) return { error: { status: 404, message: `User "${userEmail}" not found.` } };
      service = await Service.findOne({ name: trimmedName, user: owner._id });
    } else {
      const matches = await Service.find({ name: trimmedName }).limit(2);
      if (matches.length > 1) {
        return {
          error: {
            status: 409,
            message: `Multiple users have a service named "${trimmedName}". Provide userEmail, userId, or use x-api-key.`,
          },
        };
      }
      service = matches[0] || null;
    }

    if (!service) return { error: { status: 404, message: `Service "${trimmedName}" not found.` } };

    const hmacCheck = verifyHmacSignature(req, expectedSecret);
    if (hmacCheck.present && !hmacCheck.valid) {
      return { error: { status: 401, message: hmacCheck.reason } };
    }

    return { service };
  }

  return { error: { status: 401, message: 'Valid service API key or webhook secret required.' } };
}

/**
 * Handshake endpoint so a connected project can mark itself Connected on startup.
 */
router.post('/connect', async (req, res, next) => {
  try {
    const { service, error } = await resolveServiceFromRequest(req, req.body?.serviceName);
    if (error) return res.status(error.status).json({ message: error.message });

    const updates = { lastWebhookAt: new Date() };
    if (req.body?.services && typeof req.body.services === 'object' && !Array.isArray(req.body.services)) {
      updates.subServices = Object.entries(req.body.services)
        .slice(0, 20)
        .map(([name, val]) => ({
          name: String(name).slice(0, 40),
          status: String(val).slice(0, 24),
        }));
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
    const { serviceName, title, description, severity = 'P2-High', subService } = req.body;
    if (typeof title !== 'string' || !title.trim() || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ message: 'title and description are required non-empty strings.' });
    }
    if (!VALID_SEVERITIES.has(severity)) {
      return res.status(400).json({
        message: 'severity must be one of P1-Critical, P2-High, P3-Medium, P4-Low.',
      });
    }

    const { service, error } = await resolveServiceFromRequest(req, serviceName);
    if (error) return res.status(error.status).json({ message: error.message });

    const normalizedTitle = title.trim().slice(0, 120);
    const normalizedDescription = description.trim().slice(0, 2000);

    const serviceUpdates = { lastWebhookAt: new Date() };
    if (Array.isArray(service.subServices) && service.subServices.length > 0) {
      const targetSub = typeof subService === 'string' && subService.trim()
        ? subService.trim().toLowerCase()
        : null;
      const lowerTitle = normalizedTitle.toLowerCase();
      const subStatus = severity === 'P1-Critical' ? 'down' : 'degraded';
      let changed = false;
      const updatedSubs = service.subServices.map((s) => {
        const nameLower = s.name.toLowerCase();
        if ((targetSub && nameLower === targetSub) || (!targetSub && lowerTitle.includes(nameLower))) {
          changed = true;
          return { name: s.name, status: subStatus };
        }
        return s;
      });
      if (changed) serviceUpdates.subServices = updatedSubs;
    }

    const existingActive = await Incident.findOne({
      service: service._id,
      title: normalizedTitle,
      status: { $ne: 'Resolved' },
    });

    if (existingActive) {
      existingActive.description = normalizedDescription;
      await existingActive.save();
      await Service.findByIdAndUpdate(service._id, serviceUpdates);
      await syncServiceHealth(service._id);
      return res.status(200).json({ ...existingActive.toObject(), deduplicated: true });
    }

    const incident = await Incident.create({
      user: service.user,
      title: normalizedTitle,
      description: normalizedDescription,
      service: service._id,
      severity,
      status: 'Open',
      runbookSteps: [{ step: `Inspect ${service.name} logs from webhook alert` }],
    });

    await Service.findByIdAndUpdate(service._id, serviceUpdates);
    await syncServiceHealth(service._id);
    return res.status(201).json(incident);
  } catch (err) {
    return next(err);
  }
});

export default router;
