import RecordList from '../../components/RecordList';
import DateSliceInput from '../../components/DateSliceInput';
import type { References } from '../../api/types';

export default function ComparisonPage({ refs, revision, asOf, onApply }: {
  refs: References; revision: number; asOf: string; onApply: (date: string) => void;
}) {
  return <>
    <p>Явная связь — указанный в обходе рейс. Кандидат — ближайший завершённый рейс в пределах трёх дней; это не подтверждённая связь.</p>
    <DateSliceInput value={asOf} onApply={onApply} />
    <RecordList key={asOf} path={`/analytics/comparison?as_of=${asOf}`} title="Сопоставление обходов и рейсов" refs={refs} revision={revision} fieldFilter={false}
      columns={[["inspection_id", "Обход №"], ["field_id", "Поле"], ["flight_id", "Рейс №"], ["match_type", "Связь"], ["days_apart", "Разница, дней"]]} />
  </>;
}
