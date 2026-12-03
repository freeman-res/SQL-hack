import EntryForm from '../../components/EntryForm';
import { IssueList } from '../../components/IssueList';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';
import TaskHistory from './TaskHistory';

export default function TaskDetailActions({ data, id, refs, revision, canAgronomist, nextStatus, setNextStatus, onChanged, onObservation }: {
  data: Row; id: number; refs: References; revision: number; canAgronomist: boolean;
  nextStatus: string; setNextStatus: (value: string) => void;
  onChanged: () => void; onObservation: (id: number) => void;
}) {
  return <>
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
    <IssueList path={`/tasks/${id}/issues`} refs={refs} revision={revision} canResolve={canAgronomist} onChanged={onChanged} onObservation={onObservation} />
  </>;
}
