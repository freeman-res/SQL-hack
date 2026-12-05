import { useState } from "react";
import {
  DEFAULT_AS_OF,
  getDashboardPath,
  getRisksPath,
} from "../../api/overview";
import type { RiskFilters } from "../../api/overview";
import type {
  DashboardResponse,
  FieldRisk,
  PaginatedResponse,
} from "../../api/types";
import { useResource } from "../../api/useResource";
import DateSliceInput from "../../components/DateSliceInput";
import FieldSearch from "../../components/FieldSearch";
import FieldScopeFilters from "../../components/FieldScopeFilters";
import RiskFactors from "./RiskFactors";
import "./DashboardPage.css";
import "./RisksPage.css";

interface RisksPageProps {
  serverFiltering?: boolean;
  filters?: RiskFilters;
  onFiltersChange?: (filters: RiskFilters) => void;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatCoverage(value: number): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(value);
}

function getRiskLabel(level: string): string {
  switch (level) {
    case "high":
      return "Высокий";
    case "low":
      return "Низкий";
    case "medium":
      return "Средний";
    case "unknown":
      return "Недостаточно данных";
    default:
      return level;
  }
}

function getRiskClass(level: string): string {
  switch (level) {
    case "high":
      return "risk-card__level--high";
    case "low":
      return "risk-card__level--low";
    default:
      return "risk-card__level--neutral";
  }
}

