import app from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createServer } from 'node:http';
import { createNotificationSocketServer } from './services/notificationSocketServer.js';
import { startNavigationEscalationJob } from './jobs/escalateOverdueTasks.js';
import { startRetentionSweep } from './jobs/retentionSweep.js';

try {
  await connectDatabase();

  const server = createServer(app);
  createNotificationSocketServer(server, env.CLIENT_URL);
  startNavigationEscalationJob();
  startRetentionSweep();
  server.listen(env.PORT, '0.0.0.0', () => {
    console.info(`Aarogya Drishti API listening on port ${env.PORT}`);
  });
} catch (error) {
  console.error('API startup failed. Check MONGO_URI and ensure MongoDB is reachable.', error);
  process.exitCode = 1;
}
