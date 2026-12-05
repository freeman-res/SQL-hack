import { useCallback, useEffect, useMemo, useState } from "react";
import { useApi } from "../../api/useApi";
import { canEditFeature, getImageComparisonApi } from "../../api/features";
import { FEATURES_MOCK_MODE } from "../../api/imageAnalysis";
import { ServerImageComparison } from "../ServerFeatures";
import type {
  ComparisonJob,
  ComparisonResult,
  ImageComparisonApi,
  ImagePair,
} from "../../api/featureTypes";
import {
  pollFeatureJob,
  useFeatureAction,
  useFeatureData,
} from "../../api/useFeatureData";
import { useFeatureNavigation } from "../../api/featureNavigation";
import { ANALYSIS_STATUS_LABELS } from "../../api/imageAnalysis";
import FieldSearch from "../../components/FieldSearch";
import FeatureMap from "../../components/FeatureMap";
import {
  FeatureError,
  FeatureFieldHeader,
  FeatureLinks,
  FeatureNotice,
  FeatureReset,
  FeatureUnavailable,
} from "../../components/FeatureControls";
import { featureDate, featureMessage } from "../../utils/featureHelpers";
import {
  formatAnalyticsNumber,
  formatAnalyticsShare,
  formatNdviDifference,
} from "../../utils/analytics";
import "../../components/Features.css";

