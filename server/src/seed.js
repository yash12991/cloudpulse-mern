import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from './config/db.js';
import Service from './models/Service.js';
import Incident from './models/Incident.js';
import User from './models/User.js';
import { syncServiceHealth } from './services/healthSyncService.js';

async function seed() {
  await connectDB();

  await Promise.all([Incident.deleteMany({}), Service.deleteMany({}), User.deleteMany({})]);
  await Service.syncIndexes();

  const demoPasswordHash = await bcrypt.hash('password123', 10);
  const demoUser = await User.create({
    name: 'Yash Sonawane',
    email: 'demo@cloudpulse.dev',
    passwordHash: demoPasswordHash,
    role: 'admin',
  });

  const services = await Service.insertMany([
    {
      user: demoUser._id,
      name: 'ExTrackify (Prod)',
      environment: 'production',
      ownerTeam: 'Yash Sonawane',
      healthUrl: 'https://ex-trackify.vercel.app',
    },
    {
      user: demoUser._id,
      name: 'WellnestProject (Prod)',
      environment: 'production',
      ownerTeam: 'Yash Sonawane',
      healthUrl: 'https://wellnest-project.vercel.app',
    },
    {
      user: demoUser._id,
      name: 'yash-portfolio',
      environment: 'production',
      ownerTeam: 'Yash Sonawane',
      healthUrl: 'https://yashsonawane.is-a.dev',
    },
    {
      user: demoUser._id,
      name: 'SavitaHospital-Prod',
      environment: 'production',
      ownerTeam: 'Yash Sonawane',
      healthUrl: 'https://savita-hospital-prod.vercel.app',
    },
  ]);

  const [extrackify, wellnest, portfolio] = services;

  await Incident.insertMany([
    {
      user: demoUser._id,
      title: 'JWT token verification latency spike on /oauth/token',
      description: 'P99 latency crossed 2.8s following Redis cluster failover.',
      service: extrackify._id,
      severity: 'P1-Critical',
      status: 'Investigating',
      runbookSteps: [
        { step: 'Verify Redis primary node health and replication lag', completed: true },
        { step: 'Inspect auth-gateway pod CPU & connection pool metrics', completed: true },
        { step: 'Failback or recycle stale connection pools', completed: false },
      ],
      rootCause: 'Connection pool did not evict half-open sockets after Redis failover.',
    },
    {
      user: demoUser._id,
      title: 'Webhook retry queue backing up on Stripe events',
      description: 'Dead-letter queue grew by 420 events over 15 minutes.',
      service: wellnest._id,
      severity: 'P2-High',
      status: 'Open',
      runbookSteps: [
        { step: 'Check Stripe webhook delivery dashboard for 5xx responses', completed: false },
        { step: 'Scale worker replicas from 2 to 4', completed: false },
      ],
    },
    {
      user: demoUser._id,
      title: 'TLS certificate renewal warning on custom domain',
      description: 'Cert-manager logged rate-limit warning; auto-resolved after backoff.',
      service: portfolio._id,
      severity: 'P3-Medium',
      status: 'Resolved',
      runbookSteps: [
        { step: 'Verify ACME challenge DNS TXT propagation', completed: true },
        { step: 'Confirm new certificate expiration date', completed: true },
      ],
      rootCause: 'Temporary Let’s Encrypt rate limit.',
      resolutionNotes: 'Cert-manager backoff succeeded; cert valid for 90 days.',
      resolvedAt: new Date(Date.now() - 3600 * 1000 * 5),
    },
  ]);

  await Promise.all(services.map((s) => syncServiceHealth(s._id)));

  console.log('Seeded demo user (demo@cloudpulse.dev), 4 services, and 3 incidents.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
