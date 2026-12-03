import RecordDetail from '../../components/RecordDetail';
import { IssueList } from '../../components/IssueList';
import { useApi } from '../../api/useApi';
import type { References } from '../../api/types';

export default function ObservationDetail({ id, refs, revision, onChanged, onBack }: {
  id: number; refs: References; revision: number; onChanged: () => void; onBack: () => void;
}) {
  const api = useApi();
  const canAgronomist = api.roles?.some(role => ['admin', 'agronomist'].includes(role)) ?? false;
  return <RecordDetail kind="observations" id={id} refs={refs} revision={revision} onChanged={onChanged} onBack={onBack}>
    {() => <IssueList path={`/issues?observation_id=${id}`} refs={refs} revision={revision} canResolve={canAgronomist} onChanged={onChanged} />}
  </RecordDetail>;
}
