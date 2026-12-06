import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../api/useApi";
import type { ImageRecord, PaginatedResponse, Row } from "../api/types";
import type { Geometry, MapFeature } from "../api/featureTypes";
import { imageFileName } from "../api/flightImages";
import FeatureMap from "../components/FeatureMap";
import BoundaryEditor from "../components/BoundaryEditor";
import ResultHistory from "../components/ResultHistory";
import FieldSearch from "../components/FieldSearch";
import "../components/Features.css";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Не удалось выполнить запрос.";

type AnalysisZone = {
  id: number;
  zone_code: string;
  geometry: Geometry | null;
  area_ha: number | null;
  mean_ndvi: number | null;
};
type AnalysisRow = {
  created_at?: string; author?: string | null; algorithm_version?: string;
  id: number;
  status: string;
  error_code: string | null;
  red_band: number;
  nir_band: number;
  threshold: number;
  metrics: { mean_ndvi: number | null; valid_fraction: number | null; low_pixels: number } | null;
  zones: AnalysisZone[];
  preview_url: string | null;
};

export function ServerImageAnalysis({ image, onClose }: { image: ImageRecord; onClose: () => void }) {
  const api = useApi();
  const canWrite = Boolean(api.write && api.roles?.some((role) => role === "operator" || role === "admin"));
  const [redBand, setRedBand] = useState(1);
  const [nirBand, setNirBand] = useState(2);
  const [threshold, setThreshold] = useState(0.35);
  const [analysis, setAnalysis] = useState<AnalysisRow | null>(null);
  const [analysisId, setAnalysisId] = useState<number | null>(null);
  const [types, setTypes] = useState<{ code: string; name: string }[]>([]);
  const [type, setType] = useState("");
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [fragment, setFragment] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    if (analysisId === 0) return;
    const request = analysisId === null
      ? api.get<PaginatedResponse<AnalysisRow>>(`/images/${image.id}/analysis?limit=1`, controller.signal)
          .then((response) => response.items[0] ?? null)
      : api.get<AnalysisRow>(`/images/${image.id}/analysis/${analysisId}`, controller.signal);
    request.then((result) => { if (!controller.signal.aborted) setAnalysis(result); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, image.id, analysisId, revision]);

  useEffect(() => {
    const controller = new AbortController();
    api.get<{ issue_types: { code: string; name: string }[] }>("/reference-data", controller.signal)
      .then((response) => { if (!controller.signal.aborted) setTypes(response.issue_types); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    if (analysis?.status !== "queued" && analysis?.status !== "processing") return;
    const timer = setInterval(() => setRevision((value) => value + 1), 3000);
    return () => clearInterval(timer);
  }, [analysis?.status]);

  useEffect(() => {
    if (!analysis?.preview_url || !api.getBlob) return;
    const controller = new AbortController();
    let url: string | null = null;
    api.getBlob(analysis.preview_url.replace(/^\/api\/v1(?=\/)/, ""), controller.signal)
      .then((blob) => { if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPreview(url); } })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); setPreview(null); };
  }, [api, analysis?.preview_url]);

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!api.write) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.write<{ id?: number; status: string; reason?: string; error_code?: string }>(
        `/images/${image.id}/analysis`, "POST",
        { red_band: redBand, nir_band: nirBand, threshold },
      );
      setAnalysis(null); setZoneId(null); setFragment("");
      setAnalysisId(result.id ?? 0);
      setNotice(result.status === "unsupported"
        ? `Анализ невозможен: ${result.reason ?? result.error_code ?? "неподдерживаемый снимок"}`
        : result.status === "completed" ? "Открыт сохранённый анализ." : "Анализ запущен.");
      setRevision((value) => value + 1);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!api.write || !analysis || zoneId === null || !type) return;
    setBusy(true); setError("");
    try {
      const result = await api.write<{ id: number }>("/observations/from-analysis", "POST", {
        analysis_id: analysis.id, zone_id: zoneId, fragment_code: fragment,
        issue_types: [type], control_priority: "check",
      });
      setNotice(`Наблюдение №${result.id} сохранено в базе.`);
      setZoneId(null); setFragment("");
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  return <section className="features features-panel">
    <h2>NDVI · {imageFileName(image)}</h2>
    <button type="button" onClick={onClose}>Закрыть анализ</button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {canWrite && <form onSubmit={start} className="features-form">
      <label>Канал RED <input type="number" min="1" max="64" value={redBand} onChange={(e) => setRedBand(Number(e.target.value))} required /></label>
      <label>Канал NIR <input type="number" min="1" max="64" value={nirBand} onChange={(e) => setNirBand(Number(e.target.value))} required /></label>
      <label>Порог NDVI <input type="number" min="-1" max="1" step="0.001" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} required /></label>
      <button type="submit" disabled={busy || redBand === nirBand}>Запустить анализ</button>
    </form>}
    <ResultHistory<AnalysisRow> key={image.id} url={`/images/${image.id}/analysis`} title="История анализов"
      disabled={busy} selected={analysis?.id ?? null} revision={revision}
      describe={row => `RED ${row.red_band}, NIR ${row.nir_band}, порог ${row.threshold} · ${row.algorithm_version ?? "—"}`}
      onSelect={id => { setAnalysis(null); setAnalysisId(id); setZoneId(null); setFragment(""); setNotice(""); setError(""); setRevision(v => v + 1); }} />
    {!analysis && <p>Выберите сохранённый результат или запустите анализ.</p>}
    {analysis && <>
      <p>Анализ №{analysis.id}: {analysis.status}{analysis.error_code ? ` · ${analysis.error_code}` : ""}</p>
      <p>Алгоритм: {analysis.algorithm_version ?? "—"} · автор: {analysis.author ?? "—"} · {analysis.created_at ?? ""}</p>
      <p>Параметры результата: RED {analysis.red_band}, NIR {analysis.nir_band}, порог NDVI {analysis.threshold}.</p>
      {analysis.metrics && <p>Средний NDVI: {analysis.metrics.mean_ndvi ?? "—"}; пригодных пикселей: {analysis.metrics.valid_fraction ?? "—"}; ниже порога: {analysis.metrics.low_pixels}.</p>}
      {preview && <img src={preview} alt="Тепловая карта NDVI" className="features-preview" />}
      {analysis.zones.length > 0 && <>
        <h3>Зоны ниже порога</h3>
        <ul>{analysis.zones.map((zone) => <li key={zone.id}>
          {zone.zone_code} · NDVI {zone.mean_ndvi ?? "—"} · {zone.area_ha ?? "—"} га
          {canWrite && <button type="button" onClick={() => setZoneId(zone.id)}>Создать наблюдение</button>}
        </li>)}</ul>
      </>}
      {canWrite && zoneId !== null && <form onSubmit={confirm} className="features-form">
        <h3>Подтвердить зону №{zoneId}</h3>
        <label>Фрагмент <input value={fragment} maxLength={120} required onChange={(e) => setFragment(e.target.value)} /></label>
        <label>Тип проблемы <select value={type} required onChange={(e) => setType(e.target.value)}>
          <option value="">Выберите тип</option>{types.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select></label>
        <button type="submit" disabled={busy}>Сохранить наблюдение</button>
      </form>}
    </>}
  </section>;
}

