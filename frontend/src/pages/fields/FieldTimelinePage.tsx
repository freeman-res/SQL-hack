import { useCallback, useState } from "react";
import { getFieldTimeline } from "../../api/fields";
import { useApi } from "../../api/useApi";
import FieldResource from "./FieldResource";
import {
  fieldTimestamp,
  formatFieldDate,
  getEventLabel,
} from "./fieldFormatters";
import "./FieldsPage.css";

interface FieldTimelinePageProps {
  fieldId: number;
  onBack?: () => void;
}

export default function FieldTimelinePage({
  fieldId,
  onBack,
}: FieldTimelinePageProps) {
  const api = useApi();
  const [eventType, setEventType] = useState("");

  const loadTimeline = useCallback(
    (signal: AbortSignal) => getFieldTimeline(api, fieldId, signal),
    [api, fieldId],
  );

  return (
    <div className="fields-page">
      <FieldResource
        request={loadTimeline}
        loadingText="Загружаем события поля…"
        emptyText="Источник не вернул события выбранного поля."
      >
        {(items) => {
          const events = [...items].sort(
            (a, b) => fieldTimestamp(b.at) - fieldTimestamp(a.at),
          );

          const types = Array.from(
            new Set(events.map((event) => event.type)),
          ).sort((a, b) =>
            getEventLabel(a).localeCompare(getEventLabel(b), "ru"),
          );

          const activeType = types.includes(eventType) ? eventType : "";

          const filteredEvents = activeType
            ? events.filter((event) => event.type === activeType)
            : events;

          return (
            <section className="field-panel">
              <div className="field-tools">
                <h2 className="field-section-title">История событий</h2>

                <label className="field-filter">
                  Тип события
                  <select
                    value={activeType}
                    onChange={(event) => setEventType(event.target.value)}
                  >
                    <option value="">Все события</option>

                    {types.map((type) => (
                      <option key={type} value={type}>
                        {getEventLabel(type)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <ol className="field-timeline">
                {filteredEvents.map((event, index) => (
                  <li
                    className="field-timeline__item"
                    key={`${event.type}-${event.id}-${index}`}
                  >
                    <div
                      className="field-timeline__marker"
                      aria-hidden="true"
                    />

                    <div className="field-timeline__content">
                      <time
                        className="field-timeline__date"
                        dateTime={event.at}
                      >
                        {formatFieldDate(event.at, true)}
                      </time>

                      <h3 className="field-timeline__title">
                        {getEventLabel(event.type)}
                      </h3>

                      <p className="field-muted">Запись · ID {event.id}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        }}
      </FieldResource>

      {onBack && (
        <div>
          <button
            className="fields-button fields-button--secondary"
            type="button"
            onClick={onBack}
          >
            Назад
          </button>
        </div>
      )}
    </div>
  );
}
