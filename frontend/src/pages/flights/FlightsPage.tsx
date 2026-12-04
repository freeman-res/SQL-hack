import RecordList from "../../components/RecordList";
import type { Column, RecordListState } from "../../components/RecordList";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { flightColumns } from "./flightConfig";

interface FlightsPageProps {
  refs: References;
  revision: number;
  subsection: string;
  canWrite: boolean;
  onCreate: () => void;
  onSelect: (row: Row) => void;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;
}

function formatStartedAt(value: unknown): string {
  if (typeof value !== "string" || !value) {
    return display(value);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return display(value);
  }

  return (
    new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

const journalColumns: Column[] = flightColumns.map((column): Column => {
  if (column[0] !== "started_at") {
    return column;
  }

  return [column[0], column[1], (row) => formatStartedAt(row.started_at)];
});

export default function FlightsPage({
  refs,
  revision,
  canWrite,
  onCreate,
  onSelect,
  listState,
  onListStateChange,
}: FlightsPageProps) {
  return (
    <div className="flights-page">
      {canWrite && (
        <div className="flights-page__actions">
          <button className="ops-primary" type="button" onClick={onCreate}>
            Создать рейс
          </button>
        </div>
      )}

      <RecordList
        path="/flights"
        title="Журнал рейсов"
        refs={refs}
        revision={revision}
        columns={journalColumns}
        statuses={[
          ["completed", display("completed")],
          ["cancelled", display("cancelled")],
        ]}
        onSelect={onSelect}
        variant="fields"
        showTitle={false}
        caption="Выберите рейс, чтобы открыть его детали"
        totalLabel="Всего рейсов"
        selectColumn="code"
        listState={listState}
        onListStateChange={onListStateChange}
      />
    </div>
  );
}
