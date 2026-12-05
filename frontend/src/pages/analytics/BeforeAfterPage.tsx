import { useState } from "react";
import type { BeforeAfterItem, References, Row } from "../../api/types";
import { DEFAULT_AS_OF } from "../../api/overview";
import { useResource } from "../../api/useResource";
import DateSliceInput from "../../components/DateSliceInput";
import FieldSearch from "../../components/FieldSearch";
import RecordList from "../../components/RecordList";
import type { Column, RecordListState } from "../../components/RecordList";
import { display, fieldName } from "../../utils/formatters";
import {
  formatAnalyticsDate,
  formatAnalyticsNumber,
  formatNdviDifference,
  getNdviDifference,
  isBeforeAfterItem,
} from "../../utils/analytics";
import FlightEvidenceDetails from "./FlightEvidenceDetails";
import "./Analytics.css";

export interface BeforeAfterState {
  asOf: string;
  list: RecordListState;
  selected: BeforeAfterItem | null;
}

interface BeforeAfterPageProps {
  state: BeforeAfterState;
  onStateChange: (state: BeforeAfterState) => void;
  onOpenField?: (id: number) => void;
  onOpenFlight?: (id: number) => void;
  onOpenTask?: (id: number) => void;
}

const emptyReferences: References = {
  fields: [],
  drones: [],
  pilots: [],
  agronomists: [],
  issue_types: [],
};

