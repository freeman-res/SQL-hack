import RecordList from '../../components/RecordList';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';
import { flightColumns } from './flightConfig';

export default function FlightsPage({ refs, revision, subsection, canWrite, onCreate, onSelect }: {
  refs: References; revision: number; subsection: string; canWrite: boolean;
  onCreate: () => void; onSelect: (row: Row) => void;
}) {
  return <>
    {subsection !== 'Журнал' && <p>Откройте запись в списке ниже — в карточке доступны детали рейса и снимки.</p>}
    {canWrite && <button className="ops-primary" onClick={onCreate}>Создать рейс</button>}
    <RecordList path="/flights" title="Журнал рейсов" refs={refs} revision={revision} columns={flightColumns}
      statuses={['completed', 'cancelled'].map(value => [value, display(value)])} onSelect={onSelect} />
  </>;
}
