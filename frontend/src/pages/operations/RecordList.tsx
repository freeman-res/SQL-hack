import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { display, fieldName } from './model';
import type { Page, References, Row } from './model';
import { useResource } from './useResource';
export type Column = [string, string, ((row: Row) => ReactNode)?];
function initialFilter(name: string) { return new URLSearchParams(window.location.search).get(name) ?? ''; }
export default function RecordList({ path, title, columns, refs, revision, onSelect, statuses, fieldFilter = true }: {
  path: string; title: string; columns: Column[]; refs: References; revision: number;
  onSelect?: (row: Row) => void; statuses?: [string, string][]; fieldFilter?: boolean;
}) {
  const [offset, setOffset] = useState(Number(initialFilter('offset')) || 0);
  const [field, setField] = useState(initialFilter('field_id'));
  const [status, setStatus] = useState(initialFilter(path.startsWith('/observations') ? 'quality' : 'status'));
  const [ndviMin, setNdviMin] = useState(initialFilter('ndvi_min'));
  const [ndviMax, setNdviMax] = useState(initialFilter('ndvi_max'));
  const [issueType, setIssueType] = useState(initialFilter('issue_type'));
  const [sortBy, setSortBy] = useState(initialFilter('sort_by') || 'started_at');
  const [sortOrder, setSortOrder] = useState(initialFilter('sort_order') || 'desc');
  const [retry, setRetry] = useState(0);
  const isObservation = path.startsWith('/observations');
  const isFlight = path.startsWith('/flights');
  const params = new URLSearchParams({ limit: '20', offset: String(offset) });
  if (field) params.set('field_id', field);
  if (status) params.set(isObservation ? 'quality' : 'status', status);
  if (isObservation) {
    if (ndviMin) params.set('ndvi_min', ndviMin);
    if (ndviMax) params.set('ndvi_max', ndviMax);
    if (issueType) params.set('issue_type', issueType);
  }
  if (isFlight) { params.set('sort_by', sortBy); params.set('sort_order', sortOrder); }
  const query = params.toString();
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const name of ['offset', 'field_id', 'status', 'quality', 'ndvi_min', 'ndvi_max', 'issue_type', 'sort_by', 'sort_order']) url.searchParams.delete(name);
    new URLSearchParams(query).forEach((value, name) => {
      if (name !== 'limit' && (name !== 'offset' || value !== '0')) url.searchParams.set(name, value);
    });
    window.history.replaceState(null, '', url.pathname + url.search);
  }, [query]);
  const { data, error, loading } = useResource<Page>(`${path}${path.includes('?') ? '&' : '?'}${query}`, revision + retry);
  return <section className="ops-panel" aria-label={title}>
    <h2>{title}</h2>
    <div className="ops-toolbar">
      {fieldFilter && <label>Фильтр по полю<select aria-label="Фильтр по полю" value={field} onChange={e => { setField(e.target.value); setOffset(0); }}>
        <option value="">Все поля</option>{refs.fields.map(row => <option key={row.id} value={row.id}>{fieldName(refs, row.id)}</option>)}
      </select></label>}
      {statuses && <label>Фильтр по состоянию<select aria-label="Фильтр по состоянию" value={status} onChange={e => { setStatus(e.target.value); setOffset(0); }}>
        <option value="">Все состояния</option>{statuses.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select></label>}
      <button onClick={() => setRetry(n => n + 1)}>Обновить список</button>
      {isObservation && <>
        <label>NDVI от<input type="number" step="0.01" min="-1" max="1" value={ndviMin} onChange={e => { setNdviMin(e.target.value); setOffset(0); }} /></label>
        <label>NDVI до<input type="number" step="0.01" min="-1" max="1" value={ndviMax} onChange={e => { setNdviMax(e.target.value); setOffset(0); }} /></label>
        <label>Тип проблемы<select value={issueType} onChange={e => { setIssueType(e.target.value); setOffset(0); }}>
          <option value="">Все типы</option>{refs.issue_types.map(row => <option key={String(row.code)} value={String(row.code)}>{String(row.name)}</option>)}
        </select></label>
      </>}
      {isFlight && <>
        <label>Сортировка<select value={sortBy} onChange={e => { setSortBy(e.target.value); setOffset(0); }}>
          <option value="started_at">Дата полёта</option><option value="code">Код</option><option value="id">ID</option>
        </select></label>
        <label>Порядок<select value={sortOrder} onChange={e => { setSortOrder(e.target.value); setOffset(0); }}>
          <option value="desc">Сначала новые</option><option value="asc">Сначала старые</option>
        </select></label>
      </>}
    </div>
    {loading && <p role="status">Загрузка…</p>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>Всего записей: {data.total}</p>
      {data.items.length ? <div className="ops-table-scroll"><table><caption>{title}</caption>
        <thead><tr>{columns.map(([key, name]) => <th key={key} scope="col">{name}</th>)}{onSelect && <th scope="col">Карточка</th>}</tr></thead>
        <tbody>{data.items.map((row, index) => <tr key={row.id ?? row.inspection_id as number ?? index}>
          {columns.map(([key, , render]) => <td key={key}>{render ? render(row) : key === 'field_id' ? fieldName(refs, row[key]) : display(row[key])}</td>)}
          {onSelect && <td><button onClick={() => onSelect(row)} aria-label={`Открыть запись ${row.code ?? row.id}`}>Открыть</button></td>}
        </tr>)}</tbody>
      </table></div> : <p>По выбранным условиям записей нет.</p>}
      <nav className="ops-toolbar" aria-label={`Страницы: ${title}`}>
        <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Назад</button>
        <span>{data.items.length ? `${offset + 1}–${offset + data.items.length}` : '0'} из {data.total}</span>
        <button disabled={offset + data.items.length >= data.total} onClick={() => setOffset(offset + 20)}>Далее</button>
      </nav>
    </>}
  </section>;
}
