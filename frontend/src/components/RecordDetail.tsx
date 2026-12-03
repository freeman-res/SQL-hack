import type { ReactNode } from 'react';
import type { References, Row } from '../api/types';
import { useResource } from '../api/useResource';
import { display, fieldName } from '../utils/formatters';

const detailLabels: Record<string, string> = {
  code: 'Код', field_id: 'Поле', action: 'Действие', status: 'Статус', priority: 'Приоритет',
  due_date: 'Срок', created_by: 'Автор', created_at: 'Создано', closed_on: 'Закрыто', result: 'Результат',
  drone_code: 'Дрон', pilot_name: 'Пилот', started_at: 'Начало (UTC)', ended_at: 'Конец (UTC)', route_code: 'Маршрут',
  flight_code: 'Рейс', fragment_code: 'Фрагмент', ndvi: 'NDVI', area_ha: 'Площадь, га', quality: 'Качество',
  control_priority: 'Контроль', file_path: 'Путь снимка',
};

export default function RecordDetail({ kind, id, refs, revision, onChanged, onBack, children }: {
  kind: 'tasks' | 'flights' | 'observations'; id: number; refs: References; revision: number;
  onChanged: () => void; onBack: () => void; children: (data: Row) => ReactNode;
}) {
  const { data, error, loading } = useResource<Row>(`/${kind}/${id}`, revision);
  return <section className="ops-panel">
    <div className="ops-toolbar"><button onClick={onBack}>К списку</button><button onClick={onChanged}>Обновить карточку</button></div>
    {loading && <p role="status">Загрузка карточки…</p>}{error && <p role="alert">{error}</p>}
    {data && <>
      <h2>Карточка {display(data.code ?? `№${id}`)}</h2>
      <dl className="ops-details">{Object.entries(detailLabels).filter(([key]) => key in data).map(([key, label]) =>
        <div key={key}><dt>{label}</dt><dd>{key === 'field_id' ? fieldName(refs, data[key]) : display(data[key])}</dd></div>)}</dl>
      {children(data)}
    </>}
  </section>;
}
