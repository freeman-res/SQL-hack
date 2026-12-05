import type { References, Row } from "../../api/types";
import { display, fieldName } from "../../utils/formatters";

interface ObservationFlightSelectProps {
  initialImage?: number;
  flight: string;
  loading: boolean;
  items: Row[];
  refs: References;
  onChange: (value: string) => void;
}

export default function ObservationFlightSelect({
  initialImage,
  flight,
  loading,
  items,
  refs,
  onChange,
}: ObservationFlightSelectProps) {
  if (initialImage) {
    return <p>Наблюдение для снимка №{initialImage}</p>;
  }

  return (
    <label>
      Рейс для нового наблюдения
      <select
        aria-label="Рейс для нового наблюдения"
        value={flight}
        disabled={loading}
        required
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">
          {loading ? "Загружаем рейсы…" : "Выберите рейс…"}
        </option>

        {items.map((row) => (
          <option key={row.id} value={row.id}>
            {display(row.code)} · {fieldName(refs, row.field_id)}
          </option>
        ))}
      </select>
    </label>
  );
}
