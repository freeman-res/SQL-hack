import RecordList from '../../components/RecordList';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';
import { observationColumns } from './observationConfig';

export default function ObservationsPage({ refs, revision, canWrite, onCreate, onSelect }: {
  refs: References; revision: number; canWrite: boolean;
  onCreate: () => void; onSelect: (row: Row) => void;
}) {
  return <>
    {canWrite && <button className="ops-primary" onClick={onCreate}>Создать наблюдение</button>}
    <RecordList path="/observations" title="Наблюдения" refs={refs} revision={revision} columns={observationColumns}
      statuses={['usable', 'cloudy', 'retake'].map(value => [value, display(value)])} onSelect={onSelect} />
  </>;
}
