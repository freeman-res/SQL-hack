import RecordList from '../../components/RecordList';
import type { References } from '../../api/types';
import { inspectionColumns } from './inspectionConfig';

export default function InspectionsPage({ refs, revision, canWrite, onCreate }: {
  refs: References; revision: number; canWrite: boolean; onCreate: () => void;
}) {
  return <>
    {canWrite && <button className="ops-primary" onClick={onCreate}>Создать обход</button>}
    <RecordList path="/inspections" title="Наземные обходы" refs={refs} revision={revision} columns={inspectionColumns} />
  </>;
}
