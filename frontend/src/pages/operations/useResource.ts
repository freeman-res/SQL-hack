import { useEffect, useState } from 'react';
import type { ProtectedApi } from '../../api/ApiContext';
import { useApi } from '../../api/useApi';
export function useResource<T>(path: string, revision = 0) {
  const api = useApi();
  const [state, setState] = useState<{ api: ProtectedApi; path: string; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    api.get<T>(path, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ api, path, revision, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ api, path, revision, error: error instanceof Error ? error.message : 'Не удалось загрузить данные' });
    });
    return () => controller.abort();
  }, [api, path, revision]);
  if (!state || state.api !== api || state.path !== path || state.revision !== revision) return { loading: true, data: undefined, error: undefined };
  return { ...state, loading: false };
}
