import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import app from '../src/app.js';
import Incident from '../src/models/Incident.js';
import Service from '../src/models/Service.js';

let mongoServer;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Service.deleteMany({}), Incident.deleteMany({})]);
});

describe('API', () => {
  it('GET /api/health returns an ok status', async () => {
    const response = await request(app).get('/api/health').expect(200);

    assert.equal(response.body.status, 'ok');
  });

  it('creates a service and rejects duplicate names', async () => {
    const service = {
      name: 'Payments API',
      ownerTeam: 'Payments',
      environment: 'production',
    };

    const created = await request(app).post('/api/services').send(service).expect(201);
    assert.equal(created.body.name, service.name);
    assert.equal(created.body.status, 'Operational');

    const duplicate = await request(app).post('/api/services').send(service).expect(409);
    assert.match(duplicate.body.message, /duplicate/i);
  });

  it('creates a critical incident and syncs service status to Outage', async () => {
    const service = await Service.create({ name: 'Payments API', ownerTeam: 'Payments' });

    const response = await request(app)
      .post('/api/incidents')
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
      name: 'Payments API',
      ownerTeam: 'Payments',
      status: 'Outage',
    });
    const incident = await Incident.create({
      title: 'Payment failures',
      description: 'Payments are failing.',
      service: service.id,
      severity: 'P1-Critical',
    });

    const response = await request(app)
      .patch(`/api/incidents/${incident.id}`)
      .send({ status: 'Resolved' })
      .expect(200);

    assert.equal(response.body.status, 'Resolved');
    assert.ok(response.body.resolvedAt);
    assert.equal((await Service.findById(service.id)).status, 'Operational');
  });

  it('returns 400 for missing required fields', async () => {
    await request(app).post('/api/services').send({ name: 'Payments API' }).expect(400);
    const service = await Service.create({ name: 'Payments API', ownerTeam: 'Payments' });
    await request(app).post('/api/incidents').send({ service: service.id }).expect(400);
  });

  it('returns 400 for an invalid ObjectId', async () => {
    await request(app).patch('/api/incidents/not-an-object-id').send({ status: 'Resolved' }).expect(400);
  });
});
