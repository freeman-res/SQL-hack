import type { References } from '../api/types';

export const labels: Record<string, string> = {
  assigned: 'Назначено', in_progress: 'В работе', closed: 'Закрыто', cancelled: 'Отменено',
  completed: 'Завершён', open: 'Открыта', resolved: 'Устранена',
  normal: 'Обычный', high: 'Высокий', usable: 'Пригодно', cloudy: 'Облачность', retake: 'Переснять',
  none: 'Нет', check: 'Проверить', urgent: 'Срочно', resurvey: 'Повторное обследование',
  explicit: 'Явная связь', candidate: 'Ближайший рейс (кандидат)', unmatched: 'Не найден',
  import_snapshot: 'Состояние при импорте', transition: 'Изменение статуса',
};
export function display(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.map(display).join(', ') || '—';
  const text = String(value);
  return labels[text] ?? text;
}
export function fieldName(refs: References, id: unknown) {
  const field = refs.fields.find(row => row.id === id);
  return field ? `${field.name} · ${field.code}` : `Поле ${id}`;
}
