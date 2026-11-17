import test from 'node:test';
import assert from 'node:assert/strict';
import { getHealthStatus } from '../src/services/healthService.js';

test('health reports connected API and unconfigured optional storage', () => {
  assert.deepEqual(getHealthStatus({ databaseState: 1, storageConfigured: false }), {
    status: 'ok',
    services: {
      api: 'ok',
      database: 'connected',
      storage: 'not_configured',
    },
  });
});

test('health reports a degraded state when the database is disconnected', () => {
  const result = getHealthStatus({ databaseState: 0, storageConfigured: true });

  assert.equal(result.status, 'degraded');
  assert.equal(result.services.database, 'disconnected');
  assert.equal(result.services.storage, 'configured_unverified');
});
