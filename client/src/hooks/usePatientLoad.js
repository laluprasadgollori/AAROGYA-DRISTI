import { useCallback, useEffect, useState } from 'react';

export function usePatientLoad(loader, dependencies = []) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(false);
    try {
      setData(await loader());
    } catch {
      setError(true);
    } finally {
      setIsLoading(false);
    }
    // The caller supplies stable dependencies for its loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const handleSync = () => reload();
    window.addEventListener('aarogya:sync-complete', handleSync);
    return () => window.removeEventListener('aarogya:sync-complete', handleSync);
  }, [reload]);

  return { data, setData, isLoading, error, reload };
}
