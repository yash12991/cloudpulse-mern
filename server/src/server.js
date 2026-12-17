import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';
import { validateEnv } from './config/env.js';
import { runAllHealthChecks } from './services/healthCheckService.js';

const PORT = process.env.PORT || 5001;
const MONITOR_INTERVAL_MS = 60_000;
let monitorRunning = false;

async function startServer() {
  try {
    validateEnv();
    await connectDB();
    app.listen(PORT, () => {
      console.log(`CloudPulse API running on http://localhost:${PORT}`);
    });

    // Single-instance background scheduler with overlap guard.
    // Note: For multi-instance or serverless deployments, trigger /api/services/health-check
    // from an external cron or move this loop into a dedicated worker (e.g., BullMQ).
    setInterval(async () => {
      if (monitorRunning) return;
      monitorRunning = true;
      try {
        await runAllHealthChecks();
      } catch (err) {
        console.error('Background health check failed:', err.message);
      } finally {
        monitorRunning = false;
      }
    }, MONITOR_INTERVAL_MS);
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
