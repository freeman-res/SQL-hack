import type { Column } from '../../components/RecordList';
import type { InputSpec } from '../../components/EntryForm';
import type { References, Row } from '../../api/types';

export const inspectionColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['inspected_on', 'Дата'], ['agronomist_name', 'Агроном'], ['flight_id', 'Рейс №'], ['moisture_pct', 'Влажность, %'], ['assessment', 'Оценка'], ['recommendation', 'Рекомендация']];

export function inspectionFields(items: Row[], refs: References): InputSpec[] {
  const options = (rows: Row[], value: string, label: string) => rows.map(row => ({ value: String(row[value]), label: String(row[label]) }));
  return [
    { name: 'flight_id', label: 'Связанный рейс (необязательно)', type: 'select', numeric: true, options: options(items, 'id', 'code') },
    { name: 'inspected_on', label: 'Дата обхода', type: 'date', required: true },
    { name: 'agronomist_name', label: 'Агроном', type: 'select', required: true, options: options(refs.agronomists, 'full_name', 'full_name') },
    { name: 'moisture_pct', label: 'Влажность, %', type: 'number', min: 0, max: 100 },
    { name: 'assessment', label: 'Оценка состояния', type: 'textarea', required: true },
    { name: 'recommendation', label: 'Рекомендация', type: 'textarea' },
  ];
}
