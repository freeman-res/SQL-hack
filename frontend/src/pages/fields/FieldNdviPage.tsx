import { useCallback, useState } from "react";
import { getNdviHistory } from "../../api/fields";
import { DEFAULT_AS_OF } from "../../api/overview";
import { useApi } from "../../api/useApi";
import DateSliceInput from "../../components/DateSliceInput";
import FieldResource from "./FieldResource";
import NdviChart from "./NdviChart";
import {
  fieldTimestamp,
  formatFieldDate,
  formatFieldNumber,
} from "./fieldFormatters";
import "./FieldsPage.css";

interface FieldNdviPageProps {
  fieldId: number;
  onBack?: () => void;
}

export default function FieldNdviPage({ fieldId, onBack }: FieldNdviPageProps) {
  const api = useApi();
  const [asOf, setAsOf] = useState(DEFAULT_AS_OF);

  const loadHistory = useCallback(
    (signal: AbortSignal) => getNdviHistory(api, fieldId, asOf, signal),
    [api, fieldId, asOf],
  );

  return (
    <div className="fields-page">
      <DateSliceInput key={asOf} value={asOf} onApply={setAsOf} />

      <FieldResource
        key={`${fieldId}-${asOf}`}
        request={loadHistory}
        loadingText="Загружаем историю NDVI…"
        emptyText="Для выбранного поля и даты источник не вернул измерения."
      >
        {(items) => {
          const rows = [...items].sort(
            (a, b) =>
              fieldTimestamp(a.started_at) - fieldTimestamp(b.started_at),
          );

          return (
            <div className="fields-page">
              <section className="field-panel">
                <h2 className="field-section-title">Динамика среднего NDVI</h2>

                <NdviChart items={rows} />
              </section>

              <div className="fields-table-wrapper">
                <table className="fields-table">
                  <caption className="fields-table__caption">
                    Измерения по полётам
                  </caption>

                  <thead>
                    <tr>
                      <th scope="col">Полёт</th>
                      <th scope="col">Дата и время</th>
                      <th scope="col">Средний NDVI</th>
                      <th scope="col">Порог</th>
                      <th scope="col">Валидных измерений</th>
                    </tr>
                  </thead>

                  <tbody>
                    {rows.map((item, index) => (
                      <tr key={`${item.flight_id}-${index}`}>
                        <td>{item.flight_code}</td>

                        <td>
                          <time dateTime={item.started_at}>
                            {formatFieldDate(item.started_at, true)}
                          </time>
                        </td>

                        <td className="fields-table__number">
                          {formatFieldNumber(item.mean_ndvi)}
                        </td>

                        <td className="fields-table__number">
                          {formatFieldNumber(item.threshold)}
                        </td>

                        <td className="fields-table__number">
                          {formatFieldNumber(item.valid_count)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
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
