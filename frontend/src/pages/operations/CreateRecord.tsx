import { useEffect, useState } from 'react';
import { useApi } from '../../api/useApi';
import EntryForm from './EntryForm';
import type { InputSpec } from './EntryForm';
import { allRows, display, fieldName } from './model';
import type { References, Row } from './model';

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
  const options = (rows: Row[], value: string, label: string) => rows.map(row => ({ value: String(row[value]), label: String(row[label]) }));
  const fieldInput: InputSpec = { name: 'field_id', label: 'Поле', type: 'select', numeric: true, required: true,
    options: refs.fields.map(row => ({ value: String(row.id), label: fieldName(refs, row.id) })) };
  const titles = { flights: 'Создать рейс', tasks: 'Создать поручение', observations: 'Создать наблюдение', inspections: 'Создать обход' };
  let fields: InputSpec[] = [];
  if (kind === 'flights') fields = [fieldInput,
    { name: 'drone_code', label: 'Дрон', type: 'select', options: refs.drones.map(r => ({ value: String(r.code), label: `${r.name} · ${r.code}` })), required: true },
    { name: 'pilot_name', label: 'Пилот', type: 'select', options: options(refs.pilots, 'full_name', 'full_name'), required: true },
    { name: 'started_at', label: 'Начало рейса', type: 'datetime-local', required: true },
    ...(flightStatus === 'completed' ? [{ name: 'ended_at', label: 'Конец рейса', type: 'datetime-local' as const, required: true }] : []),
    { name: 'route_code', label: 'Маршрут' }];
  if (kind === 'tasks') fields = [
    { name: 'issue_ids', label: 'Основания поручения', type: 'multi', numeric: true, required: true,
      options: state.items.map(r => ({ value: String(r.id), label: `№${r.id} · ${display(refs.issue_types.find(t => t.code === r.type)?.name ?? r.type)} · наблюдение ${r.observation_id}` })) },
    { name: 'action', label: 'Действие', type: 'textarea', required: true },
    { name: 'priority', label: 'Приоритет', type: 'select', required: true, initial: 'normal', options: [{ value: 'normal', label: 'Обычный' }, { value: 'high', label: 'Высокий' }] },
    { name: 'due_date', label: 'Срок выполнения', type: 'date', min: new Date().toISOString().slice(0, 10), required: true }];
  if (kind === 'observations') fields = [
    ...(!initialImage ? [{ name: 'image_id', label: 'Снимок', type: 'select' as const, numeric: true, required: true,
      options: state.items.map(row => ({ value: String(row.id), label: `№${row.id} · ${row.file_path}` })) }] : []),
    { name: 'fragment_code', label: 'Код фрагмента', required: true },
    { name: 'ndvi', label: 'NDVI (от −1 до 1)', type: 'number', min: -1, max: 1 },
    { name: 'area_ha', label: 'Площадь фрагмента, га', type: 'number', min: 0.000001 },
    { name: 'quality', label: 'Качество', type: 'select', required: true, initial: 'usable', options: ['usable', 'cloudy', 'retake'].map(v => ({ value: v, label: display(v) })) },
    { name: 'control_priority', label: 'Приоритет контроля', type: 'select', required: true, initial: 'none', options: ['none', 'check', 'urgent', 'resurvey'].map(v => ({ value: v, label: display(v) })) },
    { name: 'issue_types', label: 'Типы проблем (если есть)', type: 'multi', options: options(refs.issue_types, 'code', 'name') }];
  if (kind === 'inspections') fields = [
    { name: 'flight_id', label: 'Связанный рейс (необязательно)', type: 'select', numeric: true, options: options(state.items, 'id', 'code') },
    { name: 'inspected_on', label: 'Дата обхода', type: 'date', required: true },
    { name: 'agronomist_name', label: 'Агроном', type: 'select', required: true, options: options(refs.agronomists, 'full_name', 'full_name') },
    { name: 'moisture_pct', label: 'Влажность, %', type: 'number', min: 0, max: 100 },
    { name: 'assessment', label: 'Оценка состояния', type: 'textarea', required: true },
    { name: 'recommendation', label: 'Рекомендация', type: 'textarea' }];
  return <section className="ops-panel" aria-label="Новая запись">
    {(kind === 'tasks' || kind === 'inspections') && <label>Поле для новой записи<select aria-label="Поле для новой записи" value={field} onChange={e => setField(e.target.value)}>
      <option value="">Выберите поле…</option>{refs.fields.map(row => <option key={row.id} value={row.id}>{fieldName(refs, row.id)}</option>)}
    </select></label>}
    {kind === 'flights' && <label>Состояние рейса<select aria-label="Состояние рейса" value={flightStatus} onChange={e => setFlightStatus(e.target.value)}>
      <option value="completed">Завершён</option><option value="cancelled">Отменён</option></select></label>}
    {kind === 'observations' && !initialImage && !flight && !state.loading && <label>Рейс для нового наблюдения<select aria-label="Рейс для нового наблюдения" value={flight} onChange={e => setFlight(e.target.value)}>
      <option value="">Выберите рейс…</option>{state.items.map(row => <option key={row.id} value={row.id}>{display(row.code)} · {fieldName(refs, row.field_id)}</option>)}
    </select></label>}
    {kind === 'observations' && flight && <button onClick={() => setFlight('')}>Выбрать другой рейс</button>}
    {initialImage && <p>Наблюдение для снимка №{initialImage}</p>}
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
