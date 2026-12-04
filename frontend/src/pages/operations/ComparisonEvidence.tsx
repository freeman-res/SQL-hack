import { useState } from 'react';
import { display } from './model';
import type { Page, Row } from './model';
import { useResource } from './useResource';

type Evidence = { mean_ndvi?: number | null; issue_share?: number | null; valid_observations?: number } | null;

function evidence(value: unknown): string {
  if (!value || typeof value !== 'object') return 'Нет сопоставимых наблюдений';
  const row = value as Evidence;
  return `NDVI: ${display(row?.mean_ndvi)}; проблемные фрагменты: ${row?.issue_share == null ? 'нет данных' : `${(row.issue_share * 100).toFixed(1)}%`}; измерений: ${row?.valid_observations ?? 0}`;
}

function EvidenceTable({ path, title, columns }: { path: string; title: string; columns: [string, string, (row: Row) => string][] }) {
  const [offset, setOffset] = useState(0);
  const { data, error, loading } = useResource<Page>(`${path}&limit=20&offset=${offset}`, 0);
  return <section className="ops-panel" aria-label={title}>
    <h2>{title}</h2>
    {loading && <p role="status">Загрузка...</p>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <p>Записей: {data.total}. Сопоставление показывает данные, но само по себе не доказывает причину изменения.</p>
      {data.items.length > 0 && <div className="ops-table-scroll"><table><caption>{title}</caption>
        <thead><tr>{columns.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
        <tbody>{data.items.map((row, index) => <tr key={String(row.inspection_id ?? row.task_id ?? index)}>
          {columns.map(([key, , render]) => <td key={key}>{render(row)}</td>)}
        </tr>)}</tbody>
      </table></div>}
      <nav className="ops-toolbar" aria-label={`Страницы: ${title}`}>
        <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Назад</button>
        <span>{data.items.length ? `${offset + 1}-${offset + data.items.length}` : '0'} из {data.total}</span>
        <button disabled={offset + data.items.length >= data.total} onClick={() => setOffset(offset + 20)}>Далее</button>
      </nav>
    </>}
  </section>;
}

export default function ComparisonEvidence({ asOf }: { asOf: string }) {
  return <>
    <EvidenceTable key={`inspection-${asOf}`} path={`/analytics/comparison?as_of=${asOf}`} title="Доказательства по наземным обходам"
      columns={[
        ['inspection_id', 'Обход', row => display(row.inspection_id)],
        ['flight_id', 'Рейс', row => display(row.flight_id)],
        ['match_type', 'Связь', row => display(row.match_type)],
        ['moisture_pct', 'Влажность, %', row => display(row.moisture_pct)],
        ['assessment', 'Оценка', row => display(row.assessment)],
        ['flight_evidence', 'Данные рейса', row => evidence(row.flight_evidence)],
      ]} />
    <EvidenceTable key={`task-${asOf}`} path={`/analytics/before-after?as_of=${asOf}`} title="До и после закрытия поручения"
      columns={[
        ['task_id', 'Поручение', row => display(row.task_id)],
        ['closed_on', 'Закрыто', row => display(row.closed_on)],
        ['before_flight_id', 'Рейс до', row => display(row.before_flight_id)],
        ['before_evidence', 'До', row => evidence(row.before_evidence)],
        ['after_flight_id', 'Рейс после', row => display(row.after_flight_id)],
        ['after_evidence', 'После', row => evidence(row.after_evidence)],
      ]} />
  </>;
}
