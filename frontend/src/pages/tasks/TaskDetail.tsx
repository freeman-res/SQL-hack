import { useState } from 'react';
import RecordDetail from '../../components/RecordDetail';
import { useApi } from '../../api/useApi';
import type { References } from '../../api/types';
import TaskDetailActions from './TaskDetailActions';

export default function TaskDetail({ id, refs, revision, onChanged, onBack, onObservation }: {
  id: number; refs: References; revision: number; onChanged: () => void;
  onBack: () => void; onObservation: (id: number) => void;
}) {
  const api = useApi();
  const [nextStatus, setNextStatus] = useState('');
  const canAgronomist = api.roles?.some(role => ['admin', 'agronomist'].includes(role)) ?? false;
  return <RecordDetail kind="tasks" id={id} refs={refs} revision={revision} onChanged={onChanged} onBack={onBack}>
    {data => <TaskDetailActions data={data} id={id} refs={refs} revision={revision} canAgronomist={canAgronomist} nextStatus={nextStatus} setNextStatus={setNextStatus} onChanged={onChanged} onObservation={onObservation} />}
  </RecordDetail>;
}
