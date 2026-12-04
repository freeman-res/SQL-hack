import { useEffect, useState } from "react";
import MetricCard from "../../components/MetricCard";
import { useApi } from "../../api/useApi";
import { DEFAULT_AS_OF, getDashboard } from "../../api/overview";
import type { DashboardResponse, Field, PaginatedResponse } from "../../api/types";
import "./DashboardPage.css";
import DateSliceInput from "./DateSliceInput";

type DashboardState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "success"; data: DashboardResponse; fields: Field[] };

type MetricKey = "fields" | "flights" | "observations" | "open_tasks";

const metrics: {
  key: MetricKey;
  label: string;
}[] = [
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

export default function DashboardPage({ onSelectField }: { onSelectField?: (fieldId: number) => void }) {
  const api = useApi();

  const [asOf, setAsOf] = useState(DEFAULT_AS_OF);
  const [farmId, setFarmId] = useState<number | undefined>();
  const [cropId, setCropId] = useState<number | undefined>();

  const [state, setState] = useState<DashboardState>({
    status: "loading",
  });

  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      setState({ status: "loading" });

      try {
        const [data, fieldPage] = await Promise.all([
          getDashboard(api, asOf, controller.signal, { farmId, cropId }),
          api.get<PaginatedResponse<Field>>("/fields?limit=100", controller.signal),
        ]);

        if (controller.signal.aborted) {
          return;
        }

        if (data == null) {
          setState({ status: "empty" });
          return;
        }

        setState({ status: "success", data, fields: fieldPage.items });
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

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

    return () => {
      controller.abort();
    };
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
        {state.status === "success" && <div className="dashboard__filters">
          <label>Хозяйство <select value={farmId ?? ""} onChange={event => {
            setFarmId(event.target.value ? Number(event.target.value) : undefined);
            setCropId(undefined);
          }}>
            <option value="">Все хозяйства</option>
            {[...new Map(state.fields.filter(field => field.farm_id !== null).map(field => [field.farm_id, field.farm_name])).entries()]
              .map(([id, name]) => <option key={id ?? ""} value={id ?? ""}>{name}</option>)}
          </select></label>
          <label>Культура <select value={cropId ?? ""} onChange={event => setCropId(event.target.value ? Number(event.target.value) : undefined)}>
            <option value="">Все культуры</option>
            {[...new Map(state.fields.filter(field => field.crop_id !== null && (farmId === undefined || field.farm_id === farmId))
              .map(field => [field.crop_id, field.crop_name])).entries()]
              .map(([id, name]) => <option key={id ?? ""} value={id ?? ""}>{name}</option>)}
          </select></label>
        </div>}
      </div>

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
          <section aria-label="Схема полей" className="dashboard__field-section">
            <h2 className="dashboard__section-title">Поля по хозяйствам</h2>
            <p className="dashboard__muted">Схематический список полей, не спутниковая карта.</p>
            <div className="dashboard__field-grid">
              {state.fields.filter(field => (farmId === undefined || field.farm_id === farmId)
                && (cropId === undefined || field.crop_id === cropId)).map(field => {
                const risk = state.data.risks.find(item => item.field_id === field.id);
                return <button type="button" className="dashboard__field" key={field.id}
                  onClick={() => onSelectField?.(field.id)} disabled={!onSelectField}>
                  <strong>{field.code} · {field.name}</strong>
                  <span>{field.farm_name ?? "Хозяйство неизвестно"} · {field.crop_name ?? "Культура неизвестна"}</span>
                  <span>Риск: {risk?.score ?? "Недостаточно данных"} · Покрытие: {risk ? Math.round(risk.coverage * 100) : 0}%</span>
                </button>;
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
