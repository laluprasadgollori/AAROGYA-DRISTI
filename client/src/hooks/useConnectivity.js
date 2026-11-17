import { useCallback, useEffect, useState } from 'react';

export function useConnectivity() {
  const [connection, setConnection] = useState(() => (navigator.onLine ? 'checking' : 'offline'));
  const ping = useCallback(async () => {
    if (!navigator.onLine) {
      setConnection('offline');
      return false;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch('/api/v1/health', {
        cache: 'no-store',
        signal: controller.signal,
      });
      setConnection(response.ok ? 'online' : 'server-unavailable');
      return response.ok;
    } catch {
      setConnection('server-unavailable');
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => void ping();
    const handleOffline = () => setConnection('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void ping();
    const timer = window.setInterval(() => void ping(), 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(timer);
    };
  }, [ping]);

  return { isOnline: connection === 'online', connection, refresh: ping };
}
