import RecordDetail from '../../components/RecordDetail';
import { useApi } from '../../api/useApi';
import type { References } from '../../api/types';
import FlightImages from './FlightImages';

export default function FlightDetail({ id, refs, revision, onChanged, onBack, onImage }: {
  id: number; refs: References; revision: number; onChanged: () => void;
  onBack: () => void; onImage: (id: number) => void;
}) {
  const api = useApi();
  const canOperator = api.roles?.some(role => ['admin', 'operator'].includes(role)) ?? false;
  return <RecordDetail kind="flights" id={id} refs={refs} revision={revision} onChanged={onChanged} onBack={onBack}>
    {data => <FlightImages data={data} id={id} canOperator={canOperator} onImage={onImage} onBack={onBack} onChanged={onChanged} />}
  </RecordDetail>;
}