export default function RisksPage({
  serverFiltering = false,
  filters,
  onFiltersChange,
}: RisksPageProps) {
  const [localFilters, setLocalFilters] = useState<RiskFilters>({
    asOf: DEFAULT_AS_OF,
    fieldId: null,
    farmId: null,
    cropId: null,
    offset: 0,
  });

  const [requestNumber, setRequestNumber] = useState(0);
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const currentFilters = filters && onFiltersChange ? filters : localFilters;

  function changeFilters(patch: Partial<RiskFilters>) {
    const nextFilters = { ...currentFilters, ...patch };

    if (filters && onFiltersChange) {
      onFiltersChange(nextFilters);
    } else {
      setLocalFilters(nextFilters);
    }
  }

  const path = serverFiltering
    ? getRisksPath(currentFilters)
    : getDashboardPath(currentFilters.asOf, currentFilters);

  const { data, error, loading } = useResource<
    DashboardResponse | PaginatedResponse<FieldRisk> | null
  >(path, requestNumber);

  const page =
    data && "items" in data && Array.isArray(data.items) ? data : null;

  const dashboard =
    data && "risks" in data && Array.isArray(data.risks) ? data : null;

  const responseError =
    !loading && !error && data != null && (serverFiltering ? !page : !dashboard)
      ? "Источник вернул неподдерживаемый формат ответа рисков."
      : null;

  const errorMessage = error ?? responseError;

  const risks = serverFiltering
    ? (page?.items ?? [])
    : (dashboard?.risks ?? []);

  const total = serverFiltering ? page?.total : dashboard?.fields;

  const empty = !loading && !errorMessage && risks.length === 0;

  const hasFilters =
    currentFilters.fieldId !== null ||
    currentFilters.farmId != null ||
    currentFilters.cropId != null;

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function handleApplyDate(nextDate: string) {
    if (nextDate !== currentFilters.asOf) {
      changeFilters({ asOf: nextDate, offset: 0 });
    }
  }

  function resetFilters() {
    changeFilters({
      fieldId: null,
      farmId: null,
      cropId: null,
      offset: 0,
    });

    setSearchResetNumber((current) => current + 1);
  }

  return (
    <div className="dashboard risks-page">
      <div className="dashboard__meta">
        <DateSliceInput
          key={currentFilters.asOf}
          value={currentFilters.asOf}
          onApply={handleApplyDate}
        />
      </div>

      <h2
        id="risks-fields-title"
        className="dashboard__section-title risks-page__title"
      >
        Оценки по полям
      </h2>

      <p className="risks-results__count">
        Всего полей:{" "}
        <strong>
          {loading
            ? "…"
            : errorMessage || total == null
              ? "—"
              : total.toLocaleString("ru-RU")}
        </strong>
      </p>

      <FieldScopeFilters
        farmId={currentFilters.farmId ?? null}
        cropId={currentFilters.cropId ?? null}
        onChange={(value) => changeFilters({ ...value, offset: 0 })}
      />

      <div className="risks-page__toolbar">
        {serverFiltering && (
          <FieldSearch
            key={searchResetNumber}
            value={currentFilters.fieldId}
            onChange={(fieldId) => changeFilters({ fieldId, offset: 0 })}
            label="Поиск"
            placeholder="Введите название, код или ID поля"
          />
        )}

        <div className="risks-page__actions">
          <button
            className="risks-refresh risks-page__reset"
            type="button"
            onClick={resetFilters}
          >
            Сбросить фильтры
          </button>

          <button className="risks-refresh" type="button" onClick={handleRetry}>
            Обновить
          </button>
        </div>
      </div>

      {loading && (
        <section
          className="dashboard dashboard__state"
          aria-label="Загрузка оценок риска"
          aria-busy="true"
        >
          <p role="status">Загружаем оценки риска…</p>
        </section>
      )}

      {!loading && errorMessage && (
        <section className="dashboard dashboard__state">
          <div role="alert">
            <h2 className="dashboard__section-title">
              Не удалось загрузить риски
            </h2>
            <p className="dashboard__muted">{errorMessage}</p>
          </div>

          <button
            className="dashboard__retry"
            type="button"
            onClick={handleRetry}
          >
            Повторить попытку
          </button>
        </section>
      )}

      {empty && (
        <section className="dashboard dashboard__state">
          <h2 className="dashboard__section-title">Оценки риска отсутствуют</h2>

          <p className="dashboard__muted">
            {serverFiltering && currentFilters.offset > 0
              ? "На этой странице записей нет. Вернитесь к первой странице."
              : hasFilters
                ? "По выбранным фильтрам и дате оценки риска не найдены."
                : "Источник не вернул оценки риска для выбранной даты."}
          </p>

          {serverFiltering && currentFilters.offset > 0 && (
            <button
              className="dashboard__retry"
              type="button"
              onClick={() => changeFilters({ offset: 0 })}
            >
              К первой странице
            </button>
          )}

          <button
            className="dashboard__retry"
            type="button"
            onClick={handleRetry}
          >
            Загрузить повторно
          </button>
        </section>
      )}

      {!loading && !errorMessage && risks.length > 0 && (
        <section aria-labelledby="risks-fields-title">
          <div className="risks-grid">
            {risks.map((risk) => (
              <article
                className="risk-card"
                key={risk.field_id}
                aria-label={`Оценка риска: поле ID ${risk.field_id}`}
              >
                <div className="risk-card__header">
                  <h3 className="risk-card__title">
                    Поле · ID {risk.field_id}
                  </h3>

                  <span
                    className={`risk-card__level ${getRiskClass(risk.level)}`}
                  >
                    {getRiskLabel(risk.level)}
                  </span>
                </div>

                <p className="risk-card__score">
                  {risk.score === null ? (
                    <span className="risk-card__no-score">Нет оценки</span>
                  ) : (
                    <>
                      {risk.score.toLocaleString("ru-RU")}
                      <span className="risk-card__scale">/ 100</span>
                    </>
                  )}
                </p>

                <dl className="risk-card__details">
                  <div className="risk-card__detail">
                    <dt>Покрытие данными</dt>
                    <dd>{formatCoverage(risk.coverage)}</dd>
                  </div>

                  <div className="risk-card__detail">
                    <dt>Дата оценки</dt>
                    <dd>
                      <time dateTime={risk.as_of}>
                        {formatDate(risk.as_of)}
                      </time>
                    </dd>
                  </div>
                </dl>

                {risk.warning && (
                  <p className="risk-card__warning">{risk.warning}</p>
                )}

                <RiskFactors factors={risk.factors} />
              </article>
            ))}
          </div>

          {serverFiltering && page && (
            <nav
              className="risks-pagination"
              aria-label="Страницы списка рисков"
            >
              <button
                type="button"
                disabled={page.offset === 0}
                onClick={() =>
                  changeFilters({
                    offset: Math.max(0, page.offset - page.limit),
                  })
                }
              >
                Назад
              </button>

              <span>
                {page.offset + 1}–{page.offset + page.items.length} из{" "}
                {page.total}
              </span>

              <button
                type="button"
                disabled={page.offset + page.items.length >= page.total}
                onClick={() =>
                  changeFilters({ offset: page.offset + page.limit })
                }
              >
                Далее
              </button>
            </nav>
          )}
        </section>
      )}
    </div>
  );
}
