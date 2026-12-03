import type { Column } from '../../components/RecordList';
import type { InputSpec } from '../../components/EntryForm';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';

export const observationColumns: Column[] = [['id', '№'], ['field_id', 'Поле'], ['fragment_code', 'Фрагмент'], ['flight_id', 'Рейс №'], ['ndvi', 'NDVI'], ['quality', 'Качество'], ['issue_ids', 'Проблемы №']];

export function observationFields(initialImage: number | undefined, items: Row[], refs: References): InputSpec[] {
  return [
    ...(!initialImage ? [{ name: 'image_id', label: 'Снимок', type: 'select' as const, numeric: true, required: true,
      options: items.map(row => ({ value: String(row.id), label: `№${row.id} · ${row.file_path}` })) }] : []),
    { name: 'fragment_code', label: 'Код фрагмента', required: true },
    { name: 'ndvi', label: 'NDVI (от −1 до 1)', type: 'number', min: -1, max: 1 },
    { name: 'area_ha', label: 'Площадь фрагмента, га', type: 'number', min: 0.000001 },
    { name: 'quality', label: 'Качество', type: 'select', required: true, initial: 'usable', options: ['usable', 'cloudy', 'retake'].map(v => ({ value: v, label: display(v) })) },
    { name: 'control_priority', label: 'Приоритет контроля', type: 'select', required: true, initial: 'none', options: ['none', 'check', 'urgent', 'resurvey'].map(v => ({ value: v, label: display(v) })) },
    { name: 'issue_types', label: 'Типы проблем (если есть)', type: 'multi', options: refs.issue_types.map(row => ({ value: String(row.code), label: String(row.name) })) },
  ];
}
