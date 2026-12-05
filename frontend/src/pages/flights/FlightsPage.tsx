import { useState } from "react";
import RecordList from "../../components/RecordList";
import type { Column, RecordListState } from "../../components/RecordList";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { flightColumns } from "./flightConfig";
import "../../components/ListFilters.css";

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

const defaultSort = {
  sort_by: "id",
  sort_order: "asc",
};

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
  if (column[0] !== "started_at") return column;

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
  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
    query: { ...defaultSort },
  });

  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const controlled = listState !== undefined && onListStateChange !== undefined;
  const currentState = controlled ? listState : localState;

  const query: Record<string, string> = {
    ...defaultSort,
    ...currentState.query,
  };

  const effectiveState: RecordListState = {
    ...currentState,
    query,
  };

  function updateState(nextState: RecordListState) {
    if (controlled) {
      onListStateChange(nextState);
    } else {
      setLocalState(nextState);
    }
  }

  function changeQuery(patch: Record<string, string>) {
    updateState({
      ...currentState,
      offset: 0,
      query: {
        ...query,
        ...patch,
      },
    });
  }

  function resetFilters() {
    updateState({
      offset: 0,
      field: "",
      status: "",
      query: { ...defaultSort },
    });

    setSearchResetNumber((current) => current + 1);
  }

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
        listState={effectiveState}
        onListStateChange={updateState}
        fieldSearchResetKey={searchResetNumber}
        onResetFilters={resetFilters}
        additionalFiltersPosition="before"
        additionalFilters={
          <div className="list-filters">
            <label className="list-filters__medium">
              Сортировка
              <select
                value={query.sort_by}
                onChange={(event) =>
                  changeQuery({ sort_by: event.target.value })
                }
              >
                <option value="id">По номеру</option>
                <option value="started_at">По дате начала полёта</option>
                <option value="code">По коду рейса</option>
              </select>
            </label>

            <label className="list-filters__medium">
              Порядок
              <select
                value={query.sort_order}
                onChange={(event) =>
                  changeQuery({ sort_order: event.target.value })
                }
              >
                <option value="asc">По возрастанию</option>
                <option value="desc">По убыванию</option>
              </select>
            </label>
          </div>
        }
      />
    </div>
  );
}
