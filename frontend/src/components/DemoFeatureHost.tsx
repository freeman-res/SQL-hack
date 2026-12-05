import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  FeatureNavigationContext,
  useFeatureNavigation,
} from "../api/featureNavigation";
import { useApi } from "../api/useApi";
import {
  canEditFeature,
  getImageComparisonApi,
  getTaskVerificationApi,
} from "../api/features";
import type { DemoTarget } from "../api/featureTypes";
import { useFeatureAction, useFeatureData } from "../api/useFeatureData";
import {
  FeatureError,
  FeatureLinks,
  FeatureNotice,
  FeatureReset,
} from "./FeatureControls";
import FieldMapPage from "../pages/fields/FieldMapPage";
import ImageComparisonPage from "../pages/analytics/ImageComparisonPage";
import IssueRecommendation from "../pages/observations/IssueRecommendation";
import TaskVerification from "../pages/tasks/TaskVerification";
import { featureDate } from "../utils/featureHelpers";
import { formatAnalyticsNumber } from "../utils/analytics";
import "./Features.css";

function DemoImageRecord({ id }: { id: string }) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);

  const load = useCallback(
    (signal: AbortSignal) => service.getImage(id, signal),
    [service, id],
  );

  const resource = useFeatureData(load);

  return (
    <div className="features">
      <h3>Демонстрационный снимок</h3>
      <FeatureNotice />

      {resource.loading && <p role="status">Загружаем тестовые сведения…</p>}
      <FeatureError text={resource.error} />

      {resource.data && (
        <dl className="features-details">
          <div>
            <dt>ID</dt>
            <dd>{resource.data.id}</dd>
          </div>
          <div>
            <dt>Имя</dt>
            <dd>{resource.data.name}</dd>
          </div>
          <div>
            <dt>Дата съёмки</dt>
            <dd>{featureDate(resource.data.capturedOn)}</dd>
          </div>
          <div>
            <dt>Рейс</dt>
            <dd>{resource.data.flightId}</dd>
          </div>
          <div>
            <dt>Покрытие</dt>
            <dd>
              {resource.data.areaHa === null
                ? "—"
                : `${formatAnalyticsNumber(resource.data.areaHa)} га`}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

function DemoObservationRecord({ id }: { id: string }) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);

  const load = useCallback(
    async (signal: AbortSignal) =>
      (await service.getIssues(signal)).find(
        (issue) => issue.observationId === id,
      ),
    [service, id],
  );

  const resource = useFeatureData(load);
  const issue = resource.data;

  return (
    <div className="features">
      <h3>Демонстрационное наблюдение</h3>
      <FeatureNotice />

      {resource.loading && <p role="status">Загружаем…</p>}
      <FeatureError text={resource.error} />

      {!resource.loading && !resource.error && !issue && (
        <p>Тестовая запись не найдена.</p>
      )}

      {issue && (
        <>
          <dl className="features-details">
            <div>
              <dt>ID</dt>
              <dd>{id}</dd>
            </div>
            <div>
              <dt>Поле</dt>
              <dd>{issue.fieldId}</dd>
            </div>
            <div>
              <dt>NDVI</dt>
              <dd>{formatAnalyticsNumber(issue.ndvi)}</dd>
            </div>
            <div>
              <dt>Площадь</dt>
              <dd>
                {issue.areaHa === null
                  ? "—"
                  : `${formatAnalyticsNumber(issue.areaHa)} га`}
              </dd>
            </div>
            <div>
              <dt>Тип</dt>
              <dd>{issue.type}</dd>
            </div>
          </dl>

          <FeatureLinks
            links={[
              { kind: "issue", id: issue.id },
              { kind: "image", id: issue.imageId },
              { kind: "field", id: issue.fieldId },
            ]}
          />
        </>
      )}
    </div>
  );
}

function DemoComparisonRecord({ id }: { id: string }) {
  const api = useApi();
  const service = useMemo(() => getImageComparisonApi(api), [api]);

  const load = useCallback(
    async (signal: AbortSignal) =>
      id.startsWith("demo:comparison:")
        ? await service.getResult(id, signal)
        : null,
    [service, id],
  );

  const resource = useFeatureData(load);

  if (resource.loading) {
    return <p role="status">Загружаем сравнение…</p>;
  }

  if (resource.error) return <FeatureError text={resource.error} />;

  return (
    <ImageComparisonPage
      demoOnly
      initialPairId={resource.data?.pairId ?? id}
      initialResultId={resource.data?.id}
    />
  );
}

function DemoRecord({ target }: { target: DemoTarget }) {
  switch (target.kind) {
    case "field":
      return <FieldMapPage fieldId={null} />;
    case "image":
      return <DemoImageRecord id={target.id} />;
    case "observation":
      return <DemoObservationRecord id={target.id} />;
    case "issue":
      return <IssueRecommendation issue={{ id: target.id }} />;
    case "task":
      return <TaskVerification task={{ id: target.id }} />;
    case "comparison":
      return <DemoComparisonRecord id={target.id} />;
  }
}

export function FeatureDemoEntry() {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);
  const navigation = useFeatureNavigation();
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("demo:problem:free");
  const action = useFeatureAction();

  const load = useCallback(
    (signal: AbortSignal) => {
      void revision;
      return service.available
        ? service.getIssues(signal)
        : Promise.resolve([]);
    },
    [service, revision],
  );

  const resource = useFeatureData(load);

  if (!service.available) return null;

  return (
    <section className="features-panel features">
      <h3>Отдельный демонстрационный сценарий</h3>
      <FeatureNotice />

      <FeatureError
        text={resource.error || action.error}
        retry={() => setRevision((value) => value + 1)}
      />

      <label>
        Тестовая проблема
        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          {resource.data?.map((issue) => (
            <option key={issue.id} value={issue.id}>
              {issue.id} · {issue.type}
            </option>
          ))}
        </select>
      </label>

      <div className="features-actions">
        <button
          className="features-button"
          type="button"
          disabled={!resource.data?.some((issue) => issue.id === selected)}
          onClick={() => navigation.open({ kind: "issue", id: selected })}
        >
          Открыть проблему
        </button>
        <button
          className="features-button"
          type="button"
          onClick={() =>
            navigation.open({ kind: "task", id: "demo:task:closed" })
          }
        >
          Закрытое поручение и история
        </button>
        <button
          className="features-button"
          type="button"
          onClick={() =>
            navigation.open({ kind: "task", id: "demo:task:no-sources" })
          }
        >
          Поручение без источников проверки
        </button>
      </div>

      {canEditFeature(api, ["agronomist"]) && (
        <FeatureReset
          disabled={action.busy}
          onReset={() =>
            void action.run(
              (signal) => service.reset(signal),
              () => setRevision((value) => value + 1),
            )
          }
        />
      )}
    </section>
  );
}

