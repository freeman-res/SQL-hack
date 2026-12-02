import { useState } from 'react';
import { useApi } from '../../api/useApi';
import EntryForm from './EntryForm';
import { display, fieldName } from './model';
import type { Page, References, Row } from './model';
import { useResource } from './useResource';

const detailLabels: Record<string, string> = {
  code: 'Код', field_id: 'Поле', action: 'Действие', status: 'Статус', priority: 'Приоритет',
  due_date: 'Срок', created_by: 'Автор', created_at: 'Создано', closed_on: 'Закрыто', result: 'Результат',
  drone_code: 'Дрон', pilot_name: 'Пилот', started_at: 'Начало (UTC)', ended_at: 'Конец (UTC)', route_code: 'Маршрут',
  flight_code: 'Рейс', fragment_code: 'Фрагмент', ndvi: 'NDVI', area_ha: 'Площадь, га', quality: 'Качество',
  control_priority: 'Контроль', file_path: 'Путь снимка',
};
export function IssueList({ path, refs, revision, canResolve, onChanged, onObservation }: {
  path: string; refs: References; revision: number; canResolve: boolean; onChanged: () => void;
  onObservation?: (id: number) => void;
}) {
  const { data, error, loading } = useResource<Page>(path, revision);
  const [confirm, setConfirm] = useState<number | null>(null);
  return <section className="ops-panel"><h3>Проблемы и основания</h3>
    {loading && <p role="status">Загрузка проблем…</p>}{error && <p role="alert">{error}</p>}
    {data?.items.length === 0 && <p>Проблем нет.</p>}
    {data?.items.map(issue => <article className="ops-issue" key={issue.id}>
      <p>Проблема №{issue.id} · {display(refs.issue_types.find(t => t.code === issue.type)?.name ?? issue.type)} · {display(issue.status)}</p>
      <p>{fieldName(refs, issue.field_id)} · наблюдение №{display(issue.observation_id)}</p>
      {onObservation && <button onClick={() => onObservation(Number(issue.observation_id))}>Открыть наблюдение {display(issue.observation_id)}</button>}
      {canResolve && issue.status === 'open' && <button onClick={() => setConfirm(issue.id)}>Подтвердить устранение №{issue.id}</button>}
      {confirm === issue.id && <EntryForm title={`Подтверждение устранения проблемы №${issue.id}`} path={`/issues/${issue.id}/resolve`}
        method="PATCH" fields={[]} onCancel={() => setConfirm(null)} onSaved={() => { setConfirm(null); onChanged(); }} />}
    </article>)}
  </section>;
}
export default function RecordDetail({ kind, id, refs, revision, onChanged, onBack, onImage, onObservation }: {
  kind: 'tasks' | 'flights' | 'observations'; id: number; refs: References; revision: number;
  onChanged: () => void; onBack: () => void; onImage?: (id: number) => void; onObservation: (id: number) => void;
}) {
  const api = useApi();
  const { data, error, loading } = useResource<Row>(`/${kind}/${id}`, revision);
  const [nextStatus, setNextStatus] = useState('');
  const canAgronomist = api.roles?.some(role => ['admin', 'agronomist'].includes(role)) ?? false;
  const canOperator = api.roles?.some(role => ['admin', 'operator'].includes(role)) ?? false;
  return <section className="ops-panel">
    <div className="ops-toolbar"><button onClick={onBack}>К списку</button><button onClick={onChanged}>Обновить карточку</button></div>
    {loading && <p role="status">Загрузка карточки…</p>}{error && <p role="alert">{error}</p>}
    {data && <>
      <h2>Карточка {display(data.code ?? `№${id}`)}</h2>
      <dl className="ops-details">{Object.entries(detailLabels).filter(([key]) => key in data).map(([key, label]) =>
        <div key={key}><dt>{label}</dt><dd>{key === 'field_id' ? fieldName(refs, data[key]) : display(data[key])}</dd></div>)}</dl>
      {kind === 'tasks' && <>
        <h3>Изменение статуса</h3><p>Закрытие поручения не означает устранение проблемы. Устранение подтверждается отдельно.</p>
        {canAgronomist && ['assigned', 'in_progress'].includes(String(data.status)) ? <div className="ops-toolbar">
          {data.status === 'assigned' && <button onClick={() => setNextStatus('in_progress')}>В работу</button>}
          {data.status === 'in_progress' && <button onClick={() => setNextStatus('closed')}>Закрыть поручение</button>}
          <button onClick={() => setNextStatus('cancelled')}>Отменить поручение</button>
        </div> : <p>{canAgronomist ? 'Поручение завершено; дальнейшие переходы недоступны.' : 'Изменять статус может агроном.'}</p>}
        {nextStatus && canAgronomist && ((data.status === "assigned" && ["in_progress", "cancelled"].includes(nextStatus)) || (data.status === "in_progress" && ["closed", "cancelled"].includes(nextStatus))) && <EntryForm key={nextStatus} title={`Подтвердить статус: ${display(nextStatus)}`} path={`/tasks/${id}/status`} method="PATCH"
          fields={[{ name: 'result', label: 'Результат выполнения', type: 'textarea', required: nextStatus === 'closed' },
            { name: 'reason', label: 'Комментарий к переходу', type: 'textarea' }]}
          transform={values => ({ ...values, status: nextStatus })} onCancel={() => setNextStatus('')}
          onSaved={() => { setNextStatus(''); onChanged(); }} />}
        <TaskHistory id={id} revision={revision} />
        <TaskIssues id={id} refs={refs} revision={revision} canResolve={canAgronomist} onChanged={onChanged} onObservation={onObservation} />
      </>}
      {kind === 'observations' && <IssueList path={`/issues?observation_id=${id}`} refs={refs} revision={revision} canResolve={canAgronomist} onChanged={onChanged} />}
      {kind === 'flights' && <>
        <h3>Снимки рейса</h3>
        <p>Регистрируются метаданные снимка. Загрузка файлов TIF на сервер не выполняется.</p>
        {(data.images as Row[]).length === 0 && <p>Снимков пока нет.</p>}
        {(data.images as Row[]).map(image => <article className="ops-issue" key={image.id}>
          <p>Снимок №{image.id} · {display(image.file_path)}</p><p>{display(image.captured_at)}</p>
          {canOperator && <button onClick={() => onImage?.(image.id)}>Добавить наблюдение к снимку {image.id}</button>}
        </article>)}
        {canOperator && data.status === 'completed' && <EntryForm title="Добавить снимок" path={`/flights/${id}/images`}
          fields={[{ name: 'file_path', label: 'Путь файла снимка', required: true },
            { name: 'captured_at', label: 'Время съёмки', type: 'datetime-local', required: true },
            { name: 'archive_folder', label: 'Папка архива' }]}
          onCancel={onBack} onSaved={onChanged} />}
      </>}
    </>}
  </section>;
}
function TaskHistory({ id, revision }: { id: number; revision: number }) {
  const { data, error, loading } = useResource<Record<string, unknown>[]>(`/tasks/${id}/history`, revision);
  return <section><h3>История поручения</h3>{loading && <p>Загрузка истории…</p>}{error && <p role="alert">{error}</p>}
    <ol>{data?.map((row, index) => <li key={index}>{display(row.changed_at)} · {display(row.old_status)} → {display(row.new_status)}
      {' · '}{display(row.actor)}{row.event_kind === 'import_snapshot' ? ' · Состояние при импорте; дата прежнего перехода неизвестна' : ''}
      {row.reason ? ` · ${display(row.reason)}` : ''}</li>)}</ol>
  </section>;
}
function TaskIssues({ id, refs, revision, canResolve, onChanged, onObservation }: {
  id: number; refs: References; revision: number; canResolve: boolean; onChanged: () => void; onObservation: (id: number) => void;
}) {
  return <IssueList path={`/tasks/${id}/issues`} refs={refs} revision={revision} canResolve={canResolve} onChanged={onChanged} onObservation={onObservation} />;
}