type MapItem = { kind: "image" | "observation"; id: number; geometry: Geometry | null; date: string | null; reason: string | null; image_id: number; observation_id: number | null };
type FieldMapResponse = { field_id: number; boundary: { geometry: Geometry; source: string } | null; items: MapItem[]; total: number };

export function ServerFieldMap({ fieldId }: { fieldId: number | null }) {
  const api = useApi();
  const canWrite = Boolean(api.write && api.roles?.some((role) => role === "agronomist" || role === "admin"));
  const [data, setData] = useState<FieldMapResponse | null>(null);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (fieldId === null) { return; }
    const controller = new AbortController();
    api.get<FieldMapResponse>(`/fields/${fieldId}/map?limit=100&offset=${offset}`, controller.signal)
      .then((result) => { if (!controller.signal.aborted) { setData(result); } })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, fieldId, offset, revision]);

  const features: MapFeature[] = data ? [
    ...(data.boundary ? [{ id: "boundary", layer: "boundary", title: "Граница поля", color: "#306b54", geometry: data.boundary.geometry, date: null, areaHa: null, ndvi: null, links: [] }] : []),
    ...data.items.filter((item) => item.geometry).map((item) => ({
      id: `${item.kind}:${item.id}`, layer: item.kind, title: `${item.kind === "image" ? "Снимок" : "Наблюдение"} №${item.id}`,
      color: item.kind === "image" ? "#4e8dbe" : "#d39038", geometry: item.geometry,
      date: item.date, areaHa: null, ndvi: null, links: [],
    })),
  ] : [];

  return <section className="features">
    <h2>Карта поля {fieldId ?? ""}</h2>
    {fieldId === null ? <p>Выберите поле.</p> : <>
      {error && <p role="alert">{error}</p>}
      {data && <>
        {features.length ? <FeatureMap features={features} selected={selected} onSelect={setSelected} /> : <p>У поля пока нет геометрии. Снимки без координат остаются в списке.</p>}
        <p>Объектов: {data.total}. На странице: {data.items.length}.</p>
        <ul>{data.items.map((item) => <li key={`${item.kind}:${item.id}`}>
          {item.kind === "image" ? "Снимок" : "Наблюдение"} №{item.id} · {item.date ?? "дата не указана"}
          {item.reason ? ` · ${item.reason}` : ""}
        </li>)}</ul>
        <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>Назад</button>
        <button type="button" disabled={offset + 100 >= data.total} onClick={() => setOffset(offset + 100)}>Далее</button>
      </>}
      {canWrite && data && !editing && <button type="button" onClick={() => setEditing(true)}>Редактировать границу на карте</button>}
      {canWrite && data && editing && <BoundaryEditor fieldId={fieldId} boundary={data.boundary?.geometry ?? null}
        source={data.boundary?.source ?? ""} features={features}
        onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); setRevision(v => v + 1); }} />}

    </>}
  </section>;
}

