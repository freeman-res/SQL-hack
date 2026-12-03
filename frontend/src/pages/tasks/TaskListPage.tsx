import RecordList from '../../components/RecordList';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';
import { taskColumns } from './taskConfig';

export default function TaskListPage({ refs, revision, subsection, canWrite, onCreate, onSelect }: {
  refs: References; revision: number; subsection: string; canWrite: boolean;
  onCreate: () => void; onSelect: (row: Row) => void;
}) {
  return <>
    {subsection === 'История' && <p>Откройте запись в списке ниже — в карточке доступны история и основания поручения.</p>}
    {canWrite && <button className="ops-primary" onClick={onCreate}>Создать поручение</button>}
    <RecordList path="/tasks" title="Поручения" refs={refs} revision={revision} columns={taskColumns}
      statuses={['assigned', 'in_progress', 'closed', 'cancelled'].map(value => [value, display(value)])} onSelect={onSelect} />
  </>;
}