function NdviComparison({ before, after }: { before: number; after: number }) {
  const startX = 90;
  const width = 360;
  const zeroX = startX + width / 2;
  const toX = (value: number) => startX + ((value + 1) / 2) * width;

  const values = [
    { label: "До", value: before, y: 42 },
    { label: "После", value: after, y: 86 },
  ];

  return (
    <figure className="analytics-chart">
      <figcaption>Средний NDVI до и после</figcaption>

      <svg
        viewBox="0 0 550 145"
        role="img"
        aria-label={`Средний NDVI: до ${formatAnalyticsNumber(before)}, после ${formatAnalyticsNumber(after)}. Шкала от минус одного до одного.`}
      >
        <line
          className="analytics-chart__zero"
          x1={zeroX}
          x2={zeroX}
          y1={22}
          y2={106}
        />

        {values.map(({ label, value, y }) => (
          <g key={label}>
            <text className="analytics-chart__label" x={12} y={y + 5}>
              {label}
            </text>

            <line
              className="analytics-chart__track"
              x1={startX}
              x2={startX + width}
              y1={y}
              y2={y}
            />

            <line
              className="analytics-chart__value"
              x1={zeroX}
              x2={toX(value)}
              y1={y}
              y2={y}
            />

            <circle
              className="analytics-chart__point"
              cx={toX(value)}
              cy={y}
              r={5}
            />

            <text className="analytics-chart__label" x={475} y={y + 5}>
              {formatAnalyticsNumber(value)}
            </text>
          </g>
        ))}

        {[-1, 0, 1].map((value) => (
          <text
            key={value}
            className="analytics-chart__label"
            x={toX(value)}
            y={132}
            textAnchor="middle"
          >
            {formatAnalyticsNumber(value)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

export default function BeforeAfterPage({
  state,
  onStateChange,
  onOpenField,
  onOpenFlight,
  onOpenTask,
}: BeforeAfterPageProps) {
  const [referenceRetry, setReferenceRetry] = useState(0);
  const [searchResetNumber, setSearchResetNumber] = useState(0);
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const references = useResource<References>("/reference-data", referenceRetry);

  const refs = references.data ?? emptyReferences;
  const selected = state.selected;

  function updateList(list: RecordListState) {
    onStateChange({
      ...state,
      list: {
        offset: list.offset,
        field: list.field,
        status: "",
      },
    });
  }

  function changeField(fieldId: number | null) {
    setSelectionError(null);

    onStateChange({
      ...state,
      selected: null,
      list: {
        offset: 0,
        field: fieldId === null ? "" : String(fieldId),
        status: "",
      },
    });
  }

  function applyDate(asOf: string) {
    if (asOf === state.asOf) {
      return;
    }

    setSelectionError(null);

    onStateChange({
      ...state,
      asOf,
      selected: null,
      list: {
        ...state.list,
        offset: 0,
      },
    });
  }

  function resetFilters() {
    setSelectionError(null);
    setSearchResetNumber((current) => current + 1);

    onStateChange({
      asOf: DEFAULT_AS_OF,
      selected: null,
      list: {
        offset: 0,
        field: "",
        status: "",
      },
    });
  }

  function openComparison(row: Row) {
    if (!isBeforeAfterItem(row)) {
      setSelectionError(
        "Не удалось открыть сравнение: API вернул запись неподдерживаемого формата.",
      );
      return;
    }

    setSelectionError(null);

    onStateChange({
      ...state,
      selected: row,
    });
  }

  function backToList() {
    onStateChange({
      ...state,
      selected: null,
    });
  }

  function renderFlightId(value: unknown, missing: string) {
    return value === null || value === undefined
      ? missing
      : `Рейс № ${display(value)}`;
  }

  const columns: Column[] = [
    [
      "task_id",
      "Поручение №",
      (row) => (
        <button
          className="record-list__link"
          type="button"
          onClick={() => openComparison(row)}
          aria-label={`Открыть сравнение поручения ${display(row.task_id)}`}
        >
          {display(row.task_id)}
        </button>
      ),
    ],
    ["field_id", "Поле"],
    ["closed_on", "Дата закрытия", (row) => formatAnalyticsDate(row.closed_on)],
    [
      "before_flight_id",
      "До закрытия",
      (row) => renderFlightId(row.before_flight_id, "Рейс отсутствует"),
    ],
    [
      "after_flight_id",
      "После закрытия",
      (row) =>
        renderFlightId(row.after_flight_id, "Повторный рейс отсутствует"),
    ],
    [
      "ndvi_difference",
      "Изменение NDVI",
      (row) =>
        formatNdviDifference(
          row.before_flight_id == null || row.after_flight_id == null
            ? null
            : getNdviDifference(row.before_evidence, row.after_evidence),
        ),
    ],
  ];

  const beforeEvidence =
    selected?.before_flight_id != null ? selected.before_evidence : null;

  const afterEvidence =
    selected?.after_flight_id != null ? selected.after_evidence : null;

  const beforeNdvi = beforeEvidence?.mean_ndvi ?? null;
  const afterNdvi = afterEvidence?.mean_ndvi ?? null;
  const difference = getNdviDifference(beforeEvidence, afterEvidence);

  return (
    <div className="before-after-page">
      <p className="analytics-muted">
        Сравнение агрегированных показателей рейсов
      </p>

      {references.error && (
        <div className="analytics-reference-error" role="alert">
          <p>Не удалось загрузить названия полей. Записи доступны по ID.</p>

          <button
            className="analytics-button"
            type="button"
            onClick={() => setReferenceRetry((current) => current + 1)}
          >
            Повторить
          </button>
        </div>
      )}

      {selected === null ? (
        <>
          <DateSliceInput
            key={state.asOf}
            value={state.asOf}
            onApply={applyDate}
          />

          {selectionError && (
            <p className="analytics-error" role="alert">
              {selectionError}
            </p>
          )}

          <RecordList
            path={`/analytics/before-after?as_of=${encodeURIComponent(state.asOf)}`}
            title="До/после закрытия поручений"
            caption="Выберите поручение, чтобы открыть подробное сравнение"
            totalLabel="Всего сравнений"
            variant="fields"
            showTitle={false}
            refs={refs}
            revision={0}
            columns={columns}
            fieldFilter={false}
            listState={state.list}
            onListStateChange={updateList}
            onResetFilters={resetFilters}
            additionalFiltersPosition="inline"
            additionalFilters={
              <div className="analytics-search">
                <FieldSearch
                  key={searchResetNumber}
                  value={
                    state.list.field === "" ? null : Number(state.list.field)
                  }
                  onChange={changeField}
                  label="Поиск"
                  placeholder="Введите название, код или ID поля"
                />
              </div>
            }
          />
        </>
      ) : (
        <>
          <div className="analytics-detail-toolbar">
            <button
              className="analytics-button"
              type="button"
              onClick={backToList}
            >
              К списку сравнений
            </button>

            <p className="analytics-muted">
              Дата среза: {formatAnalyticsDate(state.asOf)}
            </p>
          </div>

          <section className="analytics-panel">
            <h2>Поручение № {selected.task_id}</h2>

            <dl className="analytics-evidence">
              <div>
                <dt>Поле</dt>

                <dd>
                  {onOpenField ? (
                    <button
                      className="analytics-link"
                      type="button"
                      onClick={() => onOpenField(selected.field_id)}
                    >
                      {fieldName(refs, selected.field_id)}
                    </button>
                  ) : (
                    fieldName(refs, selected.field_id)
                  )}
                </dd>
              </div>

              <div>
                <dt>Дата закрытия</dt>

                <dd>
                  <time dateTime={selected.closed_on}>
                    {formatAnalyticsDate(selected.closed_on)}
                  </time>
                </dd>
              </div>
            </dl>

            {onOpenTask && (
              <button
                className="analytics-button"
                type="button"
                onClick={() => onOpenTask(selected.task_id)}
              >
                Открыть поручение
              </button>
            )}
          </section>

          <div className="before-after-page__cards">
            <section className="analytics-panel">
              <h2>До</h2>

              {selected.before_flight_id === null ? (
                <p className="analytics-muted">Рейс до закрытия отсутствует.</p>
              ) : (
                <>
                  <dl className="analytics-evidence">
                    <div>
                      <dt>Рейс</dt>

                      <dd>
                        {onOpenFlight ? (
                          <button
                            className="analytics-link"
                            type="button"
                            onClick={() =>
                              onOpenFlight(selected.before_flight_id!)
                            }
                          >
                            № {selected.before_flight_id}
                          </button>
                        ) : (
                          `№ ${selected.before_flight_id}`
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>Дней до закрытия</dt>
                      <dd>{formatAnalyticsNumber(selected.before_days)}</dd>
                    </div>
                  </dl>

                  <FlightEvidenceDetails evidence={beforeEvidence} />
                </>
              )}
            </section>

            <section className="analytics-panel">
              <h2>После</h2>

              {selected.after_flight_id === null ? (
                <p className="analytics-muted">
                  Повторный рейс отсутствует на дату среза{" "}
                  {formatAnalyticsDate(state.asOf)}.
                </p>
              ) : (
                <>
                  <dl className="analytics-evidence">
                    <div>
                      <dt>Рейс</dt>

                      <dd>
                        {onOpenFlight ? (
                          <button
                            className="analytics-link"
                            type="button"
                            onClick={() =>
                              onOpenFlight(selected.after_flight_id!)
                            }
                          >
                            № {selected.after_flight_id}
                          </button>
                        ) : (
                          `№ ${selected.after_flight_id}`
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>Дней после закрытия</dt>
                      <dd>{formatAnalyticsNumber(selected.after_days)}</dd>
                    </div>
                  </dl>

                  <FlightEvidenceDetails evidence={afterEvidence} />
                </>
              )}
            </section>
          </div>

          <section className="analytics-panel">
            <h2>Изменение NDVI</h2>

            <p className="before-after-page__difference">
              {formatNdviDifference(difference)}
            </p>

            {beforeNdvi !== null && afterNdvi !== null && (
              <NdviComparison before={beforeNdvi} after={afterNdvi} />
            )}
          </section>
        </>
      )}
    </div>
  );
}
