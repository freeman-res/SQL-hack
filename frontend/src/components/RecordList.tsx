import { useState } from 'react';
import type { ReactNode } from 'react';
import { display, fieldName } from '../utils/formatters';
import type { PaginatedResponse, References, Row } from '../api/types';
import { useResource } from '../api/useResource';
export type Column = [string, string, ((row: Row) => ReactNode)?];
export default function RecordList({ path, title, columns, refs, revision, onSelect, statuses, fieldFilter = true }: {
  path: string; title: string; columns: Column[]; refs: References; revision: number;
  onSelect?: (row: Row) => void; statuses?: [string, string][]; fieldFilter?: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const [field, setField] = useState('');
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const params = new URLSearchParams({ limit: '20', offset: String(offset) });
  if (field) params.set('field_id', field);
  if (status) params.set(path.startsWith('/observations') ? 'quality' : 'status', status);
  const { data, error, loading } = useResource<PaginatedResponse<Row>>(`${path}${path.includes('?') ? '&' : '?'}${params}`, revision + retry);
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
