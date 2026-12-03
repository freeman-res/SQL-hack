import { useState } from "react";
import type { ReactNode } from "react";
import { display, fieldName } from "../utils/formatters";
import type { PaginatedResponse, References, Row } from "../api/types";
import { useResource } from "../api/useResource";
import FieldSearch from "./FieldSearch";
import "./RecordList.css";

export type Column = [string, string, ((row: Row) => ReactNode)?];

export interface RecordListState {
  offset: number;
  field: string;
  status: string;
  query?: Record<string, string>;
}

interface RecordListProps {
  path: string;
  title: string;
  columns: Column[];
  refs: References;
  revision: number;
  onSelect?: (row: Row) => void;
  statuses?: [string, string][];
  fieldFilter?: boolean;
  variant?: "default" | "fields";
  showTitle?: boolean;
  caption?: string;
  totalLabel?: string;
  selectColumn?: string;
  listState?: RecordListState;
  onListStateChange?: (state: RecordListState) => void;

  additionalFilters?: ReactNode;
  fieldSearchResetKey?: number;
}

const fieldSearchPaths = new Set([
  "/flights",
  "/observations",
  "/issues",
  "/tasks",
  "/inspections",
]);

const styledListPaths = new Set([
  "/flights",
  "/observations",
  "/issues",
  "/tasks",
  "/inspections",
  "/analytics/comparison",
  "/drones",
]);

const reservedQueryParameters = new Set([
  "limit",
  "offset",
  "field_id",
  "status",
  "quality",
]);

