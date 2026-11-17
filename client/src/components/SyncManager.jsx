import { useEffect, useRef } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { useConnectivity } from '../hooks/useConnectivity.js';
import { syncPendingOperations } from '../services/syncEngine.js';

export function SyncManager() {
  const { user } = useAuth();
  const { isOnline } = useConnectivity();
  const syncing = useRef(false);
  const userId = user?.id || 'guest';

  useEffect(() => {
    if (!isOnline || syncing.current) return undefined;
    let active = true;
    const run = async () => {
      if (!active || syncing.current) return;
      syncing.current = true;
      try {
        await syncPendingOperations(userId);
        if (user?.id) await syncPendingOperations('guest');
      } catch (error) {
        window.dispatchEvent(
          new CustomEvent('aarogya:sync-error', {
            detail: { message: error.response?.data?.error?.message || error.message },
          }),
        );
      } finally {
        syncing.current = false;
      }
    };
    void run();
    const timer = window.setInterval(() => void run(), 60000);
    window.addEventListener('aarogya:sync-retry', run);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('aarogya:sync-retry', run);
    };
  }, [isOnline, user?.id, userId]);

  return null;
}