export default function DemoFeatureHost({ children }: { children: ReactNode }) {
  const [trail, setTrail] = useState<DemoTarget[]>([]);
  const dialog = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  const open = useCallback((target: DemoTarget) => {
    if (!target.id.startsWith("demo:")) return;
    setTrail((current) => [...current, target]);
  }, []);

  const context = useMemo(() => ({ open }), [open]);
  const target = trail[trail.length - 1];

  useEffect(() => {
    if (!trail.length) return;

    const previous = document.activeElement;
    const overflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    dialog.current?.focus();

    return () => {
      document.body.style.overflow = overflow;

      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, [trail.length]);

  return (
    <FeatureNavigationContext.Provider value={context}>
      <div className="features-host-content" inert={trail.length > 0}>
        {children}
      </div>

      {target && (
        <div className="features-backdrop">
          <div
            className="features-dialog"
            ref={dialog}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setTrail((current) => current.slice(0, -1));
              }

              if (event.key === "Tab") {
                const nodes = [
                  ...(dialog.current?.querySelectorAll<HTMLElement>(
                    'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
                  ) ?? []),
                ];

                const first = nodes[0];
                const last = nodes[nodes.length - 1];

                if (
                  event.shiftKey &&
                  (document.activeElement === first ||
                    document.activeElement === dialog.current)
                ) {
                  event.preventDefault();
                  last?.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="features-actions features-dialog__header">
              <h2 id={titleId}>Демонстрационная карточка</h2>
              <button
                className="features-button"
                type="button"
                onClick={() => setTrail((current) => current.slice(0, -1))}
              >
                Назад
              </button>
              <button
                className="features-button"
                type="button"
                onClick={() => setTrail([])}
              >
                Закрыть демонстрацию
              </button>
            </div>

            <DemoRecord
              key={`${trail.length}:${target.kind}:${target.id}`}
              target={target}
            />
          </div>
        </div>
      )}
    </FeatureNavigationContext.Provider>
  );
}