export default function RecordList({
  path,
  title,
  columns,
  refs,
  revision,
  onSelect,
  statuses,
  fieldFilter = true,
  variant = "default",
  showTitle,
  caption = title,
  totalLabel = "Всего записей",
  selectColumn,
  listState,
  onListStateChange,
  additionalFilters,
  fieldSearchResetKey = 0,
}: RecordListProps) {
  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
  });

  const [retry, setRetry] = useState(0);

  const currentState = listState ?? localState;
  const { offset, field, status } = currentState;

  const basePath = path.split("?")[0];

  const fieldsView = variant === "fields" || styledListPaths.has(basePath);

  const useFieldSearch = fieldFilter && fieldSearchPaths.has(basePath);

  const showHeading = showTitle ?? !fieldsView;

  const params = new URLSearchParams({
    limit: "20",
    offset: String(offset),
  });

  if (field) {
    params.set("field_id", field);
  }

  if (status) {
    params.set(path.startsWith("/observations") ? "quality" : "status", status);
  }

  for (const [name, value] of Object.entries(currentState.query ?? {})) {
    if (value !== "" && !reservedQueryParameters.has(name)) {
      params.set(name, value);
    }
  }

  const { data, error, loading } = useResource<PaginatedResponse<Row>>(
    `${path}${path.includes("?") ? "&" : "?"}${params}`,
    revision + retry,
  );

  function changeList(patch: Partial<RecordListState>) {
    const nextState = {
      ...currentState,
      ...patch,
    };

    if (listState !== undefined && onListStateChange) {
      onListStateChange(nextState);
    } else {
      setLocalState(nextState);
    }
  }

  function refresh() {
    setRetry((current) => current + 1);
  }

  const showActionColumn = Boolean(onSelect) && !selectColumn;

  const sectionClassName = [
    fieldsView ? "record-list record-list--fields" : "ops-panel",
    useFieldSearch ? "record-list--field-search" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={sectionClassName} aria-label={title}>
      {showHeading && <h2>{title}</h2>}

      {fieldsView && data && (
        <div className="record-list__summary">
          <p className="record-list__count">
            {totalLabel}: <strong>{data.total.toLocaleString("ru-RU")}</strong>
          </p>
        </div>
      )}

      <div className={fieldsView ? "record-list__filters" : "ops-toolbar"}>
        {fieldFilter &&
          (useFieldSearch ? (
            <FieldSearch
              key={fieldSearchResetKey}
              value={field === "" ? null : Number(field)}
              onChange={(fieldId) =>
                changeList({
                  field: fieldId === null ? "" : String(fieldId),
                  offset: 0,
                })
              }
              label="Поиск"
              placeholder="Введите название, код или ID поля"
            />
          ) : (
            <label className="record-list__field-filter">
              Фильтр по полю
              <select
                aria-label="Фильтр по полю"
                value={field}
                onChange={(event) =>
                  changeList({
                    field: event.target.value,
                    offset: 0,
                  })
                }
              >
                <option value="">Все поля</option>

                {refs.fields.map((row) => (
                  <option key={row.id} value={row.id}>
                    {fieldName(refs, row.id)}
                  </option>
                ))}
              </select>
            </label>
          ))}

        {statuses && (
          <label className="record-list__status-filter">
            Фильтр по состоянию
            <select
              aria-label="Фильтр по состоянию"
              value={status}
              onChange={(event) =>
                changeList({
                  status: event.target.value,
                  offset: 0,
                })
              }
            >
              <option value="">Все состояния</option>

              {statuses.map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          className={
            fieldsView ? "record-list__button record-list__refresh" : undefined
          }
          type="button"
          onClick={refresh}
        >
          {fieldsView ? "Обновить" : "Обновить список"}
        </button>
      </div>

      {additionalFilters}

      {loading && <p role="status">Загрузка…</p>}

      {error && <p role="alert">{error}</p>}

      {data && (
        <>
          {!fieldsView && (
            <p>
              {totalLabel}: {data.total}
            </p>
          )}

          {data.items.length > 0 ? (
            <div
              className={
                fieldsView ? "record-list__table-wrap" : "ops-table-scroll"
              }
            >
              <table>
                <caption>{caption}</caption>

                <thead>
                  <tr>
                    {columns.map(([key, name]) => (
                      <th key={key} scope="col">
                        {name}
                      </th>
                    ))}

                    {showActionColumn && <th scope="col">Карточка</th>}
                  </tr>
                </thead>

                <tbody>
                  {data.items.map((row, index) => (
                    <tr key={row.id ?? (row.inspection_id as number) ?? index}>
                      {columns.map(([key, , render]) => {
                        const content = render
                          ? render(row)
                          : key === "field_id"
                            ? fieldName(refs, row[key])
                            : display(row[key]);

                        return (
                          <td key={key}>
                            {onSelect && selectColumn === key ? (
                              <button
                                className="record-list__link"
                                type="button"
                                onClick={() => onSelect(row)}
                                aria-label={`Открыть запись ${row.code ?? row.id}`}
                              >
                                {content}
                              </button>
                            ) : (
                              content
                            )}
                          </td>
                        );
                      })}

                      {showActionColumn && onSelect && (
                        <td>
                          <button
                            className={
                              fieldsView ? "record-list__button" : undefined
                            }
                            type="button"
                            onClick={() => onSelect(row)}
                            aria-label={`Открыть запись ${row.code ?? row.id}`}
                          >
                            Открыть
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>По выбранным условиям записей нет.</p>
          )}

          <nav
            className={fieldsView ? "record-list__pagination" : "ops-toolbar"}
            aria-label={`Страницы: ${title}`}
          >
            <button
              className={fieldsView ? "record-list__button" : undefined}
              type="button"
              disabled={offset === 0}
              onClick={() =>
                changeList({
                  offset: Math.max(0, offset - 20),
                })
              }
            >
              Назад
            </button>

            <span>
              {data.items.length
                ? `${offset + 1}–${offset + data.items.length}`
                : "0"}{" "}
              из {data.total}
            </span>

            <button
              className={fieldsView ? "record-list__button" : undefined}
              type="button"
              disabled={offset + data.items.length >= data.total}
              onClick={() =>
                changeList({
                  offset: offset + 20,
                })
              }
            >
              Далее
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
