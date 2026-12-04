import type { Column } from '../../components/RecordList';
import type { InputSpec } from '../../components/EntryForm';
import type { References, Row } from '../../api/types';

export const flightColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['drone_code', 'Дрон'], ['pilot_name', 'Пилот'], ['started_at', 'Начало (UTC)'], ['status', 'Статус']];

export function flightFields(fieldInput: InputSpec, refs: References, flightStatus: string): InputSpec[] {
  const options = (rows: Row[], value: string, label: string) => rows.map(row => ({ value: String(row[value]), label: String(row[label]) }));
  return [fieldInput,
    { name: 'drone_code', label: 'Дрон', type: 'select', options: refs.drones.map(r => ({ value: String(r.code), label: `${r.name} · ${r.code}` })), required: true },
    { name: 'pilot_name', label: 'Пилот', type: 'select', options: options(refs.pilots, 'full_name', 'full_name'), required: true },
    { name: 'started_at', label: 'Начало рейса', type: 'datetime-local', required: true },
    ...(flightStatus === 'completed' ? [{ name: 'ended_at', label: 'Конец рейса', type: 'datetime-local' as const, required: true }] : []),
    { name: 'route_code', label: 'Маршрут' }];
}
