import RecordList from "../../components/RecordList";
import DateSliceInput from "../../components/DateSliceInput";
import type { References } from "../../api/types";

interface ComparisonPageProps {
  refs: References;
  revision: number;
  asOf: string;
  onApply: (date: string) => void;
}

export default function ComparisonPage({
  refs,
  revision,
  asOf,
  onApply,
}: ComparisonPageProps) {
  return (
    <>
      <DateSliceInput value={asOf} onApply={onApply} />

      <RecordList
        key={asOf}
        path={`/analytics/comparison?as_of=${asOf}`}
        title="Сопоставление обходов и рейсов"
        refs={refs}
        revision={revision}
        fieldFilter={false}
        columns={[
          ["inspection_id", "Обход №"],
          ["field_id", "Поле"],
          ["flight_id", "Рейс №"],
          ["match_type", "Связь"],
          ["days_apart", "Разница, дней"],
        ]}
      />
    </>
  );
}
