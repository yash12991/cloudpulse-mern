import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';
import { runAllHealthChecks } from './services/healthCheckService.js';

const PORT = process.env.PORT || 5001;
const MONITOR_INTERVAL_MS = 60_000;

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`CloudPulse API running on http://localhost:${PORT}`);
    });

    setInterval(() => {
      runAllHealthChecks().catch((err) => {
        console.error('Background health check failed:', err.message);
      });
    }, MONITOR_INTERVAL_MS);
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
