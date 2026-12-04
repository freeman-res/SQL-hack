import type { ProtectedApi } from './ApiContext';
import type { PaginatedResponse, Row } from './types';

export async function allRows(api: ProtectedApi, path: string, signal?: AbortSignal): Promise<Row[]> {
  const result: Row[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await api.get<PaginatedResponse<Row>>(`${path}${path.includes('?') ? '&' : '?'}limit=100&offset=${offset}`, signal);
    result.push(...page.items);
    if (offset + page.items.length >= page.total || page.items.length === 0) return result;
  }
}
