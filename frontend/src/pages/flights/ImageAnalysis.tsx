import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../../api/useApi";
import type { ImageRecord } from "../../api/types";
import { formatImageSize, imageFileName } from "../../api/flightImages";
import {
  ANALYSIS_STATUS_LABELS,
  canManageImageAnalysis,
  getImageAnalysisApi,
} from "../../api/imageAnalysis";
import type {
  AnalysisImage,
  AnalysisMetadata,
  AnalysisObservation,
  ChannelProfile,
  DemoAnalysisScenario,
  ImageAnalysisApi,
  ImageAnalysisJob,
  ImageAnalysisResult,
} from "../../api/imageAnalysis";
import { pollFeatureJob } from "../../api/useFeatureData";
import { useFeatureNavigation } from "../../api/featureNavigation";
import { demoProblemId } from "../../api/features";
import { FEATURES_MOCK_MODE } from "../../api/imageAnalysis";
import { ServerImageAnalysis } from "../ServerFeatures";
import {
  formatAnalyticsNumber,
  formatAnalyticsShare,
} from "../../utils/analytics";
import "./ImageAnalysis.css";

interface ImageAnalysisProps {
  image: ImageRecord;
  flightId: number;
  fieldId: number | null;
  fieldName: string | null;
  formatDateTime: (value: unknown) => string;
  onClose: () => void;
}

interface Snapshot {
  revision: number;
  metadata: AnalysisMetadata;
  profiles: ChannelProfile[];
  job: ImageAnalysisJob | null;
  result: ImageAnalysisResult | null;
  observations: AnalysisObservation[];
}

function message(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Не удалось выполнить действие.";
}

function yesNo(value: boolean | null): string {
  return value === null ? "Неизвестно" : value ? "Да" : "Нет";
}

function ImageMetadata({
  image,
  formatDateTime,
}: {
  image: AnalysisImage;
  formatDateTime: (value: unknown) => string;
}) {
  return (
    <dl className="image-analysis__metadata">
      <div>
        <dt>ID снимка</dt>
        <dd>{image.image_id ?? image.id}</dd>
      </div>

      <div>
        <dt>Рейс</dt>
        <dd>{image.flight_id ?? "—"}</dd>
      </div>

      <div>
        <dt>Поле</dt>
        <dd>{image.field_name ?? image.field_id ?? "—"}</dd>
      </div>

      <div>
        <dt>Имя файла</dt>
        <dd>{image.name}</dd>
      </div>

      <div>
        <dt>Размер</dt>
        <dd>
          {image.size_bytes === null ? "—" : formatImageSize(image.size_bytes)}
        </dd>
      </div>

      <div>
        <dt>Тип</dt>
        <dd>{image.content_type ?? "—"}</dd>
      </div>

      <div>
        <dt>Дата и время съёмки</dt>
        <dd>{formatDateTime(image.captured_at)}</dd>
      </div>

      <div>
        <dt>Дата и время загрузки</dt>
        <dd>{formatDateTime(image.uploaded_at)}</dd>
      </div>
    </dl>
  );
}

