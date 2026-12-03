import { useEffect, useState } from "react";
import { useApi } from "../../api/useApi";
import { DEFAULT_AS_OF, getDashboard } from "../../api/overview";
import type { DashboardResponse } from "../../api/types";
import DateSliceInput from "../../components/DateSliceInput";
import RiskFactors from "./RiskFactors";
import "./DashboardPage.css";
import "./RisksPage.css";

type RisksState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "success"; data: DashboardResponse };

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

export default function RisksPage() {
  const api = useApi();

  const [asOf, setAsOf] = useState(DEFAULT_AS_OF);

  const [state, setState] = useState<RisksState>({
    status: "loading",
  });

  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRisks() {
      setState({ status: "loading" });

      try {
        const data = await getDashboard(api, asOf, controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        if (data == null || data.risks.length === 0) {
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
              : "Не удалось загрузить оценки риска.",
        });
      }
    }

    void loadRisks();

    return () => {
      controller.abort();
    };
  }, [api, asOf, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function handleApplyDate(nextDate: string) {
    if (nextDate !== asOf) {
      setState({ status: "loading" });
      setAsOf(nextDate);
    }
  }

  return (
    <div className="dashboard">
      <div className="dashboard__meta">
        <DateSliceInput key={asOf} value={asOf} onApply={handleApplyDate} />
      </div>

      {state.status === "loading" && (
        <section
          className="dashboard dashboard__state"
          aria-label="Загрузка оценок риска"
          aria-busy="true"
        >
          <p role="status">Загружаем оценки риска…</p>
        </section>
      )}

      {state.status === "error" && (
        <section className="dashboard dashboard__state">
          <div role="alert">
            <h2 className="dashboard__section-title">
              Не удалось загрузить риски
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
          <h2 className="dashboard__section-title">Оценки риска отсутствуют</h2>

          <p className="dashboard__muted">
            Источник не вернул оценки риска для выбранного среза.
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
          <section aria-labelledby="risks-fields-title">
            <h2 id="risks-fields-title" className="dashboard__section-title">
              Оценки по полям
            </h2>

            <div className="risks-grid">
              {state.data.risks.map((risk) => (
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
          </section>
        </>
      )}
    </div>
  );
}
