import { useId, useRef, useState } from "react";
import type { Geometry, MapFeature } from "../api/featureTypes";
import { geometryPolygons } from "../utils/featureHelpers";
import "./Features.css";

export default function FeatureMap({
  features,
  selected,
  onSelect,
  clip,
}: {
  features: MapFeature[];
  selected: string | null;
  onSelect: (id: string) => void;
  clip?: Geometry | null;
}) {
  const id = useId();
  const [hidden, setHidden] = useState<string[]>([]);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });

  const drag = useRef<{
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const moved = useRef(false);

  const project = (() => {
    const points = features.flatMap((feature) =>
      feature.geometry ? geometryPolygons(feature.geometry).flat(2) : [],
    );

    if (points.length === 0) {
      return (x: number, y: number) => [400 + x * 0, 220 + y * 0];
    }

    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const scale = Math.min(
      700 / Math.max(maxX - minX, 1e-9),
      340 / Math.max(maxY - minY, 1e-9),
    );

    return (x: number, y: number) => [
      400 + (x - (minX + maxX) / 2) * scale,
      220 - (y - (minY + maxY) / 2) * scale,
    ];
  })();

  function path(geometry: Geometry): string {
    return geometryPolygons(geometry)
      .flatMap((polygon) =>
        polygon.map(
          (ring) =>
            ring
              .map(
                ([x, y], index) =>
                  `${index ? "L" : "M"}${project(x, y).join(" ")}`,
              )
              .join(" ") + " Z",
        ),
      )
      .join(" ");
  }

  function zoom(factor: number) {
    setView((old) => {
      const next = Math.max(0.5, Math.min(8, old.zoom * factor));
      const ratio = next / old.zoom;

      return {
        zoom: next,
        x: 400 - (400 - old.x) * ratio,
        y: 220 - (220 - old.y) * ratio,
      };
    });
  }

  const layers = [
    ...new Map(
      features.map((feature) => [
        feature.layer,
        {
          title:
            feature.layer === "boundary"
              ? "Граница поля"
              : feature.layer === "footprint"
                ? "Контуры снимков"
                : feature.layer === "zone"
                  ? "Подтверждённые зоны"
                  : feature.title,
          color: feature.color,
        },
      ]),
    ).entries(),
  ];

  return (
    <div className="features-map">
      <div className="features-actions">
        <button
          className="features-button"
          type="button"
          aria-label="Приблизить"
          onClick={() => zoom(1.3)}
        >
          +
        </button>
        <button
          className="features-button"
          type="button"
          aria-label="Отдалить"
          onClick={() => zoom(1 / 1.3)}
        >
          −
        </button>
        <button
          className="features-button"
          type="button"
          onClick={() => setView({ zoom: 1, x: 0, y: 0 })}
        >
          Исходный масштаб
        </button>
        <span>{view.zoom.toFixed(1)}×</span>
      </div>

      <div className="features-actions">
        {layers.map(([layer, info]) => (
          <label className="features-check" key={layer}>
            <input
              type="checkbox"
              checked={!hidden.includes(layer)}
              onChange={(event) =>
                setHidden((current) =>
                  event.target.checked
                    ? current.filter((item) => item !== layer)
                    : [...current, layer],
                )
              }
            />
            <span
              className="features-swatch"
              style={{ backgroundColor: info.color }}
            />
            {info.title}
          </label>
        ))}
      </div>

      <svg
        className="features-map__svg"
        viewBox="0 0 800 440"
        tabIndex={0}
        role="group"
        aria-label="Интерактивная демонстрационная карта. Перемещение стрелками, масштаб плюс и минус, Home — сброс."
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;

          if (
            [
              "ArrowLeft",
              "ArrowRight",
              "ArrowUp",
              "ArrowDown",
              "+",
              "=",
              "-",
              "Home",
            ].includes(event.key)
          ) {
            event.preventDefault();
          }

          if (event.key === "+" || event.key === "=") zoom(1.3);
          if (event.key === "-") zoom(1 / 1.3);

          if (event.key === "Home") {
            setView({ zoom: 1, x: 0, y: 0 });
          }

          const dx =
            event.key === "ArrowLeft"
              ? -20
              : event.key === "ArrowRight"
                ? 20
                : 0;

          const dy =
            event.key === "ArrowUp" ? -20 : event.key === "ArrowDown" ? 20 : 0;

          if (dx || dy) {
            setView((current) => ({
              ...current,
              x: current.x + dx,
              y: current.y + dy,
            }));
          }
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          moved.current = false;
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const current = drag.current;

          if (!current || !(event.buttons & 1)) return;

          const width = event.currentTarget.getBoundingClientRect().width;
          const dx = ((event.clientX - current.x) * 800) / Math.max(width, 1);
          const dy = ((event.clientY - current.y) * 800) / Math.max(width, 1);

          if (Math.abs(dx) + Math.abs(dy) > 2) {
            moved.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }

          setView((value) => ({
            ...value,
            x: value.x + dx,
            y: value.y + dy,
          }));

          drag.current = {
            ...current,
            x: event.clientX,
            y: event.clientY,
          };
        }}
        onPointerUp={(event) => {
          drag.current = null;

          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerLeave={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
            drag.current = null;
          }
        }}
      >
        <rect width="800" height="440" fill="#f0f4eb" />

        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {clip && (
            <defs>
              <clipPath id={`${id}-clip`}>
                <path d={path(clip)} clipRule="evenodd" fillRule="evenodd" />
              </clipPath>
            </defs>
          )}

          {features
            .filter(
              (feature) => feature.geometry && !hidden.includes(feature.layer),
            )
            .map((feature) => (
              <path
                key={feature.id}
                d={path(feature.geometry!)}
                fill={feature.color}
                fillOpacity={
                  ["boundary", "before", "after"].includes(feature.layer)
                    ? 0.06
                    : 0.38
                }
                fillRule="evenodd"
                stroke={selected === feature.id ? "#172e24" : feature.color}
                strokeWidth={selected === feature.id ? 4 : 2}
                vectorEffect="non-scaling-stroke"
                clipPath={feature.clip && clip ? `url(#${id}-clip)` : undefined}
                role="button"
                tabIndex={0}
                aria-label={feature.title}
                aria-pressed={selected === feature.id}
                onClick={() => {
                  if (!moved.current) onSelect(feature.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(feature.id);
                  }
                }}
              />
            ))}
        </g>
      </svg>

      <p className="features-muted">
        Синтетические GeoJSON-геометрии. Это не спутниковая подложка настоящего
        поля. Перемещайте схему мышью или стрелками.
      </p>

      <div className="features-actions">
        {features.map((feature) => (
          <button
            className={`features-button${
              selected === feature.id ? " features-button--selected" : ""
            }`}
            key={feature.id}
            type="button"
            aria-pressed={selected === feature.id}
            onClick={() => onSelect(feature.id)}
          >
            {feature.title}
            {feature.geometry ? "" : " · геопривязка не указана"}
          </button>
        ))}
      </div>
    </div>
  );
}
