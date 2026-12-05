import { useEffect, useState } from "react";
import MetricCard from "../../components/MetricCard";
import FieldScopeFilters from "../../components/FieldScopeFilters";
import DateSliceInput from "../../components/DateSliceInput";
import { useApi } from "../../api/useApi";
import { DEFAULT_AS_OF, getDashboard } from "../../api/overview";
import type { DashboardResponse } from "../../api/types";
import "./DashboardPage.css";

type DashboardState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "success"; data: DashboardResponse };

type MetricKey = "fields" | "flights" | "observations" | "open_tasks";

const metrics: { key: MetricKey; label: string }[] = [
  { key: "fields", label: "Поля" },
  { key: "flights", label: "Полёты" },
  { key: "observations", label: "Наблюдения" },
  { key: "open_tasks", label: "Открытые поручения" },
];

const flightMetrics: {
  key: "completed_flights" | "cancelled_flights";
  label: string;
  dotClass: string;
}[] = [
  {
    key: "completed_flights",
    label: "Выполнено",
    dotClass: "dashboard__dot--completed",
  },
  {
    key: "cancelled_flights",
    label: "Отменено",
    dotClass: "dashboard__dot--cancelled",
  },
];

export default function DashboardPage() {
  const api = useApi();

  const [asOf, setAsOf] = useState(DEFAULT_AS_OF);
  const [farmId, setFarmId] = useState<number | null>(null);
  const [cropId, setCropId] = useState<number | null>(null);

  const [state, setState] = useState<DashboardState>({
    status: "loading",
  });

  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      setState({ status: "loading" });

      try {
        const data = await getDashboard(api, asOf, controller.signal, {
          farmId,
          cropId,
        });

        if (controller.signal.aborted) return;

        if (data == null) {
          setState({ status: "empty" });
          return;
        }

        setState({ status: "success", data });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;

        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Не удалось загрузить сводку.",
        });
      }
    }

    void loadDashboard();

    return () => controller.abort();
  }, [api, asOf, farmId, cropId, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  return (
    <div className="dashboard">
      <div className="dashboard__meta">
        <DateSliceInput
          key={asOf}
          value={asOf}
          onApply={(nextDate) => {
            if (nextDate !== asOf) {
              setState({ status: "loading" });
              setAsOf(nextDate);
            }
          }}
        />
      </div>

      <FieldScopeFilters
        farmId={farmId}
        cropId={cropId}
        onChange={(value) => {
          setState({ status: "loading" });
          setFarmId(value.farmId);
          setCropId(value.cropId);
        }}
        onReset={() => {
          setState({ status: "loading" });
          setFarmId(null);
          setCropId(null);
          handleRetry();
        }}
      />

      {state.status === "loading" && (
        <section
          className="dashboard dashboard__state"
          aria-label="Загрузка сводки"
          aria-busy="true"
        >
          <p role="status">Загружаем сводку…</p>
        </section>
      )}

      {state.status === "error" && (
        <section className="dashboard dashboard__state">
          <div role="alert">
            <h2 className="dashboard__section-title">
              Не удалось загрузить данные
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
            Данные сводки отсутствуют
          </h2>

          <p className="dashboard__muted">
            Источник не вернул данные для отображения.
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
          <section aria-labelledby="dashboard-metrics-title">
            <h2
              id="dashboard-metrics-title"
              className="dashboard__section-title"
            >
              Основные показатели
            </h2>

            <dl className="dashboard__metrics">
              {metrics.map((metric) => (
                <MetricCard
                  key={metric.key}
                  label={metric.label}
                  value={state.data[metric.key]}
                />
              ))}
            </dl>
          </section>

          <section
            className="dashboard__flights"
            aria-labelledby="dashboard-flights-title"
          >
            <h2
              id="dashboard-flights-title"
              className="dashboard__section-title"
            >
              Результаты полётов
            </h2>

            <p className="dashboard__muted">
              Количество выполненных и отменённых полётов на дату среза.
            </p>

            <dl className="dashboard__flight-stats">
              {flightMetrics.map((metric) => (
                <div className="dashboard__flight-stat" key={metric.key}>
                  <dt className="dashboard__flight-label">
                    <span
                      className={`dashboard__dot ${metric.dotClass}`}
                      aria-hidden="true"
                    />
                    {metric.label}
                  </dt>

                  <dd className="dashboard__flight-value">
                    {state.data[metric.key].toLocaleString("ru-RU")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
    </div>
  );
}
