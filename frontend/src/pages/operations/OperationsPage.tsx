import { useState } from 'react';
import { useApi } from '../../api/useApi';
import type { Section } from '../../sections';
import RecordList from './RecordList';
import type { Column } from './RecordList';
import RecordDetail from './RecordDetail';
import CreateRecord from './CreateRecord';
import { display } from './model';
import type { References, Row } from './model';
import { useResource } from './useResource';
import RisksPage from '../overview/RisksPage';
import DateSliceInput from '../overview/DateSliceInput';
import ComparisonEvidence from './ComparisonEvidence';
import './OperationsPage.css';

type Kind = 'tasks' | 'flights' | 'observations' | 'inspections';
const taskColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['action', 'Действие'], ['status', 'Статус'], ['priority', 'Приоритет'], ['due_date', 'Срок']];
const flightColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['drone_code', 'Дрон'], ['pilot_name', 'Пилот'], ['started_at', 'Начало (UTC)'], ['status', 'Статус']];
const observationColumns: Column[] = [['id', '№'], ['field_id', 'Поле'], ['fragment_code', 'Фрагмент'], ['flight_id', 'Рейс №'], ['ndvi', 'NDVI'], ['quality', 'Качество'], ['issue_ids', 'Проблемы №']];
const inspectionColumns: Column[] = [['code', 'Код'], ['field_id', 'Поле'], ['inspected_on', 'Дата'], ['agronomist_name', 'Агроном'], ['flight_id', 'Рейс №'], ['moisture_pct', 'Влажность, %'], ['assessment', 'Оценка'], ['recommendation', 'Рекомендация']];
const statuses = (values: string[]): [string, string][] => values.map(value => [value, display(value)]);
export default function OperationsPage({ section, subsection, initialRecord = null }: {
  section: Section; subsection: string;
  initialRecord?: { kind: 'tasks' | 'flights' | 'observations'; id: number } | null;
}) {
  const api = useApi();
  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const references = useResource<References>('/reference-data', retry);
  const [selected, setSelected] = useState<{ kind: 'tasks' | 'flights' | 'observations'; id: number } | null>(initialRecord);
  const [create, setCreate] = useState<{ kind: Kind; image?: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [asOf, setAsOf] = useState('2026-08-31');
  const canWrite = (role: string) => Boolean(api.write && api.roles?.some(value => value === role || value === 'admin'));
  const changed = () => setRevision(n => n + 1);
  function openRecord(kind: 'tasks' | 'flights' | 'observations', id: number) {
    setCreate(null); setSelected({ kind, id }); setNotice('');
    window.history.pushState(null, '', `/${kind}/${id}`);
  }
  function select(kind: 'tasks' | 'flights' | 'observations', row: Row) { openRecord(kind, row.id); }
  function saved(row: Row) {
    const kind = create?.kind;
    setCreate(null); changed(); setNotice(`Запись сохранена: ${display(row.code ?? row.id)}`);
    if (kind && kind !== 'inspections') openRecord(kind, row.id);
  }
  if (!api.roles) return <section className="ops-panel"><h2>Раздел работает через API</h2><p>Для журналов и форм войдите с учётной записью оператора или агронома. JSON-просмотр содержит только примеры страниц.</p></section>;
  if (references.loading) return <p role="status">Загрузка справочников…</p>;
  if (references.error || !references.data) return <div role="alert">{references.error ?? 'Справочники недоступны'} <button onClick={() => setRetry(n => n + 1)}>Повторить</button></div>;
  const refs = references.data;
  function content() {
    if (create) return <CreateRecord kind={create.kind} refs={refs} initialImage={create.image} onSaved={saved} onCancel={() => setCreate(null)} />;
    if (selected) return <RecordDetail key={`${selected.kind}-${selected.id}`} kind={selected.kind} id={selected.id} refs={refs} revision={revision}
      onChanged={changed} onBack={() => { window.history.pushState(null, '', `/${selected.kind}`); setSelected(null); }}
      onImage={id => setCreate({ kind: 'observations', image: id })}
      onObservation={id => openRecord('observations', id)} />;
    if (section === 'Аналитика' && subsection === 'Риски') return <RisksPage />;
    if ((section === 'Аналитика' && subsection === 'Сопоставление') || (section === 'Наземные обходы' && subsection === 'Сверка')) return <>
      <p>Явная связь — указанный в обходе рейс. Кандидат — ближайший завершённый рейс в пределах трёх дней; это не подтверждённая связь.</p>
      <DateSliceInput value={asOf} onApply={setAsOf} />
      <ComparisonEvidence asOf={asOf} />
    </>;
    if (section === 'Дроны') return <RecordList path="/drones" title="Парк и статистика дронов" refs={refs} revision={revision} fieldFilter={false}
      columns={[["code", "Код"], ["name", "Название"], ["flights_count", "Рейсы"], ["flight_minutes", "Налёт, минут"], ["cancelled_share", "Доля отмен", row => `${(Number(row.cancelled_share) * 100).toFixed(1)}%`]]} />;
    if (section === 'Наблюдения' && subsection === 'Проблемы') return <RecordList path="/issues" title="Проблемы наблюдений" refs={refs} revision={revision}
      statuses={statuses(['open', 'resolved'])} onSelect={row => openRecord('observations', Number(row.observation_id))}
      columns={[["id", "№"], ["field_id", "Поле"], ["type", "Тип", row => display(refs.issue_types.find(t => t.code === row.type)?.name ?? row.type)], ["status", "Статус"], ["observation_id", "Наблюдение №"], ["resolved_at", "Устранена (UTC)"]]} />;
    const kind: Kind = section === 'Мероприятия' ? 'tasks' : section === 'Полёты' ? 'flights' : section === 'Наблюдения' ? 'observations' : 'inspections';
    const title = { tasks: 'Поручения', flights: 'Журнал рейсов', observations: 'Наблюдения', inspections: 'Наземные обходы' }[kind];
    const columns = { tasks: taskColumns, flights: flightColumns, observations: observationColumns, inspections: inspectionColumns }[kind];
    const values = { tasks: ['assigned', 'in_progress', 'closed', 'cancelled'], flights: ['completed', 'cancelled'], observations: ['usable', 'cloudy', 'retake'], inspections: [] }[kind];
    return <>
      {((section === 'Полёты' && subsection !== 'Журнал') || (section === 'Мероприятия' && subsection === 'История')) && <p>Откройте запись в списке ниже — в карточке доступны {section === 'Полёты' ? 'детали рейса и снимки' : 'история и основания поручения'}.</p>}
      {canWrite(kind === 'flights' || kind === 'observations' ? 'operator' : 'agronomist') && <button className="ops-primary" onClick={() => { setNotice(''); setCreate({ kind }); }}>
        {{ tasks: 'Создать поручение', flights: 'Создать рейс', observations: 'Создать наблюдение', inspections: 'Создать обход' }[kind]}
      </button>}
      <RecordList key={kind} path={`/${kind}`} title={title} refs={refs} revision={revision} columns={columns}
        statuses={values.length ? statuses(values) : undefined} onSelect={kind === 'inspections' ? undefined : row => select(kind, row)} />
    </>;
  }
  return <div className="ops-page">{notice && <p role="status" className="ops-notice">{notice}</p>}{content()}</div>;
}
