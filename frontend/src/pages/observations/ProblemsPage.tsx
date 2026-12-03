import RecordList from '../../components/RecordList';
import type { References } from '../../api/types';
import { display } from '../../utils/formatters';

export default function ProblemsPage({ refs, revision, onSelect }: {
  refs: References; revision: number; onSelect: (id: number) => void;
}) {
  return <RecordList path="/issues" title="Проблемы наблюдений" refs={refs} revision={revision}
    statuses={['open', 'resolved'].map(value => [value, display(value)])}
    onSelect={row => onSelect(Number(row.observation_id))}
    columns={[["id", "№"], ["field_id", "Поле"], ["type", "Тип", row => display(refs.issue_types.find(t => t.code === row.type)?.name ?? row.type)], ["status", "Статус"], ["observation_id", "Наблюдение №"], ["resolved_at", "Устранена (UTC)"]]} />;
}
