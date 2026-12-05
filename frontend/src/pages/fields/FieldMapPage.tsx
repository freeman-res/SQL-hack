import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../../api/useApi";
import { canEditFeature, getFieldMapApi } from "../../api/features";
import { FEATURES_MOCK_MODE } from "../../api/imageAnalysis";
import { ServerFieldMap } from "../ServerFeatures";
import type {
  FieldMapApi,
  Geometry,
  MapFeature,
  Period,
} from "../../api/featureTypes";
import { useFeatureAction, useFeatureData } from "../../api/useFeatureData";
import FeatureMap from "../../components/FeatureMap";
import {
  FeatureError,
  FeatureFieldHeader,
  FeatureLinks,
  FeatureNotice,
  FeaturePeriod,
  FeatureReset,
  FeatureUnavailable,
} from "../../components/FeatureControls";
import {
  featureDate,
  featureMessage,
  parseFeatureGeoJSON,
} from "../../utils/featureHelpers";
import { formatAnalyticsNumber } from "../../utils/analytics";
import "../../components/Features.css";

function BoundaryEditor({
  initial,
  service,
  onDone,
  onCancel,
}: {
  initial: Geometry | null;
  service: FieldMapApi;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(
    initial ? JSON.stringify(initial, null, 2) : "",
  );
  const [source, setSource] = useState("");
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const reading = useRef(0);
  const action = useFeatureAction();

  useEffect(
    () => () => {
      reading.current++;
    },
    [],
  );

  function preview() {
    try {
      setGeometry(parseFeatureGeoJSON(text));
      setError("");
      setConfirmed(false);
    } catch (caught: unknown) {
      setGeometry(null);
      setError(featureMessage(caught));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!geometry) {
      setError(
        "Сначала проверьте GeoJSON и откройте предварительный просмотр.",
      );
      return;
    }

    void action.run(
      (signal) => service.saveBoundary(geometry, source, confirmed, signal),
      onDone,
    );
  }

  const features: MapFeature[] = geometry
    ? [
        {
          id: "preview",
          layer: "boundary",
          title: "Предварительная граница",
          color: "#306b54",
          geometry,
          areaHa: null,
          ndvi: null,
          date: null,
          links: [],
        },
      ]
    : [];

  return (
    <form className="features-form" onSubmit={submit}>
      <h3>Демонстрационная граница</h3>

      <fieldset disabled={action.busy}>
        <label>
          GeoJSON-файл
          <input
            type="file"
            accept=".geojson,.json,application/geo+json,application/json"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";

              if (!file) return;

              if (file.size > 1024 * 1024) {
                setError("Размер GeoJSON не должен превышать 1 МиБ.");
                return;
              }

              const ticket = ++reading.current;

              try {
                const value = await file.text();

                if (ticket === reading.current) {
                  setText(value);
                  setGeometry(null);
                  setConfirmed(false);
                  setError("");
                }
              } catch (caught: unknown) {
                if (ticket === reading.current) {
                  setError(featureMessage(caught));
                }
              }
            }}
          />
        </label>

        <label>
          GeoJSON Polygon, MultiPolygon или Feature
          <textarea
            value={text}
            maxLength={1048576}
            onChange={(event) => {
              setText(event.target.value);
              setGeometry(null);
              setConfirmed(false);
            }}
          />
        </label>

        <label>
          Источник границы
          <input
            required
            maxLength={120}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="Например: тестовый GeoJSON"
          />
        </label>
      </fieldset>

      <button
        className="features-button"
        type="button"
        disabled={action.busy}
        onClick={preview}
      >
        Проверить и показать
      </button>

      <FeatureError text={error || action.error} />

      {geometry && (
        <>
          <FeatureMap
            features={features}
            selected={selected}
            onSelect={setSelected}
          />
          <p className="features-muted">
            Выполнена базовая структурная проверка. Самопересечения, взаимное
            расположение колец и полная топология требуют проверки backend.
          </p>
        </>
      )}

      <label className="features-check">
        <input
          type="checkbox"
          required
          disabled={action.busy}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        Подтверждаю сохранение только тестовой границы
      </label>

      <div className="features-actions">
        <button
          className="features-button"
          type="submit"
          disabled={action.busy || !geometry}
        >
          {action.busy ? "Сохраняем…" : "Сохранить тестовую границу"}
        </button>
        <button
          className="features-button"
          type="button"
          disabled={action.busy}
          onClick={onCancel}
        >
          Отмена
        </button>
      </div>
    </form>
  );
}

