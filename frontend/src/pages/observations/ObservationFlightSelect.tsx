import type { References, Row } from '../../api/types';
import { display, fieldName } from '../../utils/formatters';

export default function ObservationFlightSelect({ initialImage, flight, loading, items, refs, onChange }: {
  initialImage?: number; flight: string; loading: boolean; items: Row[];
  refs: References; onChange: (value: string) => void;
}) {
  return <>
    {!initialImage && !flight && !loading && <label>Рейс для нового наблюдения<select aria-label="Рейс для нового наблюдения" value={flight} onChange={e => onChange(e.target.value)}>
      <option value="">Выберите рейс…</option>{items.map(row => <option key={row.id} value={row.id}>{display(row.code)} · {fieldName(refs, row.field_id)}</option>)}
    </select></label>}
    {flight && <button onClick={() => onChange('')}>Выбрать другой рейс</button>}
    {initialImage && <p>Наблюдение для снимка №{initialImage}</p>}
  </>;
}
