import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { observationColumns } from "./observationConfig";

interface ObservationsPageProps {
  refs: References;
  revision: number;
  canWrite: boolean;
  onCreate: () => void;
  onSelect: (row: Row) => void;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;
}

export default function ObservationsPage({
  refs,
  revision,
  canWrite,
  onCreate,
  onSelect,
  listState,
  onListStateChange,
}: ObservationsPageProps) {
  return (
    <>
      {canWrite && (
        <button className="ops-primary" type="button" onClick={onCreate}>
          Создать наблюдение
        </button>
      )}

      <RecordList
        path="/observations"
        title="Наблюдения"
        refs={refs}
        revision={revision}
        columns={observationColumns}
        statuses={[
          ["usable", display("usable")],
          ["cloudy", display("cloudy")],
          ["retake", display("retake")],
        ]}
        selectColumn="field_id"
        listState={listState}
        onListStateChange={onListStateChange}
        onSelect={onSelect}
      />
    </>
  );
}