function ComparisonRun({
  pair,
  service,
  canWrite,
  initialResultId,
}: {
  pair: ImagePair;
  service: ImageComparisonApi;
  canWrite: boolean;
  initialResultId?: string;
}) {
  const [revision, setRevision] = useState(0);
  const [scenario, setScenario] =
    useState<ComparisonJob["demoScenario"]>("success");
  const [selected, setSelected] = useState<string | null>(null);
  const [pollError, setPollError] = useState("");

  const [live, setLive] = useState<{
    revision: number;
    job: ComparisonJob;
    result: ComparisonResult | null;
  } | null>(null);

  const action = useFeatureAction();

  const load = useCallback(
    async (signal: AbortSignal) => {
      void revision;

      const latest = await service.getLatest(pair.id, signal);

      const result = initialResultId
        ? await service.getResult(initialResultId, signal)
        : latest?.status === "completed"
          ? await service.getResult(latest.id, signal)
          : null;

      const job: ComparisonJob | null =
        initialResultId && result
          ? {
              id: result.id,
              pairId: pair.id,
              fieldId: pair.fieldId,
              status: "completed",
              createdAt: "",
              error: null,
              demoScenario: "success",
            }
          : latest;

      const saved = await service.getSaved(signal);

      return {
        job,
        result,
        saved: saved.filter((item) => item.pairId === pair.id),
      };
    },
    [service, pair.id, pair.fieldId, revision, initialResultId],
  );

  const resource = useFeatureData(load);
  const current = live?.revision === revision ? live : resource.data;
  const job = current?.job;
  const result = current?.result;
  const jobId = job?.id;
  const running = job?.status === "queued" || job?.status === "processing";

  useEffect(() => {
    if (!jobId || !running) return;

    const id: string = jobId;

    return pollFeatureJob({
      getStatus: (signal) => service.getStatus(id, signal),
      getResult: (signal) => service.getResult(id, signal),
      onUpdate: (next, saved) =>
        setLive({ revision, job: next, result: saved }),
      onError: (caught) => setPollError(featureMessage(caught)),
    });
  }, [service, jobId, running, revision]);

  const refresh = () => {
    setPollError("");
    setRevision((value) => value + 1);
  };

  const difference =
    result?.beforeNdvi != null && result.afterNdvi != null
      ? Number((result.afterNdvi - result.beforeNdvi).toFixed(3))
      : null;

  const feature = result?.features.find((item) => item.id === selected);

  return (
    <section className="features-panel">
      <h3>{pair.title}</h3>

      <div className="features-columns">
        {[pair.before, pair.after].map((image, index) => (
          <div key={`${index}:${image.id}`}>
            <h4>{index ? "После" : "До"}</h4>
            <p>{image.name}</p>
            <p>{featureDate(image.capturedOn)}</p>
            <p>
              Покрытие:{" "}
              {image.areaHa === null
                ? "—"
                : `${formatAnalyticsNumber(image.areaHa)} га`}
            </p>
            <FeatureLinks links={[{ kind: "image", id: image.id }]} />
          </div>
        ))}
      </div>

      {!pair.available && (
        <p className="features-notice" role="status">
          Анализ недоступен: {pair.reason}
        </p>
      )}

      {canWrite && (
        <div className="features-actions">
          <label>
            Сценарий обработки
            <select
              disabled={action.busy || running}
              value={scenario}
              onChange={(event) =>
                setScenario(event.target.value as ComparisonJob["demoScenario"])
              }
            >
              <option value="success">Успешное сравнение</option>
              <option value="failure">Ошибка</option>
              <option value="slow">Длительная обработка</option>
            </select>
          </label>

          <button
            className="features-button"
            type="button"
            disabled={
              !pair.available || action.busy || running || resource.loading
            }
            onClick={() =>
              void action.run(
                (signal) => service.start(pair.id, scenario, signal),
                (next) => {
                  setPollError("");
                  setSelected(null);
                  setLive({ revision, job: next, result: null });
                },
              )
            }
          >
            {action.busy ? "Отправляем…" : "Сравнить снимки"}
          </button>
        </div>
      )}

      <p role="status" aria-live="polite">
        {!pair.available
          ? "Анализ недоступен"
          : job
            ? ANALYSIS_STATUS_LABELS[job.status]
            : "Сравнение ещё не запускалось"}
      </p>

      {job?.error && <FeatureError text={job.error} />}

      <FeatureError
        text={action.error || pollError || resource.error}
        retry={refresh}
      />

      <button className="features-button" type="button" onClick={refresh}>
        Обновить состояние
      </button>

      {resource.loading && (
        <p role="status">Загружаем сохранённые сравнения…</p>
      )}

      {resource.data && resource.data.saved.length > 0 && (
        <label>
          Сохранённые результаты
          <select
            value={result?.id ?? ""}
            onChange={(event) => {
              const saved = resource.data?.saved.find(
                (item) => item.id === event.target.value,
              );

              if (saved) {
                setLive({
                  revision,
                  job: {
                    id: saved.id,
                    pairId: pair.id,
                    fieldId: pair.fieldId,
                    status: "completed",
                    createdAt: "",
                    error: null,
                    demoScenario: "success",
                  },
                  result: saved,
                });
              }
            }}
          >
            <option value="">Выберите результат</option>
            {resource.data.saved.map((item) => (
              <option value={item.id} key={item.id}>
                {item.id}
              </option>
            ))}
          </select>
        </label>
      )}

      {result && (
        <>
          <dl className="features-details">
            <div>
              <dt>NDVI до</dt>
              <dd>{formatAnalyticsNumber(result.beforeNdvi)}</dd>
            </div>
            <div>
              <dt>NDVI после</dt>
              <dd>{formatAnalyticsNumber(result.afterNdvi)}</dd>
            </div>
            <div>
              <dt>Разница NDVI</dt>
              <dd>{formatNdviDifference(difference)}</dd>
            </div>
            <div>
              <dt>Пригодных перекрывающихся пикселей</dt>
              <dd>{formatAnalyticsShare(result.validOverlapShare)}</dd>
            </div>
            <div>
              <dt>Площадь пересечения</dt>
              <dd>
                {result.overlapHa === null
                  ? "—"
                  : `${formatAnalyticsNumber(result.overlapHa)} га`}
              </dd>
            </div>
          </dl>

          <FeatureMap
            features={result.features}
            selected={selected}
            onSelect={setSelected}
            clip={result.intersection}
          />

          {feature && (
            <div>
              <h4>{feature.title}</h4>
              <FeatureLinks links={feature.links} />
            </div>
          )}

          <p className="features-muted">
            Показатели тестовые. Изменение NDVI не доказывает причину улучшения
            или ухудшения.
          </p>
        </>
      )}
    </section>
  );
}

