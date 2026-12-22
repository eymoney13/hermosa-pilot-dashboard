import { useAuth } from '@clerk/expo';
import { useCallback, useEffect, useRef, useState } from 'react';

import { apiGet } from '@/api/client';

export interface ApiState<T> {
  data: T | null;
  error: Error | null;
  /** True during the first load, before there is anything to show. */
  loading: boolean;
  /** True during a pull-to-refresh, while the previous data stays on screen. */
  refreshing: boolean;
  refresh: () => void;
}

/**
 * Load a /api/v1 path for whoever is signed in. Reloads when the account
 * changes (signing in unlocks Pro data, signing out locks it again), and keeps
 * showing the last good data while a refresh is in flight.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const { getToken, isLoaded, userId } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generation, setGeneration] = useState(0);
  const manual = useRef(false);

  useEffect(() => {
    if (!isLoaded || !path) return;
    const controller = new AbortController();
    const isManual = manual.current;
    manual.current = false;
    if (isManual) setRefreshing(true);
    else setLoading(true);
    (async () => {
      try {
        const token = userId ? await getToken() : null;
        const result = await apiGet<T>(path, token, controller.signal);
        if (controller.signal.aborted) return;
        setData(result);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => controller.abort();
  }, [path, isLoaded, userId, getToken, generation]);

  const refresh = useCallback(() => {
    manual.current = true;
    setGeneration((g) => g + 1);
  }, []);

  return { data, error, loading: loading && data === null, refreshing, refresh };
}
