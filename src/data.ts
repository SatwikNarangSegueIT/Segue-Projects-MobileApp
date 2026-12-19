import { useCallback, useEffect, useState } from 'react';
import type { Request } from './api';
import type { Query } from './model';

interface Result<T> {
  key: string;
  data?: T;
  error?: string;
  loading: boolean;
}

export function useData<T>(request: Request, path: string, query?: Query, enabled = true) {
  const key = JSON.stringify([path, query]);
  const [result, setResult] = useState<Result<T>>({ key, loading: true });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const [url, parameters] = JSON.parse(key) as [string, Query | null];
    setResult((previous) => ({ key, data: previous.key === key ? previous.data : undefined, loading: true }));
    request<T>(url, 'GET', undefined, parameters ?? undefined).then(
      (data) => active && setResult({ key, data, loading: false }),
      (error: Error) => active && setResult((previous) => ({ ...previous, key, error: error.message, loading: false })),
    );
    return () => { active = false; };
  }, [enabled, key, request, revision]);

  return { ...(enabled ? result.key === key ? result : { key, loading: true } : { key, loading: false }), reload };
}

export function useDebounced(value: string): string {
  const [result, setResult] = useState(value);
  useEffect(() => {
    const delay = setTimeout(() => setResult(value), 250);
    return () => clearTimeout(delay);
  }, [value]);
  return result;
}
