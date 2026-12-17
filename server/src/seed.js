import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import Service from './models/Service.js';
import Incident from './models/Incident.js';
import { syncServiceHealth } from './services/healthSyncService.js';

async function seed() {
  await connectDB();

  await Incident.deleteMany({});
  await Service.deleteMany({});

  const services = await Service.insertMany([
    {
      name: 'cloudpulse-api',
      environment: 'production',
      ownerTeam: 'Platform Core',
      healthUrl: 'http://localhost:5001/api/health',
    },
    {
      name: 'github-cloudpulse-repo',
      environment: 'production',
      ownerTeam: 'DevOps',
      healthUrl: 'https://api.github.com/repos/yash12991/cloudpulse-mern',
    },
    {
      name: 'github-ysui-repo',
      environment: 'staging',
      ownerTeam: 'Frontend UI',
      healthUrl: 'https://api.github.com/repos/yash12991/YSUI',
    },
    {
      name: 'billing-worker',
      environment: 'production',
      ownerTeam: 'Payments Core',
    },
  ]);

  const [apiSvc, , ysuiSvc, billing] = services;

  await Incident.insertMany([
    {
      title: 'JWT token verification latency spike on /oauth/token',
      description: 'P99 latency crossed 2.8s following Redis cluster failover.',
      service: apiSvc._id,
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
      title: 'Webhook retry queue backing up on Stripe events',
      description: 'Dead-letter queue grew by 420 events over 15 minutes.',
      service: billing._id,
      severity: 'P2-High',
      status: 'Open',
      runbookSteps: [
        { step: 'Check Stripe webhook delivery dashboard for 5xx responses', completed: false },
        { step: 'Scale billing-worker replicas from 2 to 4', completed: false },
      ],
    },
    {
      title: 'TLS certificate renewal warning on staging ingress',
      description: 'Cert-manager logged rate-limit warning; auto-resolved after backoff.',
      service: ysuiSvc._id,
      severity: 'P3-Medium',
      status: 'Resolved',
      runbookSteps: [
        { step: 'Verify ACME challenge DNS TXT propagation', completed: true },
        { step: 'Confirm new certificate expiration date', completed: true },
      ],
      rootCause: 'Temporary Let’s Encrypt staging rate limit.',
      resolutionNotes: 'Cert-manager backoff succeeded; cert valid for 90 days.',
      resolvedAt: new Date(Date.now() - 3600 * 1000 * 5),
    },
  ]);

  await Promise.all(services.map((s) => syncServiceHealth(s._id)));

  console.log('Seeded 4 services and 3 incidents with synced health statuses.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
