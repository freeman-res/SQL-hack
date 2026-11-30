import { useId } from "react";
import type { NdviHistoryEntry } from "../../api/types";
import {
  fieldTimestamp,
  formatFieldDate,
  formatFieldNumber,
} from "./fieldFormatters";

interface NdviChartProps {
  items: NdviHistoryEntry[];
}

function isNdvi(value: number | null): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -1 &&
    value <= 1
  );
}

export default function NdviChart({ items }: NdviChartProps) {
  const titleId = useId();

  const rows = [...items]
    .filter((item) => Number.isFinite(fieldTimestamp(item.started_at)))
    .sort(
      (a, b) => fieldTimestamp(a.started_at) - fieldTimestamp(b.started_at),
    );

  if (rows.length === 0 || !rows.some((item) => isNdvi(item.mean_ndvi))) {
    return (
      <p className="field-muted">
        Числовых значений NDVI для построения графика нет.
      </p>
    );
  }

  const firstTime = fieldTimestamp(rows[0].started_at);
  const lastTime = fieldTimestamp(rows[rows.length - 1].started_at);

  function x(timestamp: number): number {
    if (firstTime === lastTime) {
      return 380;
    }

    return 60 + ((timestamp - firstTime) / (lastTime - firstTime)) * 640;
  }

  function y(value: number): number {
    return 24 + ((1 - value) / 2) * 216;
  }

  const commands: string[] = [];
  let connected = false;

  for (const row of rows) {
    if (!isNdvi(row.mean_ndvi)) {
      connected = false;
      continue;
    }

    commands.push(
      `${connected ? "L" : "M"} ${x(
        fieldTimestamp(row.started_at),
      )} ${y(row.mean_ndvi)}`,
    );

    connected = true;
  }

  const ticks = [-1, -0.5, 0, 0.5, 1];

  return (
    <div>
      <div className="ndvi-chart-scroll">
        <svg
          className="ndvi-chart"
          viewBox="0 0 720 280"
          role="img"
          aria-labelledby={titleId}
        >
          <title id={titleId}>
            История среднего NDVI. Точные значения приведены в таблице под
            графиком.
          </title>

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className="ndvi-chart__grid"
                x1={60}
                x2={700}
                y1={y(tick)}
                y2={y(tick)}
              />

              <text
                className="ndvi-chart__label"
                x={48}
                y={y(tick) + 4}
                textAnchor="end"
              >
                {tick.toLocaleString("ru-RU")}
              </text>
            </g>
          ))}

          <path className="ndvi-chart__line" d={commands.join(" ")} />

          {rows.map((row, index) =>
            isNdvi(row.mean_ndvi) ? (
              <circle
                className="ndvi-chart__point"
                key={`${row.flight_id}-${index}`}
                cx={x(fieldTimestamp(row.started_at))}
                cy={y(row.mean_ndvi)}
                r={4}
              >
                <title>
                  {row.flight_code}: {formatFieldDate(row.started_at, true)},
                  NDVI {formatFieldNumber(row.mean_ndvi)}
                </title>
              </circle>
            ) : null,
          )}

          {firstTime === lastTime ? (
            <text
              className="ndvi-chart__label"
              x={380}
              y={266}
              textAnchor="middle"
            >
              {formatFieldDate(rows[0].started_at)}
            </text>
          ) : (
            <>
              <text
                className="ndvi-chart__label"
                x={60}
                y={266}
                textAnchor="start"
              >
                {formatFieldDate(rows[0].started_at)}
              </text>

              <text
                className="ndvi-chart__label"
                x={700}
                y={266}
                textAnchor="end"
              >
                {formatFieldDate(rows[rows.length - 1].started_at)}
              </text>
            </>
          )}
        </svg>
      </div>

      <p className="field-muted">
        Точки показывают измерения. Линия соединяет соседние известные значения;
        пропуски не заменяются нулём.
      </p>
    </div>
  );
}
