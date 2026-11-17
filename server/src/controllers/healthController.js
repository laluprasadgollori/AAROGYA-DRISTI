import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { getHealthStatus } from '../services/healthService.js';

export function getHealth(req, res) {
  const health = getHealthStatus({
    databaseState: mongoose.connection.readyState,
    storageConfigured: Boolean(env.STORAGE_ENDPOINT),
  });

  res.status(health.status === 'ok' ? 200 : 503).json(health);
}