function DemoFieldMapPage({ fieldId }: { fieldId: number | null }) {
  const api = useApi();
  const service = useMemo(() => getFieldMapApi(api), [api]);
  const canEdit = canEditFeature(api, ["agronomist"]);

  const [period, setPeriod] = useState<Period>({ from: "", to: "" });
  const [scenario, setScenario] = useState("full");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const action = useFeatureAction();

  const load = useCallback(
    (signal: AbortSignal) => {
      void revision;
      return service.available
        ? service.getMap(period, scenario, signal)
        : Promise.resolve(null);
    },
    [service, period, scenario, revision],
  );

  const resource = useFeatureData(load);
  const data = resource.data;
  const feature = data?.features.find((item) => item.id === selected);
  const refresh = () => setRevision((value) => value + 1);

  return (
    <div className="features">
      <FeatureFieldHeader fieldId={fieldId} />

      {!service.available ? (
        <FeatureUnavailable />
      ) : (
        <>
          <FeatureNotice />

          <FeaturePeriod
            key={`${period.from}:${period.to}`}
            value={period}
            onApply={(value) => {
              setPeriod(value);
              setSelected(null);
            }}
          />

          <div className="features-actions">
            <label>
              Тестовый сценарий
              <select
                value={scenario}
                onChange={(event) => {
                  setScenario(event.target.value);
                  setSelected(null);
                }}
              >
                <option value="full">Граница, снимки и зоны</option>
                <option value="boundary_only">Граница без снимков</option>
                <option value="ungeoreferenced">Снимки без геопривязки</option>
                <option value="none">Нет географических данных</option>
                <option value="failure">Ошибка загрузки карты</option>
              </select>
            </label>

            <button className="features-button" type="button" onClick={refresh}>
              Обновить
            </button>
          </div>

          {resource.loading && <p role="status">Загружаем карту…</p>}
          <FeatureError text={resource.error} retry={refresh} />
          <FeatureError text={action.error} />

          {data && (
            <>
              <h3>
                {data.name} · {data.code}
              </h3>
              <p className="features-muted">Источник границы: {data.source}</p>

              {data.message && (
                <p className="features-notice" role="status">
                  {data.message}
                </p>
              )}

              {data.features.length > 0 && (
                <FeatureMap
                  features={data.features}
                  selected={selected}
                  onSelect={setSelected}
                />
              )}

              {feature && (
                <section className="features-panel">
                  <h3>{feature.title}</h3>

                  <dl className="features-details">
                    <div>
                      <dt>ID</dt>
                      <dd>{feature.id}</dd>
                    </div>
                    <div>
                      <dt>Дата</dt>
                      <dd>{featureDate(feature.date)}</dd>
                    </div>
                    <div>
                      <dt>Площадь</dt>
                      <dd>
                        {feature.areaHa === null
                          ? "—"
                          : `${formatAnalyticsNumber(feature.areaHa)} га`}
                      </dd>
                    </div>
                    <div>
                      <dt>Средний NDVI</dt>
                      <dd>{formatAnalyticsNumber(feature.ndvi)}</dd>
                    </div>
                    {feature.issueType && (
                      <div>
                        <dt>Подтверждённый тестовый тип</dt>
                        <dd>{feature.issueType}</dd>
                      </div>
                    )}
                  </dl>

                  <FeatureLinks links={feature.links} />
                </section>
              )}

              {canEdit && !editing && (
                <button
                  className="features-button"
                  type="button"
                  onClick={() => setEditing(true)}
                >
                  {data.features.some((item) => item.layer === "boundary")
                    ? "Изменить границу"
                    : "Добавить границу"}
                </button>
              )}

              {canEdit && editing && (
                <BoundaryEditor
                  initial={
                    data.features.find((item) => item.layer === "boundary")
                      ?.geometry ?? null
                  }
                  service={service}
                  onCancel={() => setEditing(false)}
                  onDone={() => {
                    setEditing(false);
                    setScenario("full");
                    refresh();
                  }}
                />
              )}
            </>
          )}

          {canEdit && (
            <FeatureReset
              disabled={action.busy}
              onReset={() =>
                void action.run((signal) => service.reset(signal), refresh)
              }
            />
          )}
        </>
      )}
    </div>
  );
}

export default function FieldMapPage({ fieldId }: { fieldId: number | null }) {
  return FEATURES_MOCK_MODE
    ? <DemoFieldMapPage fieldId={fieldId} />
    : <ServerFieldMap fieldId={fieldId} />;
}
