import { useEffect, useState } from 'react';
import { useApi } from '../../api/useApi';
import EntryForm from '../../components/EntryForm';
import type { InputSpec } from '../../components/EntryForm';
import { allRows } from '../../api/pagination';
import { fieldName } from '../../utils/formatters';
import type { References, Row } from '../../api/types';
import { flightFields } from '../flights/flightConfig';
import { taskFields } from '../tasks/taskConfig';
import { observationFields } from '../observations/observationConfig';
import { inspectionFields } from '../inspections/inspectionConfig';
import FlightStatusSelect from '../flights/FlightStatusSelect';
import ObservationFlightSelect from '../observations/ObservationFlightSelect';

export default function CreateRecord({ kind, refs, initialImage, onSaved, onCancel }: {
  kind: 'flights' | 'tasks' | 'observations' | 'inspections'; refs: References; initialImage?: number;
  onSaved: (row: Row) => void; onCancel: () => void;
}) {
  const api = useApi();
  const [field, setField] = useState('');
  const [flight, setFlight] = useState('');
  const [flightStatus, setFlightStatus] = useState('completed');
  const [state, setState] = useState<{ items: Row[]; error: string; loading: boolean }>({ items: [], error: '', loading: true });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState({ items: [], error: '', loading: true });
      try {
        let path: string | null = null;
        if (kind === 'tasks' && field) path = `/issues?field_id=${field}&status=open`;
        if (kind === 'inspections' && field) path = `/flights?field_id=${field}&status=completed`;
        if (kind === 'observations' && !initialImage) path = flight ? `/images?flight_id=${flight}` : '/flights?status=completed';
        const items = path ? await allRows(api, path, controller.signal) : [];
        if (!controller.signal.aborted) setState({ items, error: '', loading: false });
      } catch (e: unknown) {
        if (!controller.signal.aborted) setState({ items: [], error: e instanceof Error ? e.message : 'Ошибка загрузки', loading: false });
      }
    }
    void load(); return () => controller.abort();
  }, [api, kind, field, flight, initialImage, retry]);
  const fieldInput: InputSpec = { name: 'field_id', label: 'Поле', type: 'select', numeric: true, required: true,
    options: refs.fields.map(row => ({ value: String(row.id), label: fieldName(refs, row.id) })) };
  const titles = { flights: 'Создать рейс', tasks: 'Создать поручение', observations: 'Создать наблюдение', inspections: 'Создать обход' };
  let fields: InputSpec[] = [];
  if (kind === 'flights') fields = flightFields(fieldInput, refs, flightStatus);
  if (kind === 'tasks') fields = taskFields(state.items, refs);
  if (kind === 'observations') fields = observationFields(initialImage, state.items, refs);
  if (kind === 'inspections') fields = inspectionFields(state.items, refs);
  return <section className="ops-panel" aria-label="Новая запись">
    {(kind === 'tasks' || kind === 'inspections') && <label>Поле для новой записи<select aria-label="Поле для новой записи" value={field} onChange={e => setField(e.target.value)}>
      <option value="">Выберите поле…</option>{refs.fields.map(row => <option key={row.id} value={row.id}>{fieldName(refs, row.id)}</option>)}
    </select></label>}
    {kind === 'flights' && <FlightStatusSelect value={flightStatus} onChange={setFlightStatus} />}
    {kind === 'observations' && <ObservationFlightSelect initialImage={initialImage} flight={flight} loading={state.loading} items={state.items} refs={refs} onChange={setFlight} />}
    {state.loading && <p role="status">Загрузка вариантов…</p>}
    {state.error && <p role="alert">{state.error} <button onClick={() => setRetry(n => n + 1)}>Повторить</button></p>}
    {kind === 'tasks' && field && !state.loading && !state.error && state.items.length === 0 && <p>У поля нет открытых проблем. Создайте наблюдение с проблемой или выберите другое поле.</p>}
    {kind === 'observations' && flight && !state.loading && !state.error && state.items.length === 0 && <p>У рейса нет снимков. Добавьте снимок в карточке рейса.</p>}
    {!state.loading && !state.error && ((kind === 'flights') || (kind === 'tasks' && field && state.items.length > 0) ||
      (kind === 'inspections' && field) || (kind === 'observations' && (initialImage || (flight && state.items.length > 0)))) &&
      <EntryForm key={`${kind}-${field}-${flight}-${initialImage}`} title={titles[kind]} path={`/${kind}`} fields={fields}
        transform={values => ({ ...values,
          ...(kind === 'flights' ? { status: flightStatus, ...(flightStatus === 'cancelled' ? { ended_at: null } : {}) } : {}),
          ...(kind === 'tasks' || kind === 'inspections' ? { field_id: Number(field) } : {}),
          ...(kind === 'observations' && initialImage ? { image_id: initialImage } : {}) })}
        onSaved={onSaved} onCancel={onCancel} />}
    <button onClick={onCancel}>Вернуться без сохранения</button>
  </section>;
}
