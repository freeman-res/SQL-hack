import { useState } from "react";
import type { FormEvent } from "react";
import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import DateSliceInput from "../../components/DateSliceInput";
import type { References } from "../../api/types";
import "./ComparisonPage.css";

interface ComparisonPageProps {
  refs: References;
  revision: number;
  asOf: string;
  onApply: (date: string) => void;
}

export default function ComparisonPage({
  refs,
  revision,
  asOf,
  onApply,
}: ComparisonPageProps) {
  const [listState, setListState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
    query: {},
  });
  const [search, setSearch] = useState("");

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setListState((state) => ({
      ...state,
      offset: 0,
      query: { ...state.query, field_query: search.trim() },
    }));
  }

  function reset() {
    setSearch("");
    setListState({ offset: 0, field: "", status: "", query: {} });
  }

  return (
    <>
      <DateSliceInput value={asOf} onApply={onApply} />

      <RecordList
        path={`/analytics/comparison?as_of=${encodeURIComponent(asOf)}`}
        title="Сопоставление обходов и рейсов"
        refs={refs}
        revision={revision}
        fieldFilter={false}
        listState={listState}
        onListStateChange={setListState}
        onResetFilters={reset}
        topFilters={
          <form className="comparison-filters" onSubmit={applySearch}>
            <label>
              Название или код поля
              <input
                type="search"
                value={search}
                maxLength={120}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск поля"
              />
            </label>
            <label>
              Тип связи
              <select
                value={listState.query?.match_type ?? ""}
                onChange={(event) =>
                  setListState((state) => ({
                    ...state,
                    offset: 0,
                    query: { ...state.query, match_type: event.target.value },
                  }))
                }
              >
                <option value="">Все типы</option>
                <option value="explicit">Прямая связь</option>
                <option value="candidate">Предполагаемая связь</option>
                <option value="unmatched">Связь не найдена</option>
              </select>
            </label>
            <button type="submit">Найти</button>
          </form>
        }
        columns={[
          ["inspection_id", "Обход №"],
          ["field_id", "Поле"],
          ["flight_id", "Рейс №"],
          ["match_type", "Связь"],
          ["days_apart", "Разница, дней"],
        ]}
      />
    </>
  );
}
