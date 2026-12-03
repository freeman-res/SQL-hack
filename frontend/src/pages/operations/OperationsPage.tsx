import { useState } from 'react';
import { useApi } from '../../api/useApi';
import type { Section } from '../../sections';
import FlightDetail from '../flights/FlightDetail';
import TaskDetail from '../tasks/TaskDetail';
import ObservationDetail from '../observations/ObservationDetail';
import CreateRecord from './CreateRecord';
import { display } from '../../utils/formatters';
import type { References, Row } from '../../api/types';
import { useResource } from '../../api/useResource';
import RisksPage from '../overview/RisksPage';
import '../../components/Operations.css';
import FlightsPage from '../flights/FlightsPage';
import TaskListPage from '../tasks/TaskListPage';
import ObservationsPage from '../observations/ObservationsPage';
import InspectionsPage from '../inspections/InspectionsPage';
import DronesPage from '../drones/DronesPage';
import ComparisonPage from '../analytics/ComparisonPage';
import ProblemsPage from '../observations/ProblemsPage';

type Kind = 'tasks' | 'flights' | 'observations' | 'inspections';
export default function OperationsPage({ section, subsection }: { section: Section; subsection: string }) {
  const api = useApi();
  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const references = useResource<References>('/reference-data', retry);
  const [selected, setSelected] = useState<{ kind: 'tasks' | 'flights' | 'observations'; id: number } | null>(null);
  const [create, setCreate] = useState<{ kind: Kind; image?: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [asOf, setAsOf] = useState('2026-08-31');
  const canWrite = (role: string) => Boolean(api.write && api.roles?.some(value => value === role || value === 'admin'));
  const changed = () => setRevision(n => n + 1);
  function select(kind: 'tasks' | 'flights' | 'observations', row: Row) { setCreate(null); setSelected({ kind, id: row.id }); setNotice(''); }
  function saved(row: Row) {
    const kind = create?.kind;
    setCreate(null); changed(); setNotice(`Запись сохранена: ${display(row.code ?? row.id)}`);
    if (kind && kind !== 'inspections') setSelected({ kind, id: row.id });
  }
  if (!api.roles) return <section className="ops-panel"><h2>Раздел работает через API</h2><p>Для журналов и форм войдите с учётной записью оператора или агронома. JSON-просмотр содержит только примеры страниц.</p></section>;
  if (references.loading) return <p role="status">Загрузка справочников…</p>;
  if (references.error || !references.data) return <div role="alert">{references.error ?? 'Справочники недоступны'} <button onClick={() => setRetry(n => n + 1)}>Повторить</button></div>;
  const refs = references.data;
  function content() {
    if (create) return <CreateRecord kind={create.kind} refs={refs} initialImage={create.image} onSaved={saved} onCancel={() => setCreate(null)} />;
    if (selected?.kind === 'flights') return <FlightDetail key={`${selected.kind}-${selected.id}`} id={selected.id} refs={refs} revision={revision}
      onChanged={changed} onBack={() => setSelected(null)} onImage={id => setCreate({ kind: 'observations', image: id })} />;
    if (selected?.kind === 'tasks') return <TaskDetail key={`${selected.kind}-${selected.id}`} id={selected.id} refs={refs} revision={revision}
      onChanged={changed} onBack={() => setSelected(null)} onObservation={id => setSelected({ kind: 'observations', id })} />;
    if (selected?.kind === 'observations') return <ObservationDetail key={`${selected.kind}-${selected.id}`} id={selected.id} refs={refs} revision={revision}
      onChanged={changed} onBack={() => setSelected(null)} />;
    if (section === 'Аналитика' && subsection === 'Риски') return <RisksPage />;
    if ((section === 'Аналитика' && subsection === 'Сопоставление') || (section === 'Наземные обходы' && subsection === 'Сверка')) return <ComparisonPage refs={refs} revision={revision} asOf={asOf} onApply={setAsOf} />;
    if (section === 'Дроны') return <DronesPage refs={refs} revision={revision} />;
    if (section === 'Наблюдения' && subsection === 'Проблемы') return <ProblemsPage refs={refs} revision={revision} onSelect={id => setSelected({ kind: 'observations', id })} />;
    if (section === 'Полёты') return <FlightsPage refs={refs} revision={revision} subsection={subsection} canWrite={canWrite('operator')}
      onCreate={() => { setNotice(''); setCreate({ kind: 'flights' }); }} onSelect={row => select('flights', row)} />;
    if (section === 'Мероприятия') return <TaskListPage refs={refs} revision={revision} subsection={subsection} canWrite={canWrite('agronomist')}
      onCreate={() => { setNotice(''); setCreate({ kind: 'tasks' }); }} onSelect={row => select('tasks', row)} />;
    if (section === 'Наблюдения') return <ObservationsPage refs={refs} revision={revision} canWrite={canWrite('operator')}
      onCreate={() => { setNotice(''); setCreate({ kind: 'observations' }); }} onSelect={row => select('observations', row)} />;
    return <InspectionsPage refs={refs} revision={revision} canWrite={canWrite('agronomist')}
      onCreate={() => { setNotice(''); setCreate({ kind: 'inspections' }); }} />;
  }
  return <div className="ops-page">{notice && <p role="status" className="ops-notice">{notice}</p>}{content()}</div>;
}
