import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import type { References } from "../../api/types";
import { display } from "../../utils/formatters";

interface ProblemsPageProps {
  refs: References;
  revision: number;
  onSelect: (id: number) => void;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;
}

export default function ProblemsPage({
  refs,
  revision,
  onSelect,
  listState,
  onListStateChange,
}: ProblemsPageProps) {
  return (
    <RecordList
      path="/issues"
      title="Проблемы наблюдений"
      refs={refs}
      revision={revision}
      statuses={[
        ["open", display("open")],
        ["resolved", display("resolved")],
      ]}
      selectColumn="field_id"
      listState={listState}
      onListStateChange={onListStateChange}
      onSelect={(row) => onSelect(Number(row.observation_id))}
      columns={[
        ["id", "№"],
        ["field_id", "Поле"],
        [
          "type",
          "Тип",
          (row) =>
            display(
              refs.issue_types.find((type) => type.code === row.type)?.name ??
                row.type,
            ),
        ],
        ["status", "Статус"],
        ["observation_id", "Наблюдение №"],
        ["resolved_at", "Устранена (UTC)"],
      ]}
    />
  );
}
