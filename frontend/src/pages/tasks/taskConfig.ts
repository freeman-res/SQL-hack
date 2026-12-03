import type { Column } from '../../components/RecordList';
import type { InputSpec } from '../../components/EntryForm';
import type { References, Row } from '../../api/types';
import { display } from '../../utils/formatters';

export const taskColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['action', 'Действие'], ['status', 'Статус'], ['priority', 'Приоритет'], ['due_date', 'Срок']];

export function taskFields(items: Row[], refs: References): InputSpec[] {
  return [
    { name: 'issue_ids', label: 'Основания поручения', type: 'multi', numeric: true, required: true,
      options: items.map(r => ({ value: String(r.id), label: `№${r.id} · ${display(refs.issue_types.find(t => t.code === r.type)?.name ?? r.type)} · наблюдение ${r.observation_id}` })) },
    { name: 'action', label: 'Действие', type: 'textarea', required: true },
    { name: 'priority', label: 'Приоритет', type: 'select', required: true, initial: 'normal', options: [{ value: 'normal', label: 'Обычный' }, { value: 'high', label: 'Высокий' }] },
    { name: 'due_date', label: 'Срок выполнения', type: 'date', min: new Date().toISOString().slice(0, 10), required: true },
  ];
}
