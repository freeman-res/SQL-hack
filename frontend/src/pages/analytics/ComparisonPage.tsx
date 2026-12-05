import { useState } from "react";
import RecordList from "../../components/RecordList";
import type { RecordListState } from "../../components/RecordList";
import DateSliceInput from "../../components/DateSliceInput";
import FieldSearch from "../../components/FieldSearch";
import type { References, Row } from "../../api/types";
import { display } from "../../utils/formatters";
import { formatAnalyticsNumber, isFlightEvidence } from "../../utils/analytics";
import FlightEvidenceDetails from "./FlightEvidenceDetails";
import "../../components/ListFilters.css";
import "./Analytics.css";

interface ComparisonPageProps {
  refs: References;
  revision: number;
  asOf: string;
  onApply: (date: string) => void;
}

const matchTypes = [
  { value: "explicit", label: "Явная связь" },
  { value: "candidate", label: "Ближайший рейс (кандидат)" },
  { value: "unmatched", label: "Не найден" },
] as const;

function renderEvidence(row: Row) {
  const hasFlight =
    row.match_type !== "unmatched" &&
    row.flight_id !== null &&
    row.flight_id !== undefined;

  const evidence =
    hasFlight && isFlightEvidence(row.flight_evidence)
      ? row.flight_evidence
      : null;

  const moisture =
    typeof row.moisture_pct === "number" && Number.isFinite(row.moisture_pct)
      ? `${formatAnalyticsNumber(row.moisture_pct)} %`
      : "—";

  return (
    <details className="analytics-comparison-details">
      <summary>Показатели</summary>

      <div className="analytics-comparison-details__body">
        <dl className="analytics-evidence">
          <div>
            <dt>Влажность</dt>
            <dd>{moisture}</dd>
          </div>

          <div>
            <dt>Оценка обхода</dt>
            <dd>{display(row.assessment)}</dd>
          </div>
        </dl>

        {hasFlight ? (
          <FlightEvidenceDetails evidence={evidence} />
        ) : (
          <p className="analytics-muted">Рейс не найден.</p>
        )}
      </div>
    </details>
  );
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

  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const matchType = listState.query?.match_type ?? "";

  const currentState: RecordListState = {
    ...listState,
    query: {
      ...listState.query,
      field_query: "",
    },
  };

  function changeField(fieldId: number | null) {
    setListState((current) => ({
      ...current,
      field: fieldId === null ? "" : String(fieldId),
      offset: 0,
      query: {
        ...current.query,
        field_query: "",
      },
    }));
  }

  function changeMatchType(value: string) {
    const option = matchTypes.find((item) => item.value === value);

    setListState((current) => ({
      ...current,
      offset: 0,
      query: {
        ...current.query,
        field_query: "",
        match_type: option?.value ?? "",
      },
    }));
  }

  function resetFilters() {
    setSearchResetNumber((current) => current + 1);

    setListState({
      offset: 0,
      field: "",
      status: "",
      query: {},
    });
  }

  function applyDate(date: string) {
    if (date !== asOf) {
      setListState((current) => ({
        ...current,
        offset: 0,
      }));

      onApply(date);
    }
  }

  return (
    <>
      <DateSliceInput key={asOf} value={asOf} onApply={applyDate} />

      <RecordList
        path={`/analytics/comparison?as_of=${encodeURIComponent(asOf)}`}
        title="Сопоставление обходов и рейсов"
        refs={refs}
        revision={revision}
        fieldFilter={false}
        listState={currentState}
        onListStateChange={setListState}
        onResetFilters={resetFilters}
        additionalFiltersPosition="inline"
        additionalFilters={
          <div className="list-filters">
            <FieldSearch
              key={searchResetNumber}
              value={listState.field === "" ? null : Number(listState.field)}
              onChange={changeField}
              label="Поиск"
              placeholder="Введите название, код или ID поля"
            />

            <label className="list-filters__medium">
              Тип связи
              <select
                value={matchType}
                onChange={(event) => changeMatchType(event.target.value)}
              >
                <option value="">Все типы связей</option>

                {matchTypes.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
        columns={[
          ["inspection_id", "Обход №"],
          ["field_id", "Поле"],
          [
            "flight_id",
            "Рейс №",
            (row) =>
              row.match_type === "unmatched" ? "—" : display(row.flight_id),
          ],
          ["match_type", "Связь"],
          [
            "days_apart",
            "Разница, дней",
            (row) =>
              row.match_type === "unmatched"
                ? "—"
                : formatAnalyticsNumber(row.days_apart),
          ],
          ["flight_evidence", "Показатели", renderEvidence],
        ]}
      />
    </>
  );
}
