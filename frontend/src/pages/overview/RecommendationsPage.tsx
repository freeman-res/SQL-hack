import { useId, useState } from "react";
import { useResource } from "../../api/useResource";
import { getRecommendationsPath } from "../../api/overview";
import type {
  RecommendationFilters,
  RecommendationRule,
} from "../../api/overview";
import type {
  Field,
  PaginatedResponse,
  RecommendationsResponse,
} from "../../api/types";
import DateSliceInput from "../../components/DateSliceInput";
import FieldSearch from "../../components/FieldSearch";
import "./DashboardPage.css";
import "./RecommendationsPage.css";

interface RecommendationsPageProps {
  filters: RecommendationFilters;
  onFiltersChange: (filters: RecommendationFilters) => void;
}

const recommendationRules: {
  value: RecommendationRule;
  label: string;
}[] = [
  { value: "review_risk", label: "Проверка риска" },
  { value: "stale_flight", label: "Необходим повторный облёт" },
  { value: "retake", label: "Повторная съёмка" },
  { value: "overdue", label: "Просроченное поручение" },
  { value: "issue_without_task", label: "Проблема без поручения" },
  { value: "water_stress", label: "Водный стресс" },
  { value: "leaf_damage", label: "Повреждение листьев" },
];

function isRecommendationsResponse(
  value: unknown,
): value is RecommendationsResponse {
  if (typeof value !== "object" || value === null) return false;

  const page = value as Partial<RecommendationsResponse>;

  return (
    Array.isArray(page.items) &&
    typeof page.total === "number" &&
    Number.isSafeInteger(page.total) &&
    page.total >= 0 &&
    typeof page.limit === "number" &&
    Number.isSafeInteger(page.limit) &&
    page.limit > 0 &&
    typeof page.offset === "number" &&
    Number.isSafeInteger(page.offset) &&
    page.offset >= 0
  );
}

export default function RecommendationsPage({
  filters,
  onFiltersChange,
}: RecommendationsPageProps) {
  const ruleInputId = useId();
  const [requestNumber, setRequestNumber] = useState(0);
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const { data, error, loading } = useResource<RecommendationsResponse | null>(
    getRecommendationsPath(filters),
    requestNumber,
  );

  const fieldRegistry = useResource<PaginatedResponse<Field> | null>(
    "/fields?limit=1&offset=0",
    requestNumber,
  );

  const page = isRecommendationsResponse(data) ? data : null;

  const responseError =
    !loading && !error && data !== undefined && data !== null && page === null
      ? "API вернул рекомендации в неподдерживаемом формате."
      : null;

  const errorMessage = error ?? responseError;
  const hasActiveFilters = filters.fieldId !== null || filters.rule !== "";

  function changeFilters(patch: Partial<RecommendationFilters>) {
    onFiltersChange({ ...filters, ...patch });
  }

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function handleApplyDate(nextDate: string) {
    if (nextDate !== filters.asOf) {
      changeFilters({ asOf: nextDate, offset: 0 });
    }
  }

  function handleRuleChange(value: string) {
    const selectedRule = recommendationRules.find(
      (option) => option.value === value,
    );

    changeFilters({
      rule: selectedRule?.value ?? "",
      offset: 0,
    });
  }

  function handleResetFilters() {
    changeFilters({ fieldId: null, rule: "", offset: 0 });
    setSearchResetNumber((current) => current + 1);
  }

  const empty =
    !loading && !errorMessage && (page === null || page.items.length === 0);

  return (
    <div className="dashboard recommendations-page">
      <div className="dashboard__meta">
        <DateSliceInput
          key={filters.asOf}
          value={filters.asOf}
          onApply={handleApplyDate}
        />
      </div>

      <p className="recommendations-page__count">
        Всего полей:{" "}
        <strong>
          {fieldRegistry.loading
            ? "…"
            : fieldRegistry.error || !fieldRegistry.data
              ? "—"
              : fieldRegistry.data.total.toLocaleString("ru-RU")}
        </strong>
      </p>

      {fieldRegistry.error && (
        <p className="recommendations-page__count-error" role="alert">
          Не удалось получить количество полей: {fieldRegistry.error}
        </p>
      )}

      <div className="recommendations-page__filters">
        <FieldSearch
          key={searchResetNumber}
          value={filters.fieldId}
          onChange={(fieldId) => changeFilters({ fieldId, offset: 0 })}
          label="Поиск"
          placeholder="Введите название, код или ID поля"
        />

        <label className="recommendations-page__rule" htmlFor={ruleInputId}>
          Тип рекомендации
          <select
            id={ruleInputId}
            value={filters.rule}
            onChange={(event) => handleRuleChange(event.target.value)}
          >
            <option value="">Все типы рекомендаций</option>

            {recommendationRules.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="recommendations-page__actions">
          <button
            className="recommendations-page__reset"
            type="button"
            onClick={handleResetFilters}
          >
            Сбросить фильтры
          </button>

          <button
            className="recommendations-page__refresh"
            type="button"
            onClick={handleRetry}
          >
            Обновить
          </button>
        </div>
      </div>

      {loading && (
        <section
          className="dashboard dashboard__state"
          aria-label="Загрузка рекомендаций"
          aria-busy="true"
        >
          <p role="status">Загружаем рекомендации…</p>
        </section>
      )}

      {!loading && errorMessage && (
        <section className="dashboard dashboard__state">
          <div role="alert">
            <h2 className="dashboard__section-title">
              Не удалось загрузить рекомендации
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
          <h2 className="dashboard__section-title">
            Рекомендаций для отображения нет
          </h2>

          <p className="dashboard__muted">
            {hasActiveFilters
              ? "По выбранным фильтрам и дате среза рекомендаций не найдено."
              : "Источник не вернул рекомендации для выбранного среза."}
          </p>

          {filters.offset > 0 && (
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

      {!loading && !errorMessage && page && page.items.length > 0 && (
        <section aria-labelledby="recommendations-list-title">
          <h2
            id="recommendations-list-title"
            className="dashboard__section-title"
          >
            Рекомендуемые действия
          </h2>

          <ul className="recommendations-list">
            {page.items.map((item, index) => (
              <li key={`${item.field_id}-${item.rule}-${index}`}>
                <article className="recommendation-card">
                  <div className="recommendation-card__header">
                    <span className="recommendation-card__field">
                      Поле · ID {item.field_id}
                    </span>

                    <span className="recommendation-card__confirmation">
                      {item.requires_confirmation
                        ? "Требует подтверждения"
                        : "Подтверждение не требуется"}
                    </span>
                  </div>

                  <h3 className="recommendation-card__title">{item.action}</h3>

                  <p className="recommendation-card__reason">{item.reason}</p>

                  {item.evidence_ids.length > 0 && (
                    <p className="recommendation-card__evidence">
                      Связанные записи · ID: {item.evidence_ids.join(", ")}
                    </p>
                  )}
                </article>
              </li>
            ))}
          </ul>

          <nav
            className="dashboard__meta recommendations-page__pagination"
            aria-label="Страницы рекомендаций"
          >
            <button
              className="dashboard__retry"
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
              className="dashboard__retry"
              type="button"
              disabled={page.offset + page.items.length >= page.total}
              onClick={() =>
                changeFilters({ offset: page.offset + page.limit })
              }
            >
              Далее
            </button>
          </nav>
        </section>
      )}
    </div>
  );
}
