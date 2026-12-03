import { useId, useState } from "react";
import type { FormEvent } from "react";
import RecordList from "../../components/RecordList";
import type { Column, RecordListState } from "../../components/RecordList";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { taskColumns } from "./taskConfig";
import "./TaskListPage.css";

interface TaskListPageProps {
  refs: References;
  revision: number;
  subsection: string;
  canWrite: boolean;
  onCreate: () => void;
  onSelect: (row: Row) => void;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;
}

interface DateDraft {
  forRange: string;
  from: string;
  to: string;
}

const defaultSort = {
  sort_by: "id",
  sort_order: "asc",
};

function toDisplayDate(value: string): string {
  return value.split("-").reverse().join(".");
}

function toApiDate(value: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());

  if (!match) {
    return null;
  }

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  const date = new Date(`${isoDate}T00:00:00Z`);

  if (
    Number(year) < 1 ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== isoDate
  ) {
    return null;
  }

  return isoDate;
}

function formatDueDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return display(value);
  }

  return toDisplayDate(value);
}

const listColumns: Column[] = taskColumns.map((column): Column => {
  if (column[0] !== "due_date") {
    return column;
  }

  return [column[0], column[1], (row) => formatDueDate(row.due_date)];
});

export default function TaskListPage({
  refs,
  revision,
  canWrite,
  onCreate,
  onSelect,
  listState,
  onListStateChange,
}: TaskListPageProps) {
  const generatedId = useId();
  const fromId = `${generatedId}-due-from`;
  const toId = `${generatedId}-due-to`;
  const errorId = `${generatedId}-date-error`;

  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
    query: { ...defaultSort },
  });

  const [dateDraft, setDateDraft] = useState<DateDraft | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const controlled = listState !== undefined && onListStateChange !== undefined;

  const currentState = controlled ? listState : localState;

  const query: Record<string, string> = {
    ...defaultSort,
    ...currentState.query,
  };

  const appliedFrom = query.due_from ?? "";
  const appliedTo = query.due_to ?? "";

  const rangeKey = JSON.stringify([appliedFrom, appliedTo]);

  const fromText =
    dateDraft?.forRange === rangeKey
      ? dateDraft.from
      : toDisplayDate(appliedFrom);

  const toText =
    dateDraft?.forRange === rangeKey ? dateDraft.to : toDisplayDate(appliedTo);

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

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fromValue = fromText.trim();
    const toValue = toText.trim();

    const dueFrom = fromValue === "" ? "" : toApiDate(fromValue);
    const dueTo = toValue === "" ? "" : toApiDate(toValue);

    if (dueFrom === null || dueTo === null) {
      setDateError(
        "Введите существующие даты в формате ДД.ММ.ГГГГ или оставьте поля пустыми.",
      );
      return;
    }

    if (dueFrom !== "" && dueTo !== "" && dueFrom > dueTo) {
      setDateError(
        "Начальная дата срока выполнения не может быть позже конечной.",
      );
      return;
    }

    changeQuery({
      due_from: dueFrom,
      due_to: dueTo,
    });

    setDateError(null);
    setDateDraft(null);
  }

  function resetFilters() {
    updateState({
      offset: 0,
      field: "",
      status: "",
      query: { ...defaultSort },
    });

    setDateDraft(null);
    setDateError(null);
    setSearchResetNumber((current) => current + 1);
  }

  const effectiveState: RecordListState = {
    ...currentState,
    query,
  };

  return (
    <>
      {canWrite && (
        <button className="ops-primary" type="button" onClick={onCreate}>
          Создать поручение
        </button>
      )}

      <RecordList
        path="/tasks"
        title="Поручения"
        refs={refs}
        revision={revision}
        columns={listColumns}
        statuses={[
          ["assigned", display("assigned")],
          ["in_progress", display("in_progress")],
          ["closed", display("closed")],
          ["cancelled", display("cancelled")],
        ]}
        selectColumn="code"
        listState={effectiveState}
        onListStateChange={updateState}
        onSelect={onSelect}
        fieldSearchResetKey={searchResetNumber}
        additionalFilters={
          <div className="task-list__extra">
            <form className="task-list__dates" onSubmit={applyDates} noValidate>
              <div className="task-list__date-row">
                <label className="task-list__control" htmlFor={fromId}>
                  Срок выполнения с
                  <input
                    id={fromId}
                    name="due_from"
                    type="text"
                    placeholder="ДД.ММ.ГГГГ"
                    maxLength={10}
                    autoComplete="off"
                    spellCheck={false}
                    value={fromText}
                    aria-invalid={dateError ? true : undefined}
                    aria-describedby={dateError ? errorId : undefined}
                    onChange={(event) => {
                      setDateDraft({
                        forRange: rangeKey,
                        from: event.target.value,
                        to: toText,
                      });
                      setDateError(null);
                    }}
                  />
                </label>

                <label className="task-list__control" htmlFor={toId}>
                  Срок выполнения по
                  <input
                    id={toId}
                    name="due_to"
                    type="text"
                    placeholder="ДД.ММ.ГГГГ"
                    maxLength={10}
                    autoComplete="off"
                    spellCheck={false}
                    value={toText}
                    aria-invalid={dateError ? true : undefined}
                    aria-describedby={dateError ? errorId : undefined}
                    onChange={(event) => {
                      setDateDraft({
                        forRange: rangeKey,
                        from: fromText,
                        to: event.target.value,
                      });
                      setDateError(null);
                    }}
                  />
                </label>

                <button
                  className="record-list__button task-list__button"
                  type="submit"
                >
                  Применить даты
                </button>
              </div>

              {dateError && (
                <p id={errorId} className="task-list__error" role="alert">
                  {dateError}
                </p>
              )}
            </form>

            <div className="task-list__sort-row">
              <label className="task-list__control task-list__sort">
                Сортировка
                <select
                  value={query.sort_by}
                  onChange={(event) =>
                    changeQuery({ sort_by: event.target.value })
                  }
                >
                  <option value="id">По номеру поручения</option>
                  <option value="due_date">По сроку выполнения</option>
                  <option value="created_at">По дате создания</option>
                </select>
              </label>

              <label className="task-list__control task-list__order">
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

              <button
                className="record-list__button task-list__button task-list__reset"
                type="button"
                onClick={resetFilters}
              >
                Сбросить фильтры
              </button>
            </div>
          </div>
        }
      />
    </>
  );
}