type ImagePair = { before_image_id: number; after_image_id: number; before_at: string; after_at: string; reason: string | null };
type ComparisonParameters = { image_id: number; analysis_id: number; red_band: number; nir_band: number; threshold: number };
type Comparison = { created_at?: string; author?: string | null; algorithm_version?: string;
  before_parameters?: ComparisonParameters; after_parameters?: ComparisonParameters; id: number; status: string; reason: string | null; metrics: {
  min_overlap?: number; min_valid_pixels?: number; change_threshold?: number;
  overlap_fraction: number; mean_before: number; mean_after: number; delta_ndvi: number;
  improved_area_ha: number | null; worsened_area_ha: number | null;
  zones: { zone_code: string; geometry: Geometry | null; area_ha: number | null }[];
} | null };

export function ServerImageComparison({ fieldId }: { fieldId?: number | null }) {
  const api = useApi();
  const canWrite = Boolean(api.write && api.roles?.some((role) => role === "agronomist" || role === "admin"));
  const [localField, setLocalField] = useState<number | null>(null);
  const currentField = fieldId === undefined ? localField : fieldId;
  const [pairs, setPairs] = useState<PaginatedResponse<ImagePair> | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState("");
  const [job, setJob] = useState<Comparison | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [jobId, setJobId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (currentField === null) return;
    const controller = new AbortController();
    api.get<PaginatedResponse<ImagePair>>(`/fields/${currentField}/image-pairs?limit=50&offset=${offset}`, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setPairs(value); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, currentField, offset]);

  useEffect(() => {
    if (currentField === null || jobId === null) return;
    const controller = new AbortController();
    api.get<Comparison>(`/fields/${currentField}/changes/${jobId}`, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setJob(value); setError(""); } })
      .catch(cause => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, currentField, jobId, historyRevision]);

  useEffect(() => {
    if (!job || currentField === null || !["queued", "processing"].includes(job.status)) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      api.get<Comparison>(`/fields/${currentField}/changes/${job.id}`, controller.signal)
        .then((value) => { if (!controller.signal.aborted) setJob(value); })
        .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    }, 3000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [api, currentField, job]);

  const pair = pairs?.items.find((item) => `${item.before_image_id}:${item.after_image_id}` === selected) ?? pairs?.items[0];

  async function start() {
    if (!api.write || !pair || currentField === null) return;
    setBusy(true); setError(""); setJob(null); setJobId(null);
    try {
      const result = await api.write<Comparison>(`/fields/${currentField}/changes`, "POST", {
        before_image_id: pair.before_image_id, after_image_id: pair.after_image_id,
      });
      setJobId(result.id ?? null);
      setJob(result);
      setHistoryRevision(v => v + 1);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  const zones: MapFeature[] = job?.metrics?.zones.filter((zone) => zone.geometry).map((zone) => ({
    id: zone.zone_code, layer: "change", title: zone.zone_code, color: "#d39038", geometry: zone.geometry,
    date: null, areaHa: zone.area_ha, ndvi: null, links: [],
  })) ?? [];

  return <section className="features">
    <h2>Сравнение снимков</h2>
    {fieldId === undefined && <FieldSearch value={localField} onChange={(value) => { setLocalField(value); setOffset(0); setPairs(null); setJob(null); setJobId(null); }} label="Поле" />}
    {error && <p role="alert">{error}</p>}
    {currentField === null ? <p>Выберите поле для сравнения.</p> : <>
      {pairs && <>
        <p>Пар снимков: {pairs.total}</p>
        {pairs.items.length > 0 && <label>Пара <select value={pair ? `${pair.before_image_id}:${pair.after_image_id}` : ""} onChange={(e) => { setSelected(e.target.value); setJob(null); setJobId(null); }}>
          {pairs.items.map((item) => <option key={`${item.before_image_id}:${item.after_image_id}`} value={`${item.before_image_id}:${item.after_image_id}`}>
            Снимки №{item.before_image_id} → №{item.after_image_id} · {item.before_at} → {item.after_at}{item.reason ? ` · ${item.reason}` : ""}
          </option>)}
        </select></label>}
        {canWrite && pair && <button type="button" disabled={busy || Boolean(pair.reason)} onClick={() => void start()}>Сравнить</button>}
        <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Назад</button>
        <button type="button" disabled={offset + 50 >= pairs.total} onClick={() => setOffset(offset + 50)}>Далее</button>
      </>}
      <ResultHistory<Comparison> key={currentField} url={`/fields/${currentField}/changes`} title="История сравнений"
        disabled={busy} selected={job?.id ?? null} revision={`${historyRevision}:${job?.id ?? ""}:${job?.status ?? ""}`}
        describe={row => `Снимки ${row.before_parameters?.image_id ?? "—"} → ${row.after_parameters?.image_id ?? "—"} · ${row.algorithm_version ?? "—"}`}
        onSelect={id => { setJob(null); setJobId(id); setError(""); setHistoryRevision(v => v + 1); }} />
      {job && <section className="features-panel">
        <h3>Сравнение {job.id ? `№${job.id}` : ""}: {job.status}</h3>
        <p>Алгоритм: {job.algorithm_version ?? "—"} · автор: {job.author ?? "—"} · {job.created_at ?? ""}</p>
        {(["before_parameters", "after_parameters"] as const).map((key, index) => {
          const p = job[key];
          return p ? <p key={key}>{index ? "После" : "До"}: снимок №{p.image_id}, анализ №{p.analysis_id}; RED {p.red_band}, NIR {p.nir_band}, порог NDVI {p.threshold}.</p> : null;
        })}
        {job.reason && <p>{job.reason}</p>}
        {job.metrics && <>
          <p>Параметры сравнения: перекрытие ≥ {job.metrics.min_overlap ?? "—"}; пригодных пикселей ≥ {job.metrics.min_valid_pixels ?? "—"}; порог изменения {job.metrics.change_threshold ?? "—"}.</p>
          <p>NDVI до: {job.metrics.mean_before}; после: {job.metrics.mean_after}; изменение: {job.metrics.delta_ndvi}.</p>
          <p>Перекрытие: {Math.round(job.metrics.overlap_fraction * 100)}%. Улучшилось: {job.metrics.improved_area_ha ?? "—"} га; ухудшилось: {job.metrics.worsened_area_ha ?? "—"} га.</p>
          {zones.length > 0 && <FeatureMap features={zones} selected={null} onSelect={() => {}} />}
        </>}
      </section>}
    </>}
  </section>;
}

type SuggestionResponse = {
  active_task_id: number | null;
  field_id: number;
  suggestion: { action: string; priority: "normal" | "high"; reason: string; rule: string } | null;
};

export function ServerIssueRecommendation({ issueId }: { issueId: number }) {
  const api = useApi();
  const canWrite = Boolean(api.write && api.roles?.some((role) => role === "agronomist" || role === "admin"));
  const [data, setData] = useState<SuggestionResponse | null>(null);
  const [action, setAction] = useState("");
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [dueDate, setDueDate] = useState("");
  const [createdId, setCreatedId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canWrite) return;
    const controller = new AbortController();
    api.get<SuggestionResponse>(`/issues/${issueId}/task-suggestion`, controller.signal)
      .then((response) => { if (!controller.signal.aborted) { setData(response); setAction(response.suggestion?.action ?? ""); setPriority(response.suggestion?.priority ?? "normal"); } })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, issueId, canWrite]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!api.write || !data?.suggestion) return;
    setBusy(true); setError("");
    try {
      const result = await api.write<Row>("/tasks", "POST", {
        field_id: data.field_id, issue_ids: [issueId], action, priority, due_date: dueDate,
      });
      setCreatedId(result.id);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  return <section className="features-panel">
    <h3>Рекомендация системы</h3>
    {!canWrite && <p>Предложение и назначение мероприятия доступны агроному.</p>}
    {error && <p role="alert">{error}</p>}
    {createdId && <p role="status">Мероприятие №{createdId} сохранено в базе.</p>}
    {data?.active_task_id && <p>По проблеме уже назначено активное мероприятие №{data.active_task_id}.</p>}
    {data?.suggestion && !createdId && <>
      <p>{data.suggestion.reason}</p>
      <form onSubmit={create} className="features-form">
        <label>Действие <input value={action} required onChange={(e) => setAction(e.target.value)} /></label>
        <label>Приоритет <select value={priority} onChange={(e) => setPriority(e.target.value as "normal" | "high")}>
          <option value="normal">Обычный</option><option value="high">Высокий</option>
        </select></label>
        <label>Срок <input type="date" value={dueDate} required onChange={(e) => setDueDate(e.target.value)} /></label>
        <button type="submit" disabled={busy}>Подтвердить и назначить</button>
      </form>
    </>}
  </section>;
}

