import { useState } from "react";
import type { FormEvent } from "react";
import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { observationColumns } from "./observationConfig";
import "../../components/ListFilters.css";

interface ObservationsPageProps {
  refs: References;
  revision: number;
  canWrite: boolean;
  onCreate: () => void;
  onSelect: (row: Row) => void;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;
}

interface FilterDraft {
  ndviMin: string;
  ndviMax: string;
}

function parseNdvi(
  value: string,
  label: string,
): { value: string; error: string } {
  const text = value.trim().replace(",", ".");

  if (text === "") {
    return { value: "", error: "" };
  }

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) {
    return {
      value: "",
      error: `${label}: введите корректное число.`,
    };
  }

  const number = Number(text);

  if (!Number.isFinite(number) || number < -1 || number > 1) {
    return {
      value: "",
      error: `${label}: допустимы значения от −1 до 1.`,
    };
  }

  return {
    value: String(number),
    error: "",
  };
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
  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
  });

  const controlled = listState !== undefined && onListStateChange !== undefined;

  const sourceState = controlled ? listState : localState;

  // Удалённые из интерфейса фильтры не должны оставаться
  // скрыто применёнными в сохранённом состоянии.
  const currentState: RecordListState = {
    ...sourceState,
    query: {
      ...sourceState.query,
      q: "",
      issue_type: "",
    },
  };

  const [draft, setDraft] = useState<FilterDraft>(() => ({
    ndviMin: sourceState.query?.ndvi_min ?? "",
    ndviMax: sourceState.query?.ndvi_max ?? "",
  }));

  const [filterError, setFilterError] = useState("");
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  function changeList(nextState: RecordListState) {
    if (controlled) {
      onListStateChange(nextState);
    } else {
      setLocalState(nextState);
    }
  }

  function changeDraft(patch: Partial<FilterDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFilterError("");
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const minimum = parseNdvi(draft.ndviMin, "NDVI от");
    const maximum = parseNdvi(draft.ndviMax, "NDVI до");

    if (minimum.error || maximum.error) {
      setFilterError(minimum.error || maximum.error);
      return;
    }

    if (
      minimum.value !== "" &&
      maximum.value !== "" &&
      Number(minimum.value) > Number(maximum.value)
    ) {
      setFilterError(
        "Значение «NDVI от» не должно превышать значение «NDVI до».",
      );
      return;
    }

    setFilterError("");

    setDraft({
      ndviMin: minimum.value,
      ndviMax: maximum.value,
    });

    changeList({
      ...currentState,
      offset: 0,
      query: {
        ...currentState.query,
        ndvi_min: minimum.value,
        ndvi_max: maximum.value,
      },
    });
  }

  function resetFilters() {
    setDraft({
      ndviMin: "",
      ndviMax: "",
    });

    setFilterError("");
    setSearchResetNumber((current) => current + 1);

    changeList({
      offset: 0,
      field: "",
      status: "",
      query: {},
    });
  }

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
        listState={currentState}
        onListStateChange={changeList}
        fieldSearchResetKey={searchResetNumber}
        onResetFilters={resetFilters}
        additionalFiltersPosition="before"
        additionalFilters={
          <form
            className="list-filters"
            onSubmit={applyFilters}
            noValidate
            aria-label="Фильтр по диапазону NDVI"
          >
            <label className="list-filters__number">
              NDVI от
              <input
                type="text"
                inputMode="decimal"
                placeholder="−1"
                value={draft.ndviMin}
                onChange={(event) =>
                  changeDraft({ ndviMin: event.target.value })
                }
              />
            </label>

            <label className="list-filters__number">
              NDVI до
              <input
                type="text"
                inputMode="decimal"
                placeholder="1"
                value={draft.ndviMax}
                onChange={(event) =>
                  changeDraft({ ndviMax: event.target.value })
                }
              />
            </label>

            <button className="list-filters__apply" type="submit">
              Применить
            </button>

            {filterError && (
              <p className="list-filters__error" role="alert">
                {filterError}
              </p>
            )}
          </form>
        }
        onSelect={onSelect}
      />
    </>
  );
}
