export function getHealthStatus({ databaseState, storageConfigured }) {
  const database = databaseState === 1 ? 'connected' : 'disconnected';

  return {
    status: database === 'connected' ? 'ok' : 'degraded',
    services: {
      api: 'ok',
      database,
      storage: storageConfigured ? 'configured_unverified' : 'not_configured',
    },
  };
}
