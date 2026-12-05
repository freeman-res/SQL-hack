import { useApi } from "../../api/useApi";
import { useResource } from "../../api/useResource";
import type { ImageDeleteResult, References, Row } from "../../api/types";
import { display, fieldName } from "../../utils/formatters";
import FlightImages from "./FlightImages";
import "./FlightDetail.css";

interface FlightDetailProps {
  id: number;
  refs: References;
  revision: number;
  onChanged: () => void;
  onBack: () => void;
  onImage?: (id: number) => void;
  view?: "combined" | "details" | "images";
  onOpenImages?: () => void;
  onOpenDetails?: () => void;
}

const flightLabels: [string, string][] = [
  ["field_id", "Поле"],
  ["status", "Статус"],
  ["drone_code", "Дрон"],
  ["pilot_name", "Пилот"],
  ["started_at", "Начало (UTC)"],
  ["ended_at", "Конец (UTC)"],
  ["route_code", "Маршрут"],
];

function formatFlightDate(value: unknown): string {
  if (value == null || value === "") return "Нет данных";
  if (typeof value !== "string") return display(value);

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return display(value);

  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

export default function FlightDetail({
  id,
  refs,
  revision,
  onChanged,
  onBack,
  onImage,
  view = "combined",
  onOpenImages,
  onOpenDetails,
}: FlightDetailProps) {
  const api = useApi();

  const { data, error, loading } = useResource<Row>(`/flights/${id}`, revision);

  const currentData = data && data.id === id ? data : null;

  const canOperator = Boolean(
    api.write &&
    api.roles?.some((role) => ["operator", "admin"].includes(role)),
  );

  const imagesOnly = view === "images";

  const code = currentData
    ? display(currentData.code ?? `ID ${id}`)
    : `ID ${id}`;

  function renderValue(record: Row, key: string) {
    if (key === "field_id") return fieldName(refs, record[key]);

    if (key === "started_at" || key === "ended_at") {
      return formatFlightDate(record[key]);
    }

    return display(record[key]);
  }

  async function deleteImage(
    imageId: number,
    signal?: AbortSignal,
  ): Promise<ImageDeleteResult> {
    if (!canOperator) {
      throw new Error("Недостаточно прав для удаления снимка.");
    }

    if (!api.delete) {
      throw new Error("Удаление недоступно. Войдите в систему повторно.");
    }

    if (!Number.isSafeInteger(imageId) || imageId <= 0) {
      throw new Error("Некорректный идентификатор снимка.");
    }

    const result = await api.delete<ImageDeleteResult>(
      `/images/${imageId}`,
      signal,
    );

    if (
      !result ||
      result.deleted !== true ||
      result.image_id !== imageId ||
      typeof result.file_removed !== "boolean"
    ) {
      throw new Error(
        "Сервер не подтвердил удаление ожидаемым ответом. Обновите список снимков перед повторной попыткой.",
      );
    }

    return result;
  }

  return (
    <div className="flight-workspace">
      <div className="flight-selection">
        <span>Выбранный рейс · {code}</span>

        <button
          className="flight-button flight-button--secondary"
          type="button"
          onClick={onBack}
        >
          Выбрать другой рейс
        </button>
      </div>

      <section className="flight-record" aria-busy={loading}>
        <div className="flight-record__header">
          <div>
            {!imagesOnly && <p className="flight-record__eyebrow">Рейс</p>}

            <h2 className="flight-record__title">{code}</h2>
          </div>

          <div className="flight-record__controls">
            <span className="flight-record__id">ID {id}</span>

            <button
              className="flight-button flight-button--secondary"
              type="button"
              onClick={onChanged}
            >
              {imagesOnly ? "Обновить снимки" : "Обновить карточку"}
            </button>
          </div>
        </div>

        {loading && (
          <p className="flight-record__message" role="status">
            {imagesOnly ? "Загружаем снимки…" : "Загружаем сведения о рейсе…"}
          </p>
        )}

        {error && (
          <div className="flight-record__error" role="alert">
            <p>{error}</p>

            <button className="flight-button" type="button" onClick={onChanged}>
              Повторить попытку
            </button>
          </div>
        )}

        {!loading && !error && !currentData && (
          <p className="flight-record__message">
            Источник не вернул сведения о рейсе.
          </p>
        )}

        {!loading && !error && currentData && !imagesOnly && (
          <dl className="flight-record__grid">
            {flightLabels
              .filter(([key]) => key in currentData)
              .map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{renderValue(currentData, key)}</dd>
                </div>
              ))}
          </dl>
        )}

        {!loading &&
          !error &&
          currentData &&
          view === "details" &&
          onOpenImages && (
            <div className="flight-record__actions">
              <button
                className="flight-button"
                type="button"
                onClick={onOpenImages}
              >
                К снимкам рейса
              </button>
            </div>
          )}

        {view !== "details" && (
          <FlightImages
            key={id}
            data={currentData ?? { id }}
            id={id}
            canOperator={canOperator}
            loading={loading || Boolean(error) || !currentData}
            onBack={onBack}
            onChanged={onChanged}
            onImage={onImage}
            onDeleteImage={canOperator && api.delete ? deleteImage : undefined}
          />
        )}

        {imagesOnly && onOpenDetails && (
          <div className="flight-record__actions">
            <button
              className="flight-button flight-button--secondary"
              type="button"
              onClick={onOpenDetails}
            >
              Назад
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