type Verification = { id: number; outcome: string; evidence_at: string; author: string; observation_id: number | null; inspection_id: number | null; comparison_id: number | null; note: string | null };

export function ServerTaskVerification({ task }: { task: Row }) {
  const api = useApi();
  const canWrite = Boolean(api.write && api.roles?.some((role) => role === "agronomist" || role === "admin"));
  const [history, setHistory] = useState<PaginatedResponse<Verification> | null>(null);
  const [kind, setKind] = useState<"observation" | "inspection">("observation");
  const [sourceId, setSourceId] = useState("");
  const [sources, setSources] = useState<PaginatedResponse<{ id: number; label: string; evidence_at: string }> | null>(null);
  const [comparisons, setComparisons] = useState<PaginatedResponse<Comparison> | null>(null);
  const [comparisonOffset, setComparisonOffset] = useState(0);
  const [sourceOffset, setSourceOffset] = useState(0);
  const [comparisonId, setComparisonId] = useState("");
  const [outcome, setOutcome] = useState("improved");
  const [note, setNote] = useState("");
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get<PaginatedResponse<Verification>>(`/tasks/${task.id}/verifications?limit=100`, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setHistory(value); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, task.id, revision]);

  useEffect(() => {
    if (!canWrite) return;
    const controller = new AbortController();
    api.get<PaginatedResponse<{ id: number; label: string; evidence_at: string }>>(`/tasks/${task.id}/verification-sources?kind=${kind}&limit=20&offset=${sourceOffset}`, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setSources(value); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, task.id, canWrite, kind, sourceOffset, revision]);

  useEffect(() => {
    if (!canWrite || !sourceId) return;
    const controller = new AbortController();
    api.get<PaginatedResponse<Comparison>>(`/tasks/${task.id}/verification-comparisons?kind=${kind}&source_id=${sourceId}&limit=20&offset=${comparisonOffset}`, controller.signal)
      .then(value => { if (!controller.signal.aborted) setComparisons(value); })
      .catch(cause => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [api, task.id, canWrite, kind, sourceId, comparisonOffset]);

  function selectSource(value: string) {
    setSourceId(value); setComparisonId(""); setComparisons(null); setComparisonOffset(0); setError("");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!api.write || !sourceId) return;
    setBusy(true); setError("");
    try {
      await api.write(`/tasks/${task.id}/verifications`, "POST", {
        outcome, observation_id: kind === "observation" ? Number(sourceId) : null,
        inspection_id: kind === "inspection" ? Number(sourceId) : null,
        comparison_id: comparisonId ? Number(comparisonId) : null, note: note || null,
      });
      selectSource(""); setNote(""); setRevision((value) => value + 1);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }

  return <section className="features-panel">
    <h3>Проверка результата мероприятия №{task.id}</h3>
    {error && <p role="alert">{error}</p>}
    {canWrite && <form onSubmit={verify} className="features-form">
      <p>Укажите наблюдение или наземный обход того же поля после завершения мероприятия.</p>
      <label>Источник <select aria-label="Источник" disabled={busy} value={kind} onChange={(e) => { setKind(e.target.value as "observation" | "inspection"); setSourceOffset(0); selectSource(""); setSources(null); }}>
        <option value="observation">Наблюдение</option><option value="inspection">Наземный обход</option>
      </select></label>
      {!sources && <p>Загрузка подходящих записей…</p>}
      {sources && <>
        <label>Подходящее доказательство <select aria-label="Подходящее доказательство" required disabled={busy} value={sourceId} onChange={e => selectSource(e.target.value)}>
          <option value="">Выберите запись</option>
          {sources.items.map(item => <option key={item.id} value={item.id}>№{item.id} · {item.label} · {item.evidence_at}</option>)}
        </select></label>
        {!sources.total && <p>Подходящих записей пока нет. Нужен новый снимок после закрытия или обход со следующего дня.</p>}
        <button type="button" disabled={!sourceOffset || busy} onClick={() => { setSourceOffset(Math.max(0,sourceOffset-20)); selectSource(""); setSources(null); }}>Предыдущие доказательства</button>
        <button type="button" disabled={sourceOffset+20>=sources.total || busy} onClick={() => { setSourceOffset(sourceOffset+20); selectSource(""); setSources(null); }}>Следующие доказательства</button>
      </>}
      <label>Результат <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
        <option value="improved">Улучшилось</option><option value="unchanged">Без изменений</option>
        <option value="worse">Ухудшилось</option><option value="inconclusive">Недостаточно данных</option>
      </select></label>
      {sourceId && <>
        <label>Сравнение для доказательства (необязательно) <select aria-label="Сравнение для доказательства (необязательно)" value={comparisonId} disabled={busy || !comparisons} onChange={e => setComparisonId(e.target.value)}>
          <option value="">Без сравнения</option>
          {comparisons?.items.map(item => <option key={item.id} value={item.id}>№{item.id} · снимки {item.before_parameters?.image_id} → {item.after_parameters?.image_id} · {item.created_at}</option>)}
        </select></label>
        {comparisons && !comparisons.total && <p>Совместимых завершённых сравнений нет.</p>}
        {comparisons && <>
          <button type="button" disabled={!comparisonOffset || busy} onClick={() => { setComparisonOffset(Math.max(0,comparisonOffset-20)); setComparisonId(""); setComparisons(null); }}>Предыдущие сравнения</button>
          <button type="button" disabled={comparisonOffset+20>=comparisons.total || busy} onClick={() => { setComparisonOffset(comparisonOffset+20); setComparisonId(""); setComparisons(null); }}>Следующие сравнения</button>
        </>}
      </>}
      <label>Комментарий <textarea maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button type="submit" disabled={busy || !sourceId}>Сохранить проверку</button>
    </form>}
    <h4>История проверок</h4>
    {history && <ul>{history.items.map((item) => <li key={item.id}>
      №{item.id} · {item.outcome} · {item.evidence_at} · {item.author} ·
      {item.observation_id ? ` наблюдение №${item.observation_id}` : ` обход №${item.inspection_id}`}
      {item.note ? ` · ${item.note}` : ""}
    </li>)}</ul>}
  </section>;
}
