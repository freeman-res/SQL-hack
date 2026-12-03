import RecordList from '../../components/RecordList';
import type { References } from '../../api/types';

export default function DronesPage({ refs, revision }: { refs: References; revision: number }) {
  return <RecordList path="/drones" title="Парк и статистика дронов" refs={refs} revision={revision} fieldFilter={false}
    columns={[["code", "Код"], ["name", "Название"], ["flights_count", "Рейсы"], ["flight_minutes", "Налёт, минут"], ["cancelled_share", "Доля отмен", row => `${(Number(row.cancelled_share) * 100).toFixed(1)}%`]]} />;
}