function DemoImageComparisonPage({
  fieldId,
  demoOnly = false,
  initialPairId = "",
  initialResultId,
}: {
  fieldId?: number | null;
  demoOnly?: boolean;
  initialPairId?: string;
  initialResultId?: string;
}) {
  const api = useApi();
  const service = useMemo(() => getImageComparisonApi(api), [api]);
  const canWrite = canEditFeature(api, ["operator", "agronomist"]);
  const navigation = useFeatureNavigation();

  const [localField, setLocalField] = useState<number | null>(null);
  const currentField = fieldId === undefined ? localField : fieldId;
  const [scenario, setScenario] = useState("full");
  const [selectedPair, setSelectedPair] = useState(initialPairId);
  const [revision, setRevision] = useState(0);
  const action = useFeatureAction();

  const load = useCallback(
    (signal: AbortSignal) => {
      void revision;
      void currentField;

      return service.available && (demoOnly || currentField !== null)
        ? service.getPairs(scenario, signal)
        : Promise.resolve([]);
    },
    [service, currentField, demoOnly, scenario, revision],
  );

  const resource = useFeatureData(load);
  const pair =
    resource.data?.find((item) => item.id === selectedPair) ??
    resource.data?.[0];

  const refresh = () => setRevision((value) => value + 1);

  return (
    <div className="features">
      <FeatureFieldHeader fieldId={demoOnly ? null : currentField} />

      {!service.available ? (
        <FeatureUnavailable />
      ) : (
        <>
          <FeatureNotice />

          {!demoOnly && fieldId === undefined && (
            <FieldSearch
              value={localField}
              onChange={(id) => {
                setLocalField(id);
                setSelectedPair("");
              }}
              label="Поиск"
            />
          )}

          {!demoOnly && currentField === null ? (
            <div className="features-notice">
              <p>
                Выберите поле через поиск или откройте отдельный
                демонстрационный участок.
              </p>
              <button
                className="features-button"
                type="button"
                onClick={() =>
                  navigation.open({
                    kind: "comparison",
                    id: "demo:pair:improvement",
                  })
                }
              >
                Открыть тестовый участок
              </button>
            </div>
          ) : (
            <>
              <div className="features-actions">
                <label>
                  Набор пар
                  <select
                    value={scenario}
                    onChange={(event) => {
                      setScenario(event.target.value);
                      setSelectedPair("");
                    }}
                  >
                    <option value="full">Тестовые пары</option>
                    <option value="empty">Нет доступных пар</option>
                    <option value="failure">Ошибка загрузки</option>
                  </select>
                </label>

                <button
                  className="features-button"
                  type="button"
                  onClick={refresh}
                >
                  Обновить
                </button>
              </div>

              {resource.loading && <p role="status">Загружаем пары снимков…</p>}

              <FeatureError
                text={resource.error || action.error}
                retry={refresh}
              />

              {resource.data?.length === 0 && !resource.loading && (
                <p className="features-notice">Доступных пар снимков нет.</p>
              )}

              {resource.data && resource.data.length > 0 && (
                <label>
                  Пара снимков
                  <select
                    value={pair?.id ?? ""}
                    onChange={(event) => setSelectedPair(event.target.value)}
                  >
                    {resource.data.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                        {item.available ? "" : " · недоступна"}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {pair && (
                <ComparisonRun
                  key={`${currentField}:${pair.id}:${revision}`}
                  pair={pair}
                  service={service}
                  canWrite={canWrite}
                  initialResultId={
                    pair.id === initialPairId ? initialResultId : undefined
                  }
                />
              )}

              {canWrite && (
                <FeatureReset
                  disabled={action.busy}
                  onReset={() =>
                    void action.run((signal) => service.reset(signal), refresh)
                  }
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function ImageComparisonPage(props: {
  fieldId?: number | null;
  demoOnly?: boolean;
  initialPairId?: string;
  initialResultId?: string;
}) {
  return FEATURES_MOCK_MODE
    ? <DemoImageComparisonPage {...props} />
    : <ServerImageComparison fieldId={props.fieldId} />;
}
