import type { RiskFactor } from "../../api/types";
import "./RiskFactors.css";

interface RiskFactorsProps {
  factors: RiskFactor[];
}

function getFactorLabel(code: string): string {
  switch (code) {
    case "low_ndvi":
      return "Низкий NDVI";
    case "ndvi_drop":
      return "Снижение NDVI";
    case "issue_share":
      return "Доля проблем";
    case "overdue":
      return "Просроченные поручения";
    case "ground":
      return "Наземные наблюдения";
    default:
      return code;
  }
}

export default function RiskFactors({ factors }: RiskFactorsProps) {
  return (
    <details className="risk-factors">
      <summary className="risk-factors__summary">Факторы риска</summary>

      {factors.length === 0 ? (
        <p className="risk-factors__empty">Данные о факторах отсутствуют.</p>
      ) : (
        <ul className="risk-factors__list">
          {factors.map((factor) => (
            <li className="risk-factors__item" key={factor.code}>
              <h4 className="risk-factors__title">
                {getFactorLabel(factor.code)}
              </h4>

              <dl className="risk-factors__values">
                <div>
                  <dt>Значение</dt>
                  <dd>
                    {factor.value === null
                      ? "Нет данных"
                      : factor.value.toLocaleString("ru-RU")}
                  </dd>
                </div>

                <div>
                  <dt>Вес</dt>
                  <dd>{factor.weight.toLocaleString("ru-RU")}</dd>
                </div>
              </dl>

              <p className="risk-factors__reason">{factor.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
