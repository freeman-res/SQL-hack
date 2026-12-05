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
  topFilters?: ReactNode;
  refreshPlacement?: "filters" | "table";

  additionalFiltersPosition?: "before" | "after" | "inline";
  onResetFilters?: () => void;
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

const resetFilterPaths = new Set(["/flights", "/observations", "/issues"]);

const reservedQueryParameters = new Set([
  "limit",
  "offset",
  "field_id",
  "status",
  "quality",
]);

const emptyTitles: Record<string, string> = {
  "/flights": "Рейсов для отображения нет",
  "/observations": "Наблюдений для отображения нет",
  "/issues": "Проблем для отображения нет",
  "/tasks": "Поручений для отображения нет",
  "/inspections": "Обходов для отображения нет",
};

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
  topFilters,
  refreshPlacement = "filters",
  additionalFiltersPosition = "after",
  onResetFilters,
}: RecordListProps) {
  const [localState, setLocalState] = useState<RecordListState>({
    offset: 0,
    field: "",
    status: "",
  });

  const [retry, setRetry] = useState(0);
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const currentState = listState ?? localState;
  const { offset, field, status } = currentState;

  const basePath = path.split("?")[0];

  const fieldsView = variant === "fields" || styledListPaths.has(basePath);

  const useFieldSearch = fieldFilter && fieldSearchPaths.has(basePath);

  const showReset = resetFilterPaths.has(basePath) || Boolean(onResetFilters);

  const showHeading = showTitle ?? !fieldsView;

  const refreshNearTable = fieldsView && refreshPlacement === "table";

  const hasActiveFilters =
    field !== "" ||
    status !== "" ||
    Object.entries(currentState.query ?? {}).some(
      ([name, value]) =>
        value !== "" && name !== "sort_by" && name !== "sort_order",
    );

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

  function resetFilters() {
    if (onResetFilters) {
      onResetFilters();
    } else {
      changeList({
        field: "",
        status: "",
        offset: 0,
      });
    }

    setSearchResetNumber((current) => current + 1);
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

      {topFilters}

      {fieldsView && data && !loading && !error && (
        <div className="record-list__summary">
          <p className="record-list__count">
            {totalLabel}: <strong>{data.total.toLocaleString("ru-RU")}</strong>
          </p>
        </div>
      )}

      {additionalFiltersPosition === "before" && additionalFilters}

      <div className={fieldsView ? "record-list__filters" : "ops-toolbar"}>
        {fieldFilter &&
          (useFieldSearch ? (
            <FieldSearch
              key={`${fieldSearchResetKey}-${searchResetNumber}`}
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
        {additionalFiltersPosition === "inline" && additionalFilters}

        {fieldsView ? (
          (showReset || !refreshNearTable) && (
            <div className="record-list__filter-actions">
              {showReset && (
                <button
                  className="record-list__button record-list__button--reset"
                  type="button"
                  onClick={resetFilters}
                >
                  Сбросить фильтры
                </button>
              )}

              {!refreshNearTable && (
                <button
                  className="record-list__button record-list__refresh"
                  type="button"
                  onClick={refresh}
                >
                  Обновить
                </button>
              )}
            </div>
          )
        ) : (
          <button type="button" onClick={refresh}>
            Обновить список
          </button>
        )}
      </div>

      {additionalFiltersPosition === "after" && additionalFilters}

      {refreshNearTable && (
        <div className="record-list__table-toolbar">
          <button
            className="record-list__button"
            type="button"
            onClick={refresh}
          >
            Обновить
          </button>
        </div>
      )}

      {loading && <p role="status">Загрузка…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && data && (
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
            <section
              className="record-list__empty"
              aria-label="Отсутствие записей"
            >
              <h3>
                {offset > 0 && data.total > 0
                  ? "На этой странице записей нет"
                  : (emptyTitles[basePath] ?? "Записей для отображения нет")}
              </h3>

              <p>
                {offset > 0 && data.total > 0
                  ? "Вернитесь на первую страницу или обновите список."
                  : hasActiveFilters
                    ? "По выбранным фильтрам записей не найдено. Измените условия поиска или сбросьте фильтры."
                    : "В этом списке пока нет записей."}
              </p>

              <div className="record-list__empty-actions">
                {offset > 0 && (
                  <button
                    className="record-list__empty-retry"
                    type="button"
                    onClick={() => changeList({ offset: 0 })}
                  >
                    К первой странице
                  </button>
                )}

                <button
                  className="record-list__empty-retry"
                  type="button"
                  onClick={refresh}
                >
                  Загрузить повторно
                </button>
              </div>
            </section>
          )}

          {(data.items.length > 0 || offset > 0) && (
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
          )}
        </>
      )}
    </section>
  );
}
