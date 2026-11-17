import { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth.js';
import { useConnectivity } from '../hooks/useConnectivity.js';
import {
  clearDownloadedContent,
  getOfflineStorageSummary,
  getOfflineSyncState,
  getOutboxOperations,
  resolveOutboxConflict,
  updateOutboxOperation,
} from '../services/offlineDatabase.js';

const panelClass = 'grid gap-3 rounded-2xl border border-border bg-surface p-5';
const actionClass = 'min-h-touch rounded-xl border border-border px-4 font-semibold';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

export function OfflinePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const [summary, setSummary] = useState(null);
  const [operations, setOperations] = useState([]);
  const [syncState, setSyncState] = useState(null);
  const [error, setError] = useState('');
  const [cleared, setCleared] = useState(false);
  const userId = user?.id || 'guest';

  const reload = useCallback(async () => {
    try {
      const [storageSummary, queued, state] = await Promise.all([
        getOfflineStorageSummary(userId),
        getOutboxOperations(userId),
        getOfflineSyncState(userId),
      ]);
      setSummary(storageSummary);
      setOperations(queued);
      setSyncState(state || null);
      setError('');
    } catch {
      setError(t('offline.storageUnavailable'));
    }
  }, [userId, t]);

  useEffect(() => {
    void reload();
    window.addEventListener('aarogya:sync-complete', reload);
    return () => window.removeEventListener('aarogya:sync-complete', reload);
  }, [reload]);

  const pending = operations.filter((item) => item.status === 'pending');
  const conflicts = operations.filter((item) => item.status === 'conflict');
  const failures = operations.filter((item) => item.status === 'failed');

  async function clearCache() {
    setError('');
    try {
      await clearDownloadedContent();
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              name.startsWith('aarogya-readonly-api-') || name.startsWith('aarogya-static-'),
          )
          .map((name) => caches.delete(name)),
      );
      setCleared(true);
      await reload();
    } catch {
      setError(t('offline.clearError'));
    }
  }

  async function retrySync() {
    try {
      await Promise.all(
        operations
          .filter((item) => item.status === 'failed' || item.status === 'pending')
          .map((item) =>
            updateOutboxOperation(item.clientOpId, {
              status: 'pending',
              attempts: 0,
              nextAttemptAt: new Date().toISOString(),
              failureReason: '',
              failureCode: '',
            }),
          ),
      );
      await reload();
    } catch {
      setError(t('offline.retryError'));
      return;
    }
    window.dispatchEvent(new Event('aarogya:sync-retry'));
  }

  return (
    <main className="mx-auto grid max-w-4xl gap-5 px-4 py-8 sm:px-6">
      <section className={panelClass}>
        <h1 className="text-2xl font-bold">{t('offline.title')}</h1>
        <p className="leading-7 text-muted">{t('offline.description')}</p>
        {summary && (
          <dl className="grid gap-3 sm:grid-cols-2">
            <Metric label={t('offline.storageUsed')} value={formatBytes(summary.usage)} />
            <Metric label={t('offline.storageQuota')} value={formatBytes(summary.quota)} />
            <Metric label={t('offline.cachedEducation')} value={summary.content} />
            <Metric label={t('offline.encryptedRecords')} value={summary.records} />
            <Metric label={t('offline.savedReminders')} value={summary.reminders} />
            <Metric label={t('offline.pendingOperations')} value={summary.outbox} />
          </dl>
        )}
        {error && (
          <p className="text-red-700" role="alert">
            {error}
          </p>
        )}
        {cleared && <p role="status">{t('offline.cleared')}</p>}
        <button className={actionClass} onClick={clearCache} type="button">
          {t('offline.clear')}
        </button>
        <p className="text-sm text-muted">{t('offline.clearNotice')}</p>
      </section>

      <section className={panelClass}>
        <h2 className="text-xl font-bold">{t('offline.syncStatus')}</h2>
        <p>
          {t('offline.connection')}: {t(isOnline ? 'app.online' : 'app.offline')}
        </p>
        <p>
          {t('offline.lastSync')}:{' '}
          {syncState?.lastSyncAt
            ? new Date(syncState.lastSyncAt).toLocaleString()
            : t('offline.never')}
        </p>
        {syncState?.lastError && <p className="text-amber-800">{syncState.lastError}</p>}
        <div className="flex flex-wrap gap-3 text-sm">
          <span>
            {t('offline.pending')}: {pending.length}
          </span>
          <span>
            {t('offline.conflicts')}: {conflicts.length}
          </span>
          <span>
            {t('offline.failures')}: {failures.length}
          </span>
        </div>
        <button className={actionClass} disabled={!isOnline} onClick={retrySync} type="button">
          {t('offline.retry')}
        </button>
        {!isOnline && <p className="text-sm text-muted">{t('offline.waitingForNetwork')}</p>}
        {operations.length > 0 && (
          <ul className="grid gap-3">
            {operations.map((operation) => (
              <li className="rounded-xl border border-border p-3" key={operation.clientOpId}>
                <strong>{t(`offline.operation.${operation.type}`)}</strong>
                <p className="mt-1 text-sm">{t(`offline.status.${operation.status}`)}</p>
                {operation.failureReason && (
                  <p className="mt-1 text-sm text-amber-800">{operation.failureReason}</p>
                )}
                {operation.status === 'conflict' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      className={actionClass}
                      onClick={async () => {
                        await resolveOutboxConflict(operation, 'keep-local');
                        await reload();
                      }}
                      type="button"
                    >
                      {t('offline.keepLocal')}
                    </button>
                    <button
                      className={actionClass}
                      onClick={async () => {
                        await resolveOutboxConflict(operation, 'use-server');
                        await reload();
                      }}
                      type="button"
                    >
                      {t('offline.useServer')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded-xl bg-brand-soft p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-bold">{value}</dd>
    </div>
  );
}

Metric.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
};
