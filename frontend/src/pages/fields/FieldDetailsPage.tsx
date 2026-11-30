import { useCallback } from "react";
import { getField } from "../../api/fields";
import { useApi } from "../../api/useApi";
import FieldResource from "./FieldResource";
import { formatFieldNumber } from "./fieldFormatters";
import "./FieldsPage.css";

interface FieldDetailsPageProps {
  fieldId: number;
  onOpenNdvi: () => void;
  onOpenEvents: () => void;
}

export default function FieldDetailsPage({
  fieldId,
  onOpenNdvi,
  onOpenEvents,
}: FieldDetailsPageProps) {
  const api = useApi();

  const loadField = useCallback(
    (signal: AbortSignal) => getField(api, fieldId, signal),
    [api, fieldId],
  );

  return (
    <FieldResource
      request={loadField}
      loadingText="Загружаем карточку поля…"
      emptyText="Источник не вернул карточку выбранного поля."
    >
      {(field) => {
        const details = [
          {
            label: "Хозяйство",
            value: field.farm_name ?? "Нет данных",
          },
          {
            label: "Культура",
            value: field.crop_name ?? "Нет данных",
          },
          {
            label: "Площадь",
            value:
              field.area_ha === null
                ? "Нет данных"
                : `${formatFieldNumber(field.area_ha)} га`,
          },
        ];

        return (
          <article className="field-details">
            <div className="field-details__header">
              <div>
                <p className="field-details__code">{field.code}</p>

                <h2 className="field-details__title">{field.name}</h2>
              </div>

              <span className="field-details__id">ID {field.id}</span>
            </div>

            <dl className="field-details__grid">
              {details.map((item) => (
                <div className="field-details__item" key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>

            <div className="field-actions">
              <button
                className="fields-button"
                type="button"
                onClick={onOpenNdvi}
              >
                История NDVI
              </button>

              <button
                className="fields-button fields-button--secondary"
                type="button"
                onClick={onOpenEvents}
              >
                События поля
              </button>
            </div>
          </article>
        );
      }}
    </FieldResource>
  );
}
