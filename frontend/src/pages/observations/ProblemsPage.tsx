import { useState } from "react";
import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import type { References } from "../../api/types";
import { display } from "../../utils/formatters";
import "../../components/ListFilters.css";

// После подключения issue_type в GET /issues заменить false на true.
const ISSUE_TYPE_FILTER_ENABLED = false;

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
  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
    query: {},
  });

  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const controlled = listState !== undefined && onListStateChange !== undefined;

  const currentState = controlled ? listState : localState;

  const selectedType = currentState.query?.issue_type ?? "";

  const validType = refs.issue_types.some(
    (type) => String(type.code) === selectedType,
  );

  const appliedType =
    ISSUE_TYPE_FILTER_ENABLED && validType ? selectedType : "";

  const effectiveState: RecordListState = {
    ...currentState,
    query: {
      ...currentState.query,
      issue_type: appliedType,
    },
  };

  function updateState(nextState: RecordListState) {
    if (controlled) {
      onListStateChange(nextState);
    } else {
      setLocalState(nextState);
    }
  }

  function changeIssueType(value: string) {
    if (!ISSUE_TYPE_FILTER_ENABLED) {
      return;
    }

    const option = refs.issue_types.find((type) => String(type.code) === value);

    updateState({
      ...effectiveState,
      offset: 0,
      query: {
        ...effectiveState.query,
        issue_type: option ? String(option.code) : "",
      },
    });
  }

  function resetFilters() {
    updateState({
      offset: 0,
      field: "",
      status: "",
      query: {},
    });

    setSearchResetNumber((current) => current + 1);
  }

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
      listState={effectiveState}
      onListStateChange={updateState}
      fieldSearchResetKey={searchResetNumber}
      onResetFilters={resetFilters}
      additionalFiltersPosition="before"
      additionalFilters={
        <div className="list-filters">
          <label className="list-filters__medium">
            Тип проблемы
            <select
              value={appliedType}
              disabled={!ISSUE_TYPE_FILTER_ENABLED}
              onChange={(event) => changeIssueType(event.target.value)}
              title={
                ISSUE_TYPE_FILTER_ENABLED
                  ? undefined
                  : "Фильтр будет доступен после обновления backend"
              }
            >
              <option value="">Все типы проблем</option>

              {refs.issue_types.map((type) => (
                <option key={String(type.code)} value={String(type.code)}>
                  {display(type.name ?? type.code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      }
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
