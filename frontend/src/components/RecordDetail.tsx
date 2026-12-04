import type { ReactNode } from "react";
import type { References, Row } from "../api/types";
import { useResource } from "../api/useResource";
import { display, fieldName } from "../utils/formatters";
import "./RecordDetail.css";

const detailLabels: Record<string, string> = {
  code: "Код",
  field_id: "Поле",
  action: "Действие",
  status: "Статус",
  priority: "Приоритет",
  due_date: "Срок",
  created_by: "Автор",
  created_at: "Создано",
  closed_on: "Закрыто",
  result: "Результат",
  drone_code: "Дрон",
  pilot_name: "Пилот",
  started_at: "Начало (UTC)",
  ended_at: "Конец (UTC)",
  route_code: "Маршрут",
  flight_code: "Рейс",
  fragment_code: "Фрагмент",
  ndvi: "NDVI",
  area_ha: "Площадь, га",
  quality: "Качество",
  control_priority: "Контроль",
  file_path: "Путь снимка",
};

interface RecordDetailProps {
  kind: "tasks" | "flights" | "observations";
  id: number;
  refs: References;
  revision: number;
  onChanged: () => void;
  onBack: () => void;
  children: (data: Row) => ReactNode;
  showDetails?: boolean;
  title?: string;
  backLabel?: string;
  refreshLabel?: string;
  variant?: "default" | "card";
}

export default function RecordDetail({
  kind,
  id,
  refs,
  revision,
  onChanged,
  onBack,
  children,
  showDetails = true,
  title = "Карточка",
  backLabel = "К списку",
  refreshLabel = "Обновить карточку",
  variant = "default",
}: RecordDetailProps) {
  const { data, error, loading } = useResource<Row>(`/${kind}/${id}`, revision);

  const cardView = variant === "card";

  const details = data && showDetails && (
    <dl className={cardView ? "record-detail__grid" : "ops-details"}>
      {Object.entries(detailLabels)
        .filter(([key]) => key in data)
        .map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>

            <dd>
              {key === "field_id"
                ? fieldName(refs, data[key])
                : display(data[key])}
            </dd>
          </div>
        ))}
    </dl>
  );

  if (cardView) {
    return (
      <section className="record-detail" aria-busy={loading}>
        <div className="record-detail__header">
          <h2 className="record-detail__title">
            {title} {display(data?.code ?? `№${id}`)}
          </h2>

          <button
            className="record-detail__button"
            type="button"
            onClick={onChanged}
          >
            {refreshLabel}
          </button>
        </div>

        {loading && (
          <p className="record-detail__message" role="status">
            Загрузка карточки…
          </p>
        )}

        {error && (
          <p className="record-detail__error" role="alert">
            {error}
          </p>
        )}

        {!loading && !error && !data && (
          <p className="record-detail__message">
            Источник не вернул сведения о записи.
          </p>
        )}

        {!loading && !error && data && (
          <>
            {details}

            <div className="record-detail__content">{children(data)}</div>
          </>
        )}

        <div className="record-detail__footer">
          <button
            className="record-detail__button"
            type="button"
            onClick={onBack}
          >
            {backLabel}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="ops-panel">
      <div className="ops-toolbar">
        <button type="button" onClick={onBack}>
          {backLabel}
        </button>

        <button type="button" onClick={onChanged}>
          {refreshLabel}
        </button>
      </div>

      {loading && <p role="status">Загрузка карточки…</p>}
      {error && <p role="alert">{error}</p>}

      {data && (
        <>
          <h2>
            {title} {display(data.code ?? `№${id}`)}
          </h2>

          {details}
          {children(data)}
        </>
      )}
    </section>
  );
}
