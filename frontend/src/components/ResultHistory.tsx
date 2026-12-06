import { useEffect, useState } from "react";
import { useApi } from "../api/useApi";
import type { PaginatedResponse } from "../api/types";

export type SavedResult = { id: number; status: string; created_at?: string; author?: string | null };
export default function ResultHistory<T extends SavedResult>({ url, title, selected, revision = 0, disabled = false, describe, onSelect }: {
  url: string; title: string; selected: number | null; revision?: number | string; disabled?: boolean;
  describe: (row: T) => string; onSelect: (id: number) => void;
}) {
  const api = useApi();
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<PaginatedResponse<T> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.get<PaginatedResponse<T>>(`${url}?limit=20&offset=${offset}`, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setData(value); setError(""); } })
      .catch(cause => { if (!controller.signal.aborted) setError(String(cause)); });
    return () => controller.abort();
  }, [api, url, offset, revision]);
  return <section aria-label={title} className="features-panel">
    <h3>{title}</h3>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Загрузка истории…</p>}
    {data && <>
      <p>Сохранено: {data.total}</p>
      {!data.items.length && <p>На этой странице результатов нет.</p>}
      <ul>{data.items.map(row => <li key={row.id}>
        <button className="features-button" disabled={disabled} type="button" aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}>Открыть №{row.id}</button>
        {" "}{row.status} · {row.created_at ?? "—"} · {row.author ?? "автор не указан"} · {describe(row)}
      </li>)}</ul>
      <button className="features-button" type="button" disabled={disabled || !offset} onClick={() => setOffset(Math.max(0, offset - 20))}>Предыдущие результаты</button>
      <button className="features-button" type="button" disabled={disabled || offset + 20 >= data.total} onClick={() => setOffset(offset + 20)}>Следующие результаты</button>
    </>}
  </section>;
}
