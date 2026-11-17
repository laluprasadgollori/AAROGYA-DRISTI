import { apiClient } from './apiClient.js';
import {
  getOutboxOperations,
  removeOutboxOperation,
  savePrivateRecords,
  setOfflineSyncState,
  updateOutboxOperation,
} from './offlineDatabase.js';

let activeSync = false;

function retryDelay(attempts) {
  return Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(attempts, 12));
}

export async function syncPendingOperations(userId) {
  if (activeSync) return { synced: 0, pending: 0 };
  activeSync = true;
  try {
    const queued = await getOutboxOperations(userId);
    const ready = queued.filter(
      (operation) =>
        operation.status === 'pending' && new Date(operation.nextAttemptAt).getTime() <= Date.now(),
    );
    if (!ready.length) return { synced: 0, pending: queued.length };

    const registration = ready.find((operation) => operation.type === 'patient_registration');
    const batch = registration ? [registration] : ready;
    const payload = {
      operations: batch.map(({ clientOpId, type, payload: data, createdAt, attempts }) => ({
        clientOpId,
        type,
        payload: data,
        createdAt,
        attempts,
      })),
    };
    const { data } = await apiClient.post('/sync/batch', payload, {
      timeout: 30000,
      _skipAuth: userId === 'guest',
    });
    for (const result of data.results) {
      const current = ready.find((operation) => operation.clientOpId === result.clientOpId);
      if (!current) continue;
      if (['completed', 'duplicate'].includes(result.status)) {
        await removeOutboxOperation(result.clientOpId);
      } else if (result.status === 'conflict') {
        await updateOutboxOperation(result.clientOpId, {
          status: 'conflict',
          failureReason: result.reason,
          serverResourceId: result.resourceId,
        });
      } else if (result.status === 'failed') {
        await updateOutboxOperation(result.clientOpId, {
          status: 'failed',
          failureReason: result.reason,
          failureCode: result.reasonCode,
        });
      } else {
        const attempts = current.attempts + 1;
        await updateOutboxOperation(result.clientOpId, {
          status: attempts >= 8 ? 'failed' : 'pending',
          attempts,
          nextAttemptAt: new Date(Date.now() + retryDelay(attempts)).toISOString(),
          failureReason:
            attempts >= 8
              ? 'The item could not be synced after several attempts. Review it before retrying.'
              : result.reason,
          failureCode: result.reasonCode,
        });
      }
    }

    if (userId !== 'guest' && (data.refresh?.appointments || data.refresh?.notifications)) {
      await savePrivateRecords(userId, [
        ...(data.refresh.appointments || []).map((item) => ({
          ...item,
          offlineType: 'appointment',
        })),
        ...(data.refresh.notifications || []).map((item) => ({
          ...item,
          offlineType: 'notification',
        })),
      ]);
    }
    const completed = data.results.filter((item) =>
      ['completed', 'duplicate'].includes(item.status),
    ).length;
    await setOfflineSyncState(userId, {
      lastSyncAt: data.syncedAt,
      lastError: '',
    });
    window.dispatchEvent(
      new CustomEvent('aarogya:sync-complete', {
        detail: { userId, synced: completed, refresh: data.refresh },
      }),
    );
    const remaining = await getOutboxOperations(userId);
    return { synced: completed, pending: remaining.length };
  } catch (error) {
    const queued = await getOutboxOperations(userId);
    for (const operation of queued.filter((item) => item.status === 'pending')) {
      const attempts = operation.attempts + 1;
      await updateOutboxOperation(operation.clientOpId, {
        attempts,
        status: attempts >= 8 ? 'failed' : 'pending',
        nextAttemptAt: new Date(Date.now() + retryDelay(attempts)).toISOString(),
        failureReason:
          attempts >= 8
            ? 'The item could not be synced after several attempts. Review it before retrying.'
            : 'Could not reach the server. It will retry automatically.',
      });
    }
    await setOfflineSyncState(userId, {
      lastError: error.response?.data?.error?.message || 'Could not reach the server.',
    });
    throw error;
  } finally {
    activeSync = false;
  }
}
