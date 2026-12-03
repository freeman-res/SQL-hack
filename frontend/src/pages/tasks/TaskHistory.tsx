import { useResource } from '../../api/useResource';
import { display } from '../../utils/formatters';

export default function TaskHistory({ id, revision }: { id: number; revision: number }) {
  const { data, error, loading } = useResource<Record<string, unknown>[]>(`/tasks/${id}/history`, revision);
  return <section><h3>История поручения</h3>{loading && <p>Загрузка истории…</p>}{error && <p role="alert">{error}</p>}
    <ol>{data?.map((row, index) => <li key={index}>{display(row.changed_at)} · {display(row.old_status)} → {display(row.new_status)}
      {' · '}{display(row.actor)}{row.event_kind === 'import_snapshot' ? ' · Состояние при импорте; дата прежнего перехода неизвестна' : ''}
      {row.reason ? ` · ${display(row.reason)}` : ''}</li>)}</ol>
  </section>;
}
