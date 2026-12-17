import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../src/app.js';
import Incident from '../src/models/Incident.js';
import Service from '../src/models/Service.js';
import User from '../src/models/User.js';
import { checkSingleService } from '../src/services/healthCheckService.js';
import { suggestRunbookSteps } from '../src/services/runbookAiService.js';
import { isPrivateOrReservedIp, validateSafeUrl, safeFetch } from '../src/utils/ssrfGuard.js';

let mongoServer;
let authToken;
let testUserId;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Service.deleteMany({}), Incident.deleteMany({}), User.deleteMany({})]);
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test Engineer', email: 'test@cloudpulse.dev', password: 'password123' })
    .expect(201);
  authToken = res.body.token;
  testUserId = res.body.user.id;
});

describe('API', () => {
  it('GET /api/health returns an ok status', async () => {
    const response = await request(app).get('/api/health').expect(200);
    assert.equal(response.body.status, 'ok');
  });

  it('registers, logs in, and rejects unauthenticated requests', async () => {
    await request(app).get('/api/services').expect(401);
    await request(app)
      .post('/api/services')
      .send({ name: 'Unauth Service', ownerTeam: 'Core' })
      .expect(401);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@cloudpulse.dev', password: 'password123' })
      .expect(200);
    assert.ok(loginRes.body.token);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .expect(200);
    assert.equal(meRes.body.user.email, 'test@cloudpulse.dev');
  });

  it('isolates services and incidents per user', async () => {
    const user1Svc = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Private API', ownerTeam: 'Team A' })
      .expect(201);

    const user2Res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other User', email: 'other@cloudpulse.dev', password: 'password123' })
      .expect(201);
    const user2Token = user2Res.body.token;

    const listRes = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${user2Token}`)
      .expect(200);
    assert.equal(listRes.body.length, 0);

    await request(app)
      .delete(`/api/services/${user1Svc.body._id}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .expect(404);
  });

  it('creates a service and rejects duplicate names for the same user', async () => {
    const service = {
      name: 'Payments API',
      ownerTeam: 'Payments',
      environment: 'production',
    };

    const created = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${authToken}`)
      .send(service)
      .expect(201);
    assert.equal(created.body.name, service.name);
    assert.equal(created.body.status, 'Operational');

    const duplicate = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${authToken}`)
      .send(service)
      .expect(409);
    assert.match(duplicate.body.message, /already exists/i);
  });

  it('creates a critical incident and syncs service status to Outage', async () => {
    const service = await Service.create({ user: testUserId, name: 'Payments API', ownerTeam: 'Payments' });

    const response = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title: 'Payment failures',
        description: 'Payments are failing.',
        service: service.id,
        severity: 'P1-Critical',
      })
      .expect(201);

    assert.equal(response.body.severity, 'P1-Critical');
    assert.equal(response.body.service.status, 'Outage');
    assert.equal((await Service.findById(service.id)).status, 'Outage');
  });

  it('resolves an incident and restores service status to Operational', async () => {
    const service = await Service.create({
      user: testUserId,
      name: 'Payments API',
      ownerTeam: 'Payments',
      status: 'Outage',
    });
    const incident = await Incident.create({
      user: testUserId,
      title: 'Payment failures',
      description: 'Payments are failing.',
      service: service.id,
      severity: 'P1-Critical',
    });

    const response = await request(app)
      .patch(`/api/incidents/${incident.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Resolved' })
      .expect(200);

    assert.equal(response.body.status, 'Resolved');
    assert.ok(response.body.resolvedAt);
    assert.equal((await Service.findById(service.id)).status, 'Operational');
  });

  it('returns 400 for missing required fields', async () => {
    await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Payments API' })
      .expect(400);
    const service = await Service.create({ user: testUserId, name: 'Payments API', ownerTeam: 'Payments' });
    await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ service: service.id })
      .expect(400);
  });

  it('returns 400 for an invalid ObjectId', async () => {
    await request(app)
      .patch('/api/incidents/not-an-object-id')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Resolved' })
      .expect(400);
  });

  it('transitions Open -> Investigating -> Resolved and clears resolvedAt when reopened', async () => {
    const service = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security' });
    const created = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title: 'Token timeout',
        description: 'OAuth requests timing out.',
        service: service.id,
        severity: 'P2-High',
      })
      .expect(201);

    assert.equal(created.body.status, 'Open');
    assert.equal(created.body.resolvedAt, null);

    const investigating = await request(app)
      .patch(`/api/incidents/${created.body._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Investigating' })
      .expect(200);
    assert.equal(investigating.body.status, 'Investigating');
    assert.equal(investigating.body.resolvedAt, null);

    const resolved = await request(app)
      .patch(`/api/incidents/${created.body._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Resolved' })
      .expect(200);
    assert.equal(resolved.body.status, 'Resolved');
    assert.ok(resolved.body.resolvedAt);
    assert.equal((await Service.findById(service.id)).status, 'Operational');

    const reopened = await request(app)
      .patch(`/api/incidents/${created.body._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ status: 'Investigating' })
      .expect(200);
    assert.equal(reopened.body.status, 'Investigating');
    assert.equal(reopened.body.resolvedAt, null);
    assert.equal((await Service.findById(service.id)).status, 'Degraded');
  });

  it('filters GET /api/incidents by status, severity, service, search, and pagination', async () => {
    const auth = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security' });
    const billing = await Service.create({ user: testUserId, name: 'Billing', ownerTeam: 'Payments' });

    await Incident.insertMany([
      {
        user: testUserId,
        title: 'Redis connection drop',
        description: 'Cache timeout',
        service: auth._id,
        severity: 'P1-Critical',
        status: 'Open',
      },
      {
        user: testUserId,
        title: 'Stripe webhook lag',
        description: 'Queue depth high',
        service: billing._id,
        severity: 'P2-High',
        status: 'Investigating',
      },
      {
        user: testUserId,
        title: 'Minor log noise',
        description: 'Resolved warning',
        service: auth._id,
        severity: 'P4-Low',
        status: 'Resolved',
      },
    ]);

    const byStatus = await request(app)
      .get('/api/incidents?status=Open')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(byStatus.body.incidents.length, 1);
    assert.equal(byStatus.body.incidents[0].title, 'Redis connection drop');

    const bySeverity = await request(app)
      .get('/api/incidents?severity=P2-High')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(bySeverity.body.incidents.length, 1);
    assert.equal(bySeverity.body.incidents[0].title, 'Stripe webhook lag');

    const byService = await request(app)
      .get(`/api/incidents?service=${auth.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(byService.body.incidents.length, 2);

    const bySearch = await request(app)
      .get('/api/incidents?search=webhook')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(bySearch.body.incidents.length, 1);
    assert.equal(bySearch.body.incidents[0].title, 'Stripe webhook lag');

    const paged = await request(app)
      .get('/api/incidents?page=1&limit=2')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(paged.body.incidents.length, 2);
    assert.equal(paged.body.page, 1);
    assert.equal(paged.body.limit, 2);
    assert.equal(paged.body.total, 3);
    assert.equal(paged.body.totalPages, 2);
  });

  it('returns accurate counts from GET /api/incidents/stats', async () => {
    const auth = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security', status: 'Outage' });
    const billing = await Service.create({ user: testUserId, name: 'Billing', ownerTeam: 'Payments', status: 'Degraded' });
    await Service.create({ user: testUserId, name: 'Docs', ownerTeam: 'Platform', status: 'Operational' });

    await Incident.insertMany([
      { user: testUserId, title: 'A', description: 'a', service: auth._id, severity: 'P1-Critical', status: 'Open' },
      { user: testUserId, title: 'B', description: 'b', service: billing._id, severity: 'P2-High', status: 'Investigating' },
      { user: testUserId, title: 'C', description: 'c', service: auth._id, severity: 'P3-Medium', status: 'Resolved' },
    ]);

    const res = await request(app)
      .get('/api/incidents/stats')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.deepEqual(res.body, {
      total: 3,
      open: 1,
      investigating: 1,
      resolved: 1,
      p1Active: 1,
      degradedServices: 2,
    });
  });

  it('blocks DELETE /api/services/:id when incidents exist', async () => {
    const service = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security' });
    await Incident.create({
      user: testUserId,
      title: 'Outage',
      description: 'Down',
      service: service._id,
      severity: 'P1-Critical',
    });

    const res = await request(app)
      .delete(`/api/services/${service.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(400);
    assert.match(res.body.message, /cannot delete/i);
    assert.ok(await Service.findById(service.id));
  });

  it('re-syncs service health when an incident is deleted', async () => {
    const service = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security', status: 'Outage' });
    const incident = await Incident.create({
      user: testUserId,
      title: 'Outage',
      description: 'Down',
      service: service._id,
      severity: 'P1-Critical',
    });

    await request(app)
      .delete(`/api/incidents/${incident.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal((await Service.findById(service.id)).status, 'Operational');
  });

  it('toggles a runbook step by subdocument _id', async () => {
    const service = await Service.create({ user: testUserId, name: 'Auth API', ownerTeam: 'Security' });
    const created = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title: 'DB slow',
        description: 'High query latency',
        service: service.id,
        severity: 'P2-High',
        runbookSteps: [{ step: 'Check slow query log' }, { step: 'Inspect pool size' }],
      })
      .expect(201);

    const stepId = created.body.runbookSteps[0]._id;
    assert.ok(stepId);
    assert.equal(created.body.runbookSteps[0].completed, false);

    const toggled = await request(app)
      .patch(`/api/incidents/${created.body._id}/runbook/${stepId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ completed: true })
      .expect(200);

    assert.equal(toggled.body.runbookSteps[0].completed, true);
    assert.equal(toggled.body.runbookSteps[1].completed, false);
  });

  it('rejects malformed request bodies with 400', async () => {
    await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: '   ', ownerTeam: 'Core' })
      .expect(400);
    const service = await Service.create({ user: testUserId, name: 'Core API', ownerTeam: 'Core' });
    await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title: 'Bad steps',
        description: 'Invalid runbookSteps type',
        service: service.id,
        severity: 'P3-Medium',
        runbookSteps: 'not-an-array',
      })
      .expect(400);
  });

  it('auto-opens and auto-resolves incidents via POST /api/services/health-check', async () => {
    const service = await Service.create({
      user: testUserId,
      name: 'Live API',
      ownerTeam: 'Platform',
      healthUrl: 'https://93.184.216.34/health',
    });

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({ ok: false, status: 503 });
      // 1st transient failure should not open a noisy P1 incident yet
      const firstFail = await request(app)
        .post('/api/services/health-check')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
      assert.equal(firstFail.body.results[0].ok, false);
      assert.equal(firstFail.body.results[0].status, 'Operational');

      // 2nd consecutive failure opens the [Auto-Monitor] incident
      const failRes = await request(app)
        .post('/api/services/health-check')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
      assert.equal(failRes.body.checked, 1);
      assert.equal(failRes.body.results[0].ok, false);
      assert.equal(failRes.body.results[0].status, 'Outage');

      const openIncidents = await Incident.find({ service: service._id, status: 'Open' });
      assert.equal(openIncidents.length, 1);

      globalThis.fetch = async () => ({ ok: true, status: 200 });
      const recoverRes = await request(app)
        .post('/api/services/health-check')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
      assert.equal(recoverRes.body.results[0].ok, true);
      assert.equal(recoverRes.body.results[0].status, 'Operational');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('connects any GitHub repo via POST /api/services/connect-github', async () => {
    await request(app)
      .post('/api/services/connect-github')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ repoUrl: 'not-a-valid-repo' })
      .expect(400);

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({ ok: true, status: 200 });
      const res = await request(app)
        .post('/api/services/connect-github')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ repoUrl: 'https://github.com/yash12991/ExTrackify' })
        .expect(201);

      assert.equal(res.body.name, 'yash12991/ExTrackify');
      assert.equal(res.body.ownerTeam, '@yash12991');
      assert.equal(res.body.healthUrl, 'https://github.com/yash12991/ExTrackify');
      assert.equal(res.body.status, 'Operational');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('accepts external repo alerts via POST /api/webhooks/alert using x-api-key or x-webhook-secret', async () => {
    const svc = await Service.create({ user: testUserId, name: 'ExTrackify (Prod)', ownerTeam: 'Yash' });
    assert.ok(svc.apiKey.startsWith('cp_live_'));

    await request(app)
      .post('/api/webhooks/alert')
      .send({ serviceName: 'ExTrackify (Prod)', title: 'Test', description: 'Test' })
      .expect(401);

    const res = await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .send({
        title: 'Unhandled 500 on /api/expenses',
        description: 'MongoDB timeout in production',
        severity: 'P1-Critical',
      })
      .expect(201);

    assert.equal(res.body.severity, 'P1-Critical');
    assert.equal((await Service.findById(svc._id)).status, 'Outage');

    const basicToken = Buffer.from(`extrackify-prod:${svc.apiKey}`).toString('base64');
    const connectRes = await request(app)
      .post('/api/webhooks/connect')
      .set('Authorization', `Basic ${basicToken}`)
      .expect(200);
    assert.equal(connectRes.body.connected, true);

    await request(app)
      .post('/api/webhooks/alert')
      .set('Authorization', `Basic ${basicToken}`)
      .send({
        title: 'Basic Auth Connection URI alert',
        description: 'Triggered via CLOUDPULSE_URI credentials',
        severity: 'P2-High',
      })
      .expect(201);
  });

  it('suggests runbook checklist steps via POST /api/incidents/suggest-runbook', async () => {
    const res = await request(app)
      .post('/api/incidents/suggest-runbook')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title: 'MongoDB query latency spike',
        description: 'Slow queries causing timeouts',
        severity: 'P1-Critical',
      })
      .expect(200);

    assert.ok(Array.isArray(res.body.steps));
    assert.ok(res.body.steps.length >= 3);
    assert.equal(res.body.source, 'playbook');
    assert.ok(res.body.disclaimer);
  });

  it('enforces RBAC on admin-only routes', async () => {
    await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(403);

    await User.findByIdAndUpdate(testUserId, { role: 'admin' });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@cloudpulse.dev', password: 'password123' })
      .expect(200);

    const adminRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${loginRes.body.token}`)
      .expect(200);
    assert.equal(adminRes.body.users.length, 1);
  });

  it('blocks SSRF URLs, private IPs, DNS rebinding, and malicious redirects', async () => {
    assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
    assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
    assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
    assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
    assert.equal(isPrivateOrReservedIp('::1'), true);
    assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

    for (const badUrl of [
      'http://localhost:5001/api/health',
      'http://127.0.0.1:8080/admin',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.1/internal',
      'ftp://example.com/file',
    ]) {
      await request(app)
        .post('/api/services')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ name: 'SSRF Test', ownerTeam: 'Sec', healthUrl: badUrl })
        .expect(400);
    }

    await assert.rejects(
      () =>
        validateSafeUrl('https://rebind.attacker.test/health', async () => [
          { address: '169.254.169.254', family: 4 },
        ]),
      /blocked/i
    );

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({
        status: 302,
        headers: { get: () => 'http://169.254.169.254/latest/meta-data' },
      });
      await assert.rejects(
        () =>
          safeFetch('https://93.184.216.34/start', {}, async () => [
            { address: '93.184.216.34', family: 4 },
          ]),
        /blocked/i
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('prevents duplicate [Auto-Monitor] incidents under concurrent health checks', async () => {
    const service = await Service.create({
      user: testUserId,
      name: 'Concurrent API',
      ownerTeam: 'Platform',
      healthUrl: 'https://93.184.216.34/health',
      consecutiveFailures: 1,
    });

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({ ok: false, status: 500, headers: { get: () => 'text/plain' } });
      await Promise.all([checkSingleService(service), checkSingleService(service)]);
      const active = await Incident.find({ service: service._id, status: { $ne: 'Resolved' } });
      assert.equal(active.length, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('verifies HMAC signatures, rejects replays/expired timestamps, and supports key rotation', async () => {
    const svc = await Service.create({ user: testUserId, name: 'Signed App', ownerTeam: 'Sec' });
    const payload = { title: 'Signed alert', description: 'HMAC verified', severity: 'P1-Critical' };
    const ts = String(Date.now());
    const sig = `sha256=${crypto
      .createHmac('sha256', svc.apiKey)
      .update(`${ts}.${JSON.stringify(payload)}`)
      .digest('hex')}`;

    await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .set('x-cloudpulse-timestamp', ts)
      .set('x-cloudpulse-signature', sig)
      .send(payload)
      .expect(201);

    // Replay with identical signature & timestamp must be rejected
    await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .set('x-cloudpulse-timestamp', ts)
      .set('x-cloudpulse-signature', sig)
      .send(payload)
      .expect(401);

    // Expired timestamp (> 5 minutes old) must be rejected
    const staleTs = String(Date.now() - 10 * 60 * 1000);
    const staleSig = `sha256=${crypto
      .createHmac('sha256', svc.apiKey)
      .update(`${staleTs}.${JSON.stringify(payload)}`)
      .digest('hex')}`;
    await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .set('x-cloudpulse-timestamp', staleTs)
      .set('x-cloudpulse-signature', staleSig)
      .send(payload)
      .expect(401);

    // Invalid severity must be rejected with 400
    await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .send({ title: 'Bad sev', description: 'Invalid', severity: 'P0-Invalid' })
      .expect(400);

    // Key rotation preserves previousApiKey
    const oldKey = svc.apiKey;
    const rotRes = await request(app)
      .post(`/api/services/${svc._id}/rotate-key`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.notEqual(rotRes.body.apiKey, oldKey);

    await request(app)
      .post('/api/webhooks/connect')
      .set('x-api-key', oldKey)
      .expect(200);
  });

  it('falls back safely when LLM provider fails', async () => {
    const originalKey = process.env.LLM_API_KEY;
    const originalFetch = globalThis.fetch;
    process.env.LLM_API_KEY = 'fake-test-key';
    globalThis.fetch = async () => {
      throw new Error('LLM provider timeout');
    };
    try {
      const result = await suggestRunbookSteps({
        title: 'Redis cache down',
        description: 'Connection refused',
        severity: 'P1-Critical',
      });
      assert.equal(result.source, 'playbook');
      assert.ok(result.steps.length >= 3);
      assert.ok(result.disclaimer);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = originalKey;
    }
  });

  it('blocks NoSQL operator injection in getIncidents and x-webhook-secret', async () => {
    await request(app)
      .get('/api/incidents?status[$ne]=Resolved')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(400);

    const prevSecret = process.env.WEBHOOK_SECRET;
    process.env.WEBHOOK_SECRET = 'test-webhook-secret';
    try {
      await request(app)
        .post('/api/webhooks/alert')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send({ serviceName: { $ne: null }, title: 'Injected', description: 'Should fail' })
        .expect(400);
    } finally {
      if (prevSecret === undefined) delete process.env.WEBHOOK_SECRET;
      else process.env.WEBHOOK_SECRET = prevSecret;
    }
  });

  it('prevents cross-user lookup collisions on x-webhook-secret', async () => {
    const otherUser = await User.create({
      name: 'Other Engineer',
      email: 'other@cloudpulse.dev',
      passwordHash: 'hash',
    });
    await Service.create({ user: testUserId, name: 'Shared API', ownerTeam: 'Team A' });
    await Service.create({ user: otherUser._id, name: 'Shared API', ownerTeam: 'Team B' });

    const prevSecret = process.env.WEBHOOK_SECRET;
    process.env.WEBHOOK_SECRET = 'test-webhook-secret';
    try {
      await request(app)
        .post('/api/webhooks/alert')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send({ serviceName: 'Shared API', title: 'Ambiguous alert', description: 'No owner' })
        .expect(409);

      const scoped = await request(app)
        .post('/api/webhooks/alert')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send({
          serviceName: 'Shared API',
          userEmail: 'other@cloudpulse.dev',
          title: 'Scoped alert',
          description: 'Lands on other user service',
        })
        .expect(201);
      assert.equal(String(scoped.body.user), String(otherUser._id));
    } finally {
      if (prevSecret === undefined) delete process.env.WEBHOOK_SECRET;
      else process.env.WEBHOOK_SECRET = prevSecret;
    }
  });

  it('deduplicates active webhook alerts and verifies raw-body HMAC signatures', async () => {
    const svc = await Service.create({ user: testUserId, name: 'Dedup App', ownerTeam: 'Ops' });
    const rawJson = '{\n  "title": "Flapping 502",\n  "description": "First occurrence",\n  "severity": "P2-High"\n}';
    const ts = String(Date.now());
    const sig = `sha256=${crypto
      .createHmac('sha256', svc.apiKey)
      .update(`${ts}.${rawJson}`)
      .digest('hex')}`;

    await request(app)
      .post('/api/webhooks/alert')
      .set('Content-Type', 'application/json')
      .set('x-api-key', svc.apiKey)
      .set('x-cloudpulse-timestamp', ts)
      .set('x-cloudpulse-signature', sig)
      .send(rawJson)
      .expect(201);

    const dupRes = await request(app)
      .post('/api/webhooks/alert')
      .set('x-api-key', svc.apiKey)
      .send({ title: 'Flapping 502', description: 'Second occurrence', severity: 'P2-High' })
      .expect(200);
    assert.equal(dupRes.body.deduplicated, true);

    const active = await Incident.find({ service: svc._id, status: { $ne: 'Resolved' } });
    assert.equal(active.length, 1);
  });

  it('only auto-resolves incidents with isAutoMonitor: true', async () => {
    const svc = await Service.create({
      user: testUserId,
      name: 'Manual Title Service',
      ownerTeam: 'Ops',
      healthUrl: 'https://93.184.216.34/health',
    });
    const manual = await Incident.create({
      user: testUserId,
      title: '[Auto-Monitor] Manual user incident',
      description: 'Created manually by engineer',
      service: svc._id,
      severity: 'P2-High',
      status: 'Open',
      isAutoMonitor: false,
    });

    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({ ok: true, status: 200 });
      await checkSingleService(svc);
      const refreshed = await Incident.findById(manual._id);
      assert.equal(refreshed.status, 'Open');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
