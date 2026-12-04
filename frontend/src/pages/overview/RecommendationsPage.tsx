import { useEffect, useState } from "react";
import { useApi } from "../../api/useApi";
import { DEFAULT_AS_OF, getRecommendations } from "../../api/overview";
import type { RecommendationsResponse } from "../../api/types";
import DateSliceInput from "./DateSliceInput";
import "./DashboardPage.css";
import "./RecommendationsPage.css";

type RecommendationsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "success"; data: RecommendationsResponse };

export default function RecommendationsPage() {
  const api = useApi();

  const [offset, setOffset] = useState(0);
  const [asOf, setAsOf] = useState(DEFAULT_AS_OF);
  const [fieldId, setFieldId] = useState('');
  const [rule, setRule] = useState('');

  const [state, setState] = useState<RecommendationsState>({
    status: "loading",
  });

  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRecommendations() {
      setState({ status: "loading" });

      try {
        const data = await getRecommendations(api, asOf, controller.signal, offset, {
          fieldId: fieldId ? Number(fieldId) : undefined, rule,
        });

        if (controller.signal.aborted) {
          return;
        }

        if (data && offset > 0 && offset >= data.total) {
          setOffset(Math.max(0, Math.ceil(data.total / 20) - 1) * 20);
          return;
        }

        if (data == null || data.items.length === 0) {
          setState({ status: "empty" });
          return;
        }

        setState({ status: "success", data });
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Не удалось загрузить рекомендации.",
        });
      }
    }

    void loadRecommendations();

    return () => {
      controller.abort();
    };
  }, [api, asOf, offset, fieldId, rule, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function handleApplyDate(nextDate: string) {
    if (nextDate !== asOf) {
      setState({ status: "loading" });
      setOffset(0);
      setAsOf(nextDate);
    }
  }

  return (
    <div className="dashboard">
      <div className="dashboard__meta">
        <DateSliceInput key={asOf} value={asOf} onApply={handleApplyDate} />
        <label>Поле (ID) <input type="number" min="1" step="1" value={fieldId}
          onChange={event => { setFieldId(event.target.value); setOffset(0); }} /></label>
        <label>Причина <select value={rule} onChange={event => { setRule(event.target.value); setOffset(0); }}>
          <option value="">Все рекомендации</option>
          <option value="review_risk">Высокий риск</option>
          <option value="stale_flight">Давний рейс</option>
          <option value="retake">Пересъёмка</option>
          <option value="overdue">Просрочено</option>
          <option value="issue_without_task">Проблема без поручения</option>
          <option value="water_stress">Недостаток влаги</option>
          <option value="leaf_damage">Повреждение листьев</option>
        </select></label>
      </div>

      {state.status === "loading" && (
        <section
          className="dashboard dashboard__state"
          aria-label="Загрузка рекомендаций"
          aria-busy="true"
        >
          <p role="status">Загружаем рекомендации…</p>
        </section>
      )}

      {state.status === "error" && (
        <section className="dashboard dashboard__state">
          <div role="alert">
            <h2 className="dashboard__section-title">
              Не удалось загрузить рекомендации
            </h2>

            <p className="dashboard__muted">{state.message}</p>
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

      {state.status === "empty" && (
        <section className="dashboard dashboard__state">
          <h2 className="dashboard__section-title">
            Рекомендаций для отображения нет
          </h2>

          <p className="dashboard__muted">
            Источник не вернул рекомендации для выбранного среза.
          </p>

          <button
            className="dashboard__retry"
            type="button"
            onClick={handleRetry}
          >
            Загрузить повторно
          </button>
        </section>
      )}

      {state.status === "success" && (
        <>
          <section aria-labelledby="recommendations-list-title">
            <h2
              id="recommendations-list-title"
              className="dashboard__section-title"
            >
              Рекомендуемые действия
            </h2>

            <ul className="recommendations-list">
              {state.data.items.map((item, index) => (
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

                    <h3 className="recommendation-card__title">
                      {item.action}
                    </h3>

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
            <nav className="dashboard__meta" aria-label="Страницы рекомендаций">
              <button className="dashboard__retry" type="button"
                disabled={state.data.offset === 0}
                onClick={() => { setState({ status: "loading" }); setOffset(Math.max(0, state.data.offset - state.data.limit)); }}>
                Назад
              </button>
              <span>{state.data.offset + 1}–{state.data.offset + state.data.items.length} из {state.data.total}</span>
              <button className="dashboard__retry" type="button"
                disabled={state.data.offset + state.data.items.length >= state.data.total}
                onClick={() => { setState({ status: "loading" }); setOffset(state.data.offset + state.data.limit); }}>
                Далее
              </button>
            </nav>
          </section>
        </>
      )}
    </div>
  );
}