function AnalysisWorkspace({
  source,
  service,
  canWrite,
  formatDateTime,
}: {
  source: AnalysisImage;
  service: ImageAnalysisApi;
  canWrite: boolean;
  formatDateTime: (value: unknown) => string;
}) {
  const featureNavigation = useFeatureNavigation();
  const generatedId = useId();
  const isDemo = service.mode === "mock";

  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  const [loadError, setLoadError] = useState<{
    revision: number;
    text: string;
  } | null>(null);

  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const actionRef = useRef<AbortController | null>(null);

  const [profileId, setProfileId] = useState("");
  const [threshold, setThreshold] = useState("0,35");

  const [scenario, setScenario] = useState<DemoAnalysisScenario>("success");

  const [overlay, setOverlay] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);

  const [openedObservation, setOpenedObservation] =
    useState<AnalysisObservation | null>(null);

  const [issueType, setIssueType] = useState("");
  const [fragmentCode, setFragmentCode] = useState("");
  const [comment, setComment] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const [preview, setPreview] = useState<{
    id: string;
    url: string | null;
    error: string | null;
  } | null>(null);

  const current = snapshot?.revision === revision ? snapshot : null;

  const error = loadError?.revision === revision ? loadError.text : null;

  const job = current?.job ?? null;
  const analysisId = job?.id;
  const result = current?.result ?? null;
  const previewId = result?.analysis_id;
  const previewKind = result?.preview.kind;

  const previewUrl = preview && preview.id === previewId ? preview.url : null;

  const previewError =
    preview && preview.id === previewId ? preview.error : null;

  const running = job?.status === "queued" || job?.status === "processing";

  const profiles = current?.profiles.filter((item) => item.confirmed) ?? [];

  const effectiveProfileId = profileId || profiles[0]?.id || "";

  const selectedZone =
    result?.zones.find((zone) => zone.id === selectedZoneId) ?? null;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [metadata, availableProfiles, latest, observations] =
          await Promise.all([
            service.getMetadata(source, controller.signal),
            service.getProfiles(source.id, controller.signal),
            service.getLatest(source.id, controller.signal),
            service.getObservations(source.id, controller.signal),
          ]);

        const savedResult =
          latest?.status === "completed"
            ? await service.getResult(latest.id, controller.signal)
            : null;

        if (!controller.signal.aborted) {
          setSnapshot({
            revision,
            metadata,
            profiles: availableProfiles,
            job: latest,
            result: savedResult,
            observations,
          });

          setLoadError(null);
        }
      } catch (caught: unknown) {
        if (!controller.signal.aborted) {
          setLoadError({
            revision,
            text: message(caught),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [service, source, revision]);

  useEffect(() => {
    return () => actionRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!analysisId || !running) return;

    const currentAnalysisId: string = analysisId;

    return pollFeatureJob({
      getStatus: (signal) => service.getStatus(currentAnalysisId, signal),

      getResult: (signal) => service.getResult(currentAnalysisId, signal),

      onUpdate: (next, nextResult) => {
        setSnapshot((value) =>
          value?.revision === revision && value.job?.id === currentAnalysisId
            ? {
                ...value,
                job: next,
                result: nextResult,
              }
            : value,
        );
      },

      onError: (caught) => setActionError(message(caught)),
    });
  }, [service, analysisId, running, revision]);

  useEffect(() => {
    if (!previewId || previewKind !== "protected") return;

    const currentPreviewId: string = previewId;
    const controller = new AbortController();
    let objectUrl: string | null = null;

    service
      .getPreview(currentPreviewId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;

        if (
          !blob ||
          !["image/jpeg", "image/png"].includes(blob.type.toLowerCase())
        ) {
          throw new Error(
            "Сервер не предоставил preview в формате JPEG или PNG.",
          );
        }

        objectUrl = URL.createObjectURL(blob);

        setPreview({
          id: currentPreviewId,
          url: objectUrl,
          error: null,
        });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setPreview({
            id: currentPreviewId,
            url: null,
            error: message(caught),
          });
        }
      });

    return () => {
      controller.abort();

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [service, previewId, previewKind, revision]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !canWrite ||
      actionRef.current ||
      running ||
      !current?.metadata.ndvi_available
    ) {
      return;
    }

    const raw = threshold.trim();
    const value = Number(raw.replace(",", "."));

    if (
      !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw) ||
      !Number.isFinite(value) ||
      value < -1 ||
      value > 1
    ) {
      setActionError("Введите порог NDVI от −1 до 1, например 0,35.");
      return;
    }

    if (!profiles.some((item) => item.id === effectiveProfileId)) {
      setActionError("Выберите подтверждённый профиль RED/NIR.");
      return;
    }

    const controller = new AbortController();
    actionRef.current = controller;

    setBusy(true);
    setActionError("");

    try {
      const next = await service.start(
        {
          source_id: source.id,
          profile_id: effectiveProfileId,
          threshold: value,
          demo_scenario: scenario,
        },
        controller.signal,
      );

      if (!controller.signal.aborted) {
        setSnapshot((previous) =>
          previous
            ? {
                ...previous,
                job: next,
                result: null,
              }
            : previous,
        );

        setSelectedZoneId(null);
        setCreating(false);
        setOpenedObservation(null);
      }
    } catch (caught: unknown) {
      if (!controller.signal.aborted) {
        setActionError(message(caught));
      }
    } finally {
      if (actionRef.current === controller) {
        actionRef.current = null;
      }

      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  function chooseZone(id: string) {
    setSelectedZoneId(id);
    setCreating(false);
    setConfirmed(false);
    setOpenedObservation(null);
    setActionError("");
  }

  async function saveObservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !canWrite ||
      actionRef.current ||
      !result ||
      !selectedZone ||
      !current
    ) {
      return;
    }

    if (
      !confirmed ||
      !fragmentCode.trim() ||
      !current.metadata.issue_types.some((type) => type.code === issueType)
    ) {
      setActionError(
        "Укажите код фрагмента, выберите тип проблемы и подтвердите создание.",
      );
      return;
    }

    const controller = new AbortController();
    actionRef.current = controller;

    setBusy(true);
    setActionError("");

    try {
      const observation = await service.createObservation(
        {
          analysis_id: result.analysis_id,
          zone_id: selectedZone.id,
          fragment_code: fragmentCode,
          issue_type: issueType,
          comment,
          confirmed,
        },
        controller.signal,
      );

      if (!controller.signal.aborted) {
        setSnapshot((previous) =>
          previous
            ? {
                ...previous,
                observations: [
                  ...previous.observations.filter(
                    (item) => item.id !== observation.id,
                  ),
                  observation,
                ],
              }
            : previous,
        );

        setCreating(false);
        setOpenedObservation(observation);
      }
    } catch (caught: unknown) {
      if (!controller.signal.aborted) {
        setActionError(message(caught));
      }
    } finally {
      if (actionRef.current === controller) {
        actionRef.current = null;
      }

      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  return (
    <div className="image-analysis__workspace">
      <ImageMetadata image={source} formatDateTime={formatDateTime} />

      {!current && !error && (
        <p role="status">Загружаем метаданные и сохранённые результаты…</p>
      )}

      {error && (
        <div className="image-analysis__error" role="alert">
          <p>{error}</p>

          <button
            className="image-analysis__button"
            type="button"
            onClick={() => setRevision((value) => value + 1)}
          >
            Повторить запрос
          </button>
        </div>
      )}

      {current && (
        <>
          <dl className="image-analysis__metadata">
            <div>
              <dt>
                Геопривязка
                {source.origin === "demo" ? " (тестовые сведения)" : ""}
              </dt>
              <dd>{yesNo(current.metadata.georeferenced)}</dd>
            </div>

            <div>
              <dt>Канал RED</dt>
              <dd>{yesNo(current.metadata.has_red)}</dd>
            </div>

            <div>
              <dt>Канал NIR</dt>
              <dd>{yesNo(current.metadata.has_nir)}</dd>
            </div>

            <div>
              <dt>Доступность NDVI</dt>
              <dd>
                {current.metadata.ndvi_available
                  ? isDemo
                    ? "Доступен в демонстрации"
                    : "Доступен"
                  : "Анализ недоступен"}
              </dd>
            </div>
          </dl>

          {!current.metadata.ndvi_available ? (
            <div className="image-analysis__notice" role="status">
              <strong>{ANALYSIS_STATUS_LABELS.unsupported}</strong>
              <p>
                {current.metadata.unavailable_reason ??
                  "Недостаточно спектральных метаданных."}
              </p>
            </div>
          ) : (
            <>
              <form
                className="image-analysis__form"
                onSubmit={start}
                noValidate
              >
                <h4>Настройки анализа</h4>

                <fieldset disabled={busy || running || !canWrite}>
                  <label>
                    Подтверждённый профиль каналов
                    <select
                      value={effectiveProfileId}
                      onChange={(event) => setProfileId(event.target.value)}
                    >
                      {profiles.length === 0 && (
                        <option value="">Профили отсутствуют</option>
                      )}

                      {profiles.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Порог NDVI
                    <input
                      type="text"
                      inputMode="decimal"
                      value={threshold}
                      maxLength={24}
                      onChange={(event) => setThreshold(event.target.value)}
                      placeholder="От −1 до 1"
                    />
                  </label>

                  {isDemo && (
                    <label>
                      Тестовый сценарий
                      <select
                        value={scenario}
                        onChange={(event) =>
                          setScenario(
                            event.target.value as DemoAnalysisScenario,
                          )
                        }
                      >
                        <option value="success">Успешный анализ</option>
                        <option value="failure">Ошибка анализа</option>
                        <option value="empty">Без выявленных зон</option>
                        <option value="slow">Длительная обработка</option>
                      </select>
                    </label>
                  )}
                </fieldset>

                {canWrite ? (
                  <button
                    className="image-analysis__button image-analysis__button--primary"
                    type="submit"
                    disabled={busy || running || profiles.length === 0}
                  >
                    {busy
                      ? "Отправляем…"
                      : job?.status === "failed"
                        ? "Повторить анализ"
                        : "Рассчитать NDVI"}
                  </button>
                ) : (
                  <p className="image-analysis__muted">
                    Доступен просмотр. Запуск анализа и создание наблюдений
                    разрешены оператору и администратору.
                  </p>
                )}
              </form>

              <div
                className="image-analysis__notice"
                role="status"
                aria-live="polite"
              >
                <strong>
                  {job
                    ? ANALYSIS_STATUS_LABELS[job.status]
                    : "Анализ ещё не запускался"}
                </strong>

                {running && (
                  <p>
                    {isDemo ? "Демонстрационная обработка. " : ""}
                    Можно закрыть панель и вернуться позже.
                  </p>
                )}

                {job?.error && <p>{job.error}</p>}
              </div>
            </>
          )}

          {actionError && (
            <div className="image-analysis__error" role="alert">
              <p>{actionError}</p>

              <button
                className="image-analysis__button"
                type="button"
                disabled={busy}
                onClick={() => {
                  setActionError("");
                  setRevision((value) => value + 1);
                }}
              >
                Обновить состояние
              </button>
            </div>
          )}

          {result && (
            <section className="image-analysis__section">
              <h4>
                {isDemo ? "Тестовые результаты анализа" : "Результаты анализа"}
              </h4>

              <dl className="image-analysis__metadata">
                <div>
                  <dt>Средний NDVI</dt>
                  <dd>{formatAnalyticsNumber(result.mean_ndvi)}</dd>
                </div>

                <div>
                  <dt>Пригодных пикселей</dt>
                  <dd>{formatAnalyticsShare(result.valid_pixel_share)}</dd>
                </div>

                <div>
                  <dt>Выявлено зон</dt>
                  <dd>{result.zones.length}</dd>
                </div>

                <div>
                  <dt>Применённый порог</dt>
                  <dd>{formatAnalyticsNumber(result.threshold)}</dd>
                </div>

                <div>
                  <dt>Применённый профиль</dt>
                  <dd>{result.profile.name}</dd>
                </div>

                <div>
                  <dt>ID анализа</dt>
                  <dd>{result.analysis_id}</dd>
                </div>
              </dl>

              <label className="image-analysis__check">
                <input
                  type="checkbox"
                  checked={overlay}
                  onChange={(event) => setOverlay(event.target.checked)}
                />
                Показать слой зон
              </label>

              <figure className="image-analysis__preview">
                <figcaption>
                  {result.preview.kind === "schematic"
                    ? "Схематический preview тестового участка. Географические координаты не используются."
                    : "Preview снимка с наложением зон анализа"}
                </figcaption>

                {result.preview.kind === "protected" && !previewUrl && (
                  <p role="status">
                    {previewError ?? "Загружаем защищённый preview…"}
                  </p>
                )}

                <svg
                  viewBox={`0 0 ${result.preview.width} ${result.preview.height}`}
                  role="group"
                  aria-label="Снимок и зоны анализа"
                >
                  <defs>
                    <pattern
                      id={`${generatedId}-rows`}
                      width="40"
                      height="40"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect width="40" height="40" fill="#e5eddf" />
                      <path d="M0 20H40" stroke="#c6d8ba" strokeWidth="12" />
                    </pattern>
                  </defs>

                  {result.preview.kind === "schematic" && (
                    <rect
                      width={result.preview.width}
                      height={result.preview.height}
                      fill={`url(#${generatedId}-rows)`}
                    />
                  )}

                  {previewUrl && (
                    <image
                      href={previewUrl}
                      width={result.preview.width}
                      height={result.preview.height}
                      preserveAspectRatio="none"
                    />
                  )}

                  {overlay &&
                    (result.preview.kind === "schematic" || previewUrl) &&
                    result.zones.map((zone, index) => (
                      <polygon
                        key={zone.id}
                        points={zone.preview_polygon
                          .map(
                            ([x, y]) =>
                              `${x * result.preview.width},${y * result.preview.height}`,
                          )
                          .join(" ")}
                        className={`image-analysis__zone${
                          selectedZoneId === zone.id
                            ? " image-analysis__zone--selected"
                            : ""
                        }`}
                        role="button"
                        tabIndex={0}
                        aria-label={`Выбрать зону ${index + 1}`}
                        aria-pressed={selectedZoneId === zone.id}
                        onClick={() => chooseZone(zone.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            chooseZone(zone.id);
                          }
                        }}
                      />
                    ))}
                </svg>

                <p className="image-analysis__legend">
                  Охра — выделенные зоны · зелёный контур — выбранная зона
                </p>
              </figure>

              <p className="image-analysis__muted">
                Низкий NDVI сам по себе не подтверждает конкретный тип проблемы.
              </p>

              {result.zones.length === 0 ? (
                <p className="image-analysis__notice">
                  По выбранному тестовому сценарию и порогу зон не выявлено.
                </p>
              ) : (
                <ul className="image-analysis__zones">
                  {result.zones.map((zone, index) => (
                    <li key={zone.id}>
                      <button
                        className={`image-analysis__zone-button${
                          selectedZoneId === zone.id
                            ? " image-analysis__zone-button--selected"
                            : ""
                        }`}
                        type="button"
                        aria-pressed={selectedZoneId === zone.id}
                        onClick={() => chooseZone(zone.id)}
                      >
                        <strong>Зона {index + 1}</strong>

                        <span>
                          NDVI: {formatAnalyticsNumber(zone.mean_ndvi)}
                        </span>

                        <span>
                          Площадь:{" "}
                          {zone.area_ha === null
                            ? "—"
                            : `${formatAnalyticsNumber(zone.area_ha)} га`}
                        </span>

                        <small>{zone.id}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {selectedZone && canWrite && !creating && (
                <button
                  className="image-analysis__button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCreating(true);
                    setConfirmed(false);
                    setIssueType("");
                    setFragmentCode(
                      `ДЕМО-ЗОНА-${result.zones.indexOf(selectedZone) + 1}`,
                    );
                    setComment("");
                  }}
                >
                  Создать наблюдение из зоны
                </button>
              )}

              {creating && selectedZone && canWrite && (
                <form
                  className="image-analysis__form"
                  onSubmit={saveObservation}
                >
                  <h4>
                    {isDemo
                      ? "Демонстрационное наблюдение"
                      : "Наблюдение из зоны"}
                  </h4>

                  {isDemo && (
                    <p className="image-analysis__muted">
                      Запись будет сохранена только в тестовом хранилище
                      браузера.
                    </p>
                  )}

                  <dl className="image-analysis__metadata">
                    <div>
                      <dt>Поле</dt>
                      <dd>{source.field_name ?? source.field_id}</dd>
                    </div>

                    <div>
                      <dt>Рейс</dt>
                      <dd>{source.flight_id}</dd>
                    </div>

                    <div>
                      <dt>Снимок</dt>
                      <dd>{source.id}</dd>
                    </div>

                    <div>
                      <dt>Зона</dt>
                      <dd>{selectedZone.id}</dd>
                    </div>

                    <div>
                      <dt>NDVI</dt>
                      <dd>{formatAnalyticsNumber(selectedZone.mean_ndvi)}</dd>
                    </div>

                    <div>
                      <dt>Площадь</dt>
                      <dd>
                        {selectedZone.area_ha === null
                          ? "—"
                          : `${formatAnalyticsNumber(selectedZone.area_ha)} га`}
                      </dd>
                    </div>
                  </dl>

                  <fieldset disabled={busy}>
                    <label>
                      Код фрагмента
                      <input
                        required
                        maxLength={120}
                        value={fragmentCode}
                        onChange={(event) =>
                          setFragmentCode(event.target.value)
                        }
                      />
                    </label>

                    <label>
                      Тип проблемы
                      <select
                        required
                        value={issueType}
                        onChange={(event) => setIssueType(event.target.value)}
                      >
                        <option value="">Выберите самостоятельно</option>

                        {current.metadata.issue_types.map((type) => (
                          <option key={type.code} value={type.code}>
                            {type.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Комментарий
                      <textarea
                        maxLength={1000}
                        value={comment}
                        onChange={(event) => setComment(event.target.value)}
                      />
                    </label>
                  </fieldset>

                  <label className="image-analysis__check">
                    <input
                      type="checkbox"
                      required
                      checked={confirmed}
                      disabled={busy}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />

                    {isDemo
                      ? "Подтверждаю создание тестового наблюдения из выбранной зоны"
                      : "Подтверждаю создание наблюдения из выбранной зоны"}
                  </label>

                  <div className="image-analysis__actions">
                    <button
                      className="image-analysis__button image-analysis__button--primary"
                      type="submit"
                      disabled={busy}
                    >
                      {busy ? "Сохраняем…" : "Подтвердить создание"}
                    </button>

                    <button
                      className="image-analysis__button"
                      type="button"
                      disabled={busy}
                      onClick={() => setCreating(false)}
                    >
                      Отмена
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {current.observations.length > 0 && (
            <section className="image-analysis__section">
              <h4>
                {isDemo
                  ? "Сохранённые тестовые наблюдения"
                  : "Наблюдения из зон"}
              </h4>

              <ul className="image-analysis__observations">
                {current.observations.map((observation) => (
                  <li key={observation.id}>
                    <button
                      className="image-analysis__button"
                      type="button"
                      onClick={() => setOpenedObservation(observation)}
                    >
                      {observation.fragment_code}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {openedObservation && (
            <section
              className="image-analysis__form"
              aria-label="Карточка наблюдения из зоны"
            >
              <h4>
                {openedObservation.origin === "demo"
                  ? "Демонстрационное наблюдение сохранено"
                  : "Наблюдение сохранено"}
              </h4>

              <dl className="image-analysis__metadata">
                <div>
                  <dt>ID</dt>
                  <dd>{openedObservation.id}</dd>
                </div>

                <div>
                  <dt>Фрагмент</dt>
                  <dd>{openedObservation.fragment_code}</dd>
                </div>

                <div>
                  <dt>Поле</dt>
                  <dd>{openedObservation.field_id}</dd>
                </div>

                <div>
                  <dt>Рейс</dt>
                  <dd>{openedObservation.flight_id}</dd>
                </div>

                <div>
                  <dt>Снимок</dt>
                  <dd>{openedObservation.source_id}</dd>
                </div>

                <div>
                  <dt>Анализ</dt>
                  <dd>{openedObservation.analysis_id}</dd>
                </div>

                <div>
                  <dt>Зона</dt>
                  <dd>{openedObservation.zone_id}</dd>
                </div>

                <div>
                  <dt>Тип проблемы</dt>
                  <dd>{openedObservation.issue_name}</dd>
                </div>

                <div>
                  <dt>NDVI</dt>
                  <dd>{formatAnalyticsNumber(openedObservation.ndvi)}</dd>
                </div>

                <div>
                  <dt>Площадь</dt>
                  <dd>
                    {openedObservation.area_ha === null
                      ? "—"
                      : `${formatAnalyticsNumber(openedObservation.area_ha)} га`}
                  </dd>
                </div>

                <div>
                  <dt>Создано</dt>
                  <dd>{formatDateTime(openedObservation.created_at)}</dd>
                </div>

                <div>
                  <dt>Комментарий</dt>
                  <dd>{openedObservation.comment || "—"}</dd>
                </div>
              </dl>

              {openedObservation.origin === "demo" &&
                demoProblemId(openedObservation.id) && (
                  <button
                    className="image-analysis__button"
                    type="button"
                    onClick={() => {
                      const problemId = demoProblemId(openedObservation.id);

                      if (problemId) {
                        featureNavigation.open({
                          kind: "issue",
                          id: problemId,
                        });
                      }
                    }}
                  >
                    Открыть демонстрационную проблему
                  </button>
                )}

              <button
                className="image-analysis__button"
                type="button"
                onClick={() => setOpenedObservation(null)}
              >
                Закрыть карточку
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function DemoImageAnalysis({
  image,
  flightId,
  fieldId,
  fieldName,
  formatDateTime,
  onClose,
}: ImageAnalysisProps) {
  const api = useApi();

  const service = useMemo(() => getImageAnalysisApi(api), [api]);

  const canWrite = canManageImageAnalysis(api);
  const isDemo = service.mode === "mock";

  const [demoImages, setDemoImages] = useState<AnalysisImage[]>([]);
  const [selectedDemo, setSelectedDemo] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const resetRef = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const realImage = useMemo<AnalysisImage>(
    () => ({
      id: `server:image:${image.id}`,
      origin: "server",
      image_id: image.id,
      flight_id: flightId,
      field_id: fieldId,
      field_name: fieldName,
      name: imageFileName(image),
      size_bytes:
        typeof image.size_bytes === "number" &&
        Number.isFinite(image.size_bytes) &&
        image.size_bytes >= 0
          ? image.size_bytes
          : null,
      content_type: image.content_type || null,
      captured_at: image.captured_at || null,
      uploaded_at: image.uploaded_at || null,
    }),
    [image, flightId, fieldId, fieldName],
  );

  const source =
    demoImages.find((item) => item.id === selectedDemo) ?? realImage;

  useEffect(() => {
    if (!isDemo) return;

    const controller = new AbortController();

    service
      .getDemoImages(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setDemoImages(value);
          setError("");
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(message(caught));
        }
      });

    return () => controller.abort();
  }, [service, reload, isDemo]);

  useEffect(() => {
    return () => resetRef.current?.abort();
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function reset() {
    if (!canWrite || resetRef.current) return;

    const controller = new AbortController();
    resetRef.current = controller;

    setResetBusy(true);

    try {
      await service.resetDemo(controller.signal);

      if (!controller.signal.aborted) {
        setResetConfirm(false);
        setError("");
        setReload((value) => value + 1);
      }
    } catch (caught: unknown) {
      if (!controller.signal.aborted) {
        setError(message(caught));
      }
    } finally {
      if (resetRef.current === controller) {
        resetRef.current = null;
      }

      if (!controller.signal.aborted) {
        setResetBusy(false);
      }
    }
  }

  return (
    <section
      className="image-analysis"
      aria-label={`Анализ NDVI снимка ${image.id}`}
    >
      <div className="image-analysis__heading">
        <h3 ref={headingRef} tabIndex={-1}>
          Анализ NDVI · снимок №{image.id}
        </h3>

        <button
          className="image-analysis__button"
          type="button"
          onClick={onClose}
        >
          К снимкам рейса
        </button>
      </div>

      {service.mode === "unavailable" ? (
        <>
          <ImageMetadata image={realImage} formatDateTime={formatDateTime} />

          <p className="image-analysis__notice" role="status">
            Анализ NDVI пока недоступен. Требуется подключение серверного модуля
            анализа
          </p>
        </>
      ) : (
        <>
          {isDemo && (
            <p className="image-analysis__notice">
              Демонстрационный режим. Тестовые метаданные и результаты не
              относятся к настоящему снимку и не сохраняются в PostgreSQL.
            </p>
          )}

          {isDemo && (
            <label className="image-analysis__source">
              Источник для анализа
              <select
                value={selectedDemo}
                disabled={resetBusy}
                onChange={(event) => setSelectedDemo(event.target.value)}
              >
                <option value="">
                  Настоящий снимок №{image.id} — спектральные сведения
                  неизвестны
                </option>

                {demoImages.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} — тестовый снимок
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && (
            <div className="image-analysis__error" role="alert">
              <p>{error}</p>

              <button
                className="image-analysis__button"
                type="button"
                onClick={() => setReload((value) => value + 1)}
              >
                Повторить запрос
              </button>
            </div>
          )}

          {!resetBusy && (
            <AnalysisWorkspace
              key={`${source.id}:${reload}`}
              source={source}
              service={service}
              canWrite={canWrite}
              formatDateTime={formatDateTime}
            />
          )}

          {isDemo && canWrite && (
            <div className="image-analysis__actions">
              {resetConfirm ? (
                <>
                  <span>Удалить только тестовые анализы и наблюдения?</span>

                  <button
                    className="image-analysis__button"
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void reset()}
                  >
                    {resetBusy ? "Сбрасываем…" : "Подтвердить сброс"}
                  </button>

                  <button
                    className="image-analysis__button"
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setResetConfirm(false)}
                  >
                    Отмена
                  </button>
                </>
              ) : (
                <button
                  className="image-analysis__button"
                  type="button"
                  onClick={() => setResetConfirm(true)}
                >
                  Сбросить тестовые данные
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function ImageAnalysis(props: ImageAnalysisProps) {
  return FEATURES_MOCK_MODE
    ? <DemoImageAnalysis {...props} />
    : <ServerImageAnalysis image={props.image} onClose={props.onClose} />;
}
