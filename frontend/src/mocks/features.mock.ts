import type { ProtectedApi } from "../api/ApiContext";
import type {
  ComparisonJob,
  ComparisonResult,
  DemoImageInfo,
  DemoIssue,
  DemoTask,
  Geometry,
  ImagePair,
  MapFeature,
  RecommendationData,
  TaskVerificationData,
  Verification,
  VerificationSource,
  FieldMapApi,
  ImageComparisonApi,
  TaskVerificationApi,
} from "../api/featureTypes";
import {
  checkPeriod,
  inPeriod,
  validateGeometry,
} from "../utils/featureHelpers";
import { createMockImageAnalysisApi } from "./imageAnalysis.mock";

const FIELD = "demo:field:ndvi";
const MAP_KEY = "agrodrone.demo.fieldMap";
const COMPARISON_KEY = "agrodrone.demo.imageComparison";
const WORKFLOW_KEY = "agrodrone.demo.taskVerification";

const assignments = [
  { id: "demo:assignee:1", name: "Тестовый агроном 1" },
  { id: "demo:assignee:2", name: "Тестовый агроном 2" },
];

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
): Geometry => ({
  type: "Polygon",
  coordinates: [
    [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
      [x, y],
    ],
  ],
});

const boundary = rect(0, 0, 0.01, 0.01);

const firstImage: DemoImageInfo = {
  id: "demo:image:multispectral",
  name: "demo_multispectral.tif",
  fieldId: FIELD,
  flightId: "demo:flight:ndvi",
  capturedOn: "2026-08-20",
  areaHa: 0.8,
  geometry: rect(0.001, 0.001, 0.008, 0.008),
};

const repeatImage: DemoImageInfo = {
  id: "demo:image:repeat",
  name: "demo_repeat.tif",
  fieldId: FIELD,
  flightId: "demo:flight:repeat",
  capturedOn: "2026-08-28",
  areaHa: 0.8,
  geometry: rect(0.001, 0.001, 0.008, 0.008),
};

const seedIssue = (id: string): DemoIssue => ({
  id,
  fieldId: FIELD,
  observationId: id.replace("demo:problem:", "demo:observation:"),
  imageId: firstImage.id,
  zoneId: id.replace("demo:problem:", "demo:zone:"),
  status: "open",
  type: "Требует проверки — тестовый тип",
  detectedOn: "2026-08-20",
  ndvi: 0.19,
  areaHa: 0.18,
  geometry: rect(0.002, 0.002, 0.002, 0.002),
});

const seedTask = (id: string, issueId: string, closed: boolean): DemoTask => ({
  id,
  code: id === "demo:task:closed" ? "ДЕМО-ЗАКРЫТО-1" : "ДЕМО-АКТИВНО-1",
  fieldId: FIELD,
  issueId,
  action: "Проверить состояние растений на выделенном участке",
  priority: "normal",
  dueOn: "2026-08-26",
  assigneeId: assignments[0].id,
  createdAt: "2026-08-21T09:00:00Z",
  status: closed ? "closed" : "assigned",
  closedOn: closed ? "2026-08-25" : null,
  resolutionPolicy: true,
});

interface WorkflowStore {
  issues: DemoIssue[];
  tasks: DemoTask[];
  history: Verification[];
}

interface ComparisonStore {
  pairs: ImagePair[];
  jobs: ComparisonJob[];
  results: ComparisonResult[];
}

interface MapStore {
  boundary: Geometry;
  source: string;
}

function error(message: string): never {
  throw new Error(message);
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function prefix(value: unknown, kind: string): value is string {
  return typeof value === "string" && value.startsWith(`demo:${kind}:`);
}

function finiteOrNull(value: unknown): boolean {
  return (
    value === null || (typeof value === "number" && Number.isFinite(value))
  );
}

function validLinks(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (link: unknown) =>
        object(link) &&
        typeof link.id === "string" &&
        link.id.startsWith("demo:") &&
        [
          "field",
          "image",
          "observation",
          "issue",
          "task",
          "comparison",
        ].includes(String(link.kind)),
    )
  );
}

function read<T>(
  key: string,
  initial: () => T,
  valid: (value: unknown) => boolean,
): T {
  let raw: string | null;

  try {
    raw = localStorage.getItem(key);
  } catch {
    return error("Браузер запретил доступ к тестовому хранилищу.");
  }

  if (!raw) return initial();

  try {
    const parsed: unknown = JSON.parse(raw);

    if (object(parsed) && parsed.version === 1 && valid(parsed.value)) {
      return parsed.value as T;
    }
  } catch {
    // Повреждение обрабатывается понятной ошибкой ниже.
  }

  return error(
    `Тестовые данные ${key} повреждены. Используйте сброс этой функции.`,
  );
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, value }));
  } catch {
    error("Не удалось сохранить тестовые данные в браузере.");
  }
}

function wait(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Запрос отменён", "AbortError"));
      return;
    }

    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("Запрос отменён", "AbortError"));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, 150);

    signal?.addEventListener("abort", abort, { once: true });
  });
}

function day(value: string, offset: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function dateValid(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function validGeo(value: unknown): boolean {
  try {
    validateGeometry(value);
    return true;
  } catch {
    return false;
  }
}

function sourcesFor(task: DemoTask): VerificationSource[] {
  if (!task.closedOn || task.id === "demo:task:no-sources") {
    return [];
  }

  const base = task.closedOn;

  return [
    {
      id: `${task.id}:observation:new`,
      kind: "observation",
      fieldId: FIELD,
      date: day(base, 3),
      label: "Новое тестовое наблюдение",
      eligible: true,
      reason: null,
    },
    {
      id: `${task.id}:inspection:new`,
      kind: "inspection",
      fieldId: FIELD,
      date: day(base, 4),
      label: "Новый тестовый наземный обход",
      eligible: true,
      reason: null,
    },
    {
      id: `${task.id}:other`,
      kind: "observation",
      fieldId: "demo:field:other",
      date: day(base, 5),
      label: "Запись другого поля",
      eligible: false,
      reason: "Другое поле",
    },
    {
      id: `${task.id}:old`,
      kind: "inspection",
      fieldId: FIELD,
      date: day(base, -1),
      label: "Обход до закрытия",
      eligible: false,
      reason: "Дата раньше закрытия",
    },
    {
      id: `${task.id}:unknown`,
      kind: "observation",
      fieldId: null,
      date: null,
      label: "Неполные сведения",
      eligible: false,
      reason: "Неизвестны поле и дата",
    },
  ];
}

function workflowInitial(): WorkflowStore {
  const task = seedTask("demo:task:closed", "demo:problem:closed", true);

  const sources = sourcesFor(task);

  return {
    issues: [
      seedIssue("demo:problem:free"),
      seedIssue("demo:problem:active"),
      seedIssue("demo:problem:closed"),
      seedIssue("demo:problem:no-sources"),
    ],
    tasks: [
      seedTask("demo:task:active", "demo:problem:active", false),
      task,
      {
        ...seedTask("demo:task:no-sources", "demo:problem:no-sources", true),
        code: "ДЕМО-БЕЗ-ИСТОЧНИКОВ",
      },
    ],
    history: [
      {
        id: "demo:verification:seed1",
        taskId: task.id,
        createdAt: "2026-08-29T10:00:00Z",
        source: sources[0],
        assessment: "insufficient",
        comment: "Первичная тестовая проверка",
        comparisonId: null,
      },
      {
        id: "demo:verification:seed2",
        taskId: task.id,
        createdAt: "2026-08-30T10:00:00Z",
        source: sources[1],
        assessment: "unchanged",
        comment: "Повторный тестовый обход",
        comparisonId: null,
      },
    ],
  };
}

function workflowValid(value: unknown): boolean {
  if (
    !object(value) ||
    !Array.isArray(value.issues) ||
    !Array.isArray(value.tasks) ||
    !Array.isArray(value.history)
  ) {
    return false;
  }

  return (
    value.issues.every(
      (item: unknown) =>
        object(item) &&
        prefix(item.id, "problem") &&
        item.fieldId === FIELD &&
        prefix(item.observationId, "observation") &&
        prefix(item.imageId, "image") &&
        prefix(item.zoneId, "zone") &&
        (item.status === "open" || item.status === "resolved") &&
        typeof item.type === "string" &&
        dateValid(item.detectedOn) &&
        validGeo(item.geometry) &&
        finiteOrNull(item.ndvi) &&
        finiteOrNull(item.areaHa),
    ) &&
    value.tasks.every(
      (item: unknown) =>
        object(item) &&
        prefix(item.id, "task") &&
        item.fieldId === FIELD &&
        typeof item.action === "string" &&
        typeof item.code === "string" &&
        prefix(item.issueId, "problem") &&
        (item.priority === "normal" || item.priority === "high") &&
        dateValid(item.dueOn) &&
        typeof item.createdAt === "string" &&
        assignments.some((a) => a.id === item.assigneeId) &&
        (item.status === "assigned" || item.status === "closed") &&
        (item.closedOn === null || dateValid(item.closedOn)) &&
        typeof item.resolutionPolicy === "boolean",
    ) &&
    value.history.every(
      (item: unknown) =>
        object(item) &&
        prefix(item.id, "verification") &&
        prefix(item.taskId, "task") &&
        typeof item.createdAt === "string" &&
        object(item.source) &&
        typeof item.source.id === "string" &&
        ["observation", "inspection"].includes(String(item.source.kind)) &&
        typeof item.source.label === "string" &&
        typeof item.source.eligible === "boolean" &&
        (item.source.date === null || dateValid(item.source.date)) &&
        ["improved", "unchanged", "worsened", "insufficient"].includes(
          String(item.assessment),
        ) &&
        typeof item.comment === "string",
    )
  );
}

function workflowRead(): WorkflowStore {
  return read(WORKFLOW_KEY, workflowInitial, workflowValid);
}

function comparisonRead(): ComparisonStore {
  return read(
    COMPARISON_KEY,
    () => ({ pairs: [], jobs: [], results: [] }),
    (value) =>
      object(value) &&
      Array.isArray(value.pairs) &&
      value.pairs.every(
        (pair: unknown) =>
          object(pair) &&
          prefix(pair.id, "pair") &&
          pair.fieldId === FIELD &&
          object(pair.before) &&
          object(pair.after) &&
          prefix(pair.before.id, "image") &&
          prefix(pair.after.id, "image") &&
          dateValid(pair.before.capturedOn) &&
          dateValid(pair.after.capturedOn) &&
          typeof pair.title === "string" &&
          typeof pair.before.name === "string" &&
          typeof pair.after.name === "string" &&
          (pair.before.geometry === null || validGeo(pair.before.geometry)) &&
          (pair.after.geometry === null || validGeo(pair.after.geometry)),
      ) &&
      Array.isArray(value.jobs) &&
      value.jobs.every(
        (job: unknown) =>
          object(job) &&
          prefix(job.id, "comparison") &&
          prefix(job.pairId, "pair") &&
          job.fieldId === FIELD &&
          typeof job.createdAt === "string" &&
          ["queued", "processing", "completed", "failed"].includes(
            String(job.status),
          ) &&
          ["success", "failure", "slow"].includes(String(job.demoScenario)),
      ) &&
      Array.isArray(value.results) &&
      value.results.every(
        (result: unknown) =>
          object(result) &&
          prefix(result.id, "comparison") &&
          prefix(result.pairId, "pair") &&
          result.fieldId === FIELD &&
          finiteOrNull(result.beforeNdvi) &&
          finiteOrNull(result.afterNdvi) &&
          finiteOrNull(result.validOverlapShare) &&
          finiteOrNull(result.overlapHa) &&
          validGeo(result.intersection) &&
          Array.isArray(result.features) &&
          result.features.every(
            (feature: unknown) =>
              object(feature) &&
              typeof feature.id === "string" &&
              typeof feature.layer === "string" &&
              typeof feature.title === "string" &&
              typeof feature.color === "string" &&
              validLinks(feature.links) &&
              finiteOrNull(feature.ndvi) &&
              finiteOrNull(feature.areaHa) &&
              (feature.geometry === null || validGeo(feature.geometry)),
          ),
      ),
  );
}

function mapRead(): MapStore {
  return read(
    MAP_KEY,
    () => ({
      boundary,
      source: "Синтетический тестовый контур",
    }),
    (value) =>
      object(value) &&
      validGeo(value.boundary) &&
      typeof value.source === "string",
  );
}

function makePair(
  id: string,
  title: string,
  scenario: ImagePair["scenario"],
  after = repeatImage,
): ImagePair {
  const partial = scenario === "partial";

  return {
    id,
    title,
    fieldId: FIELD,
    before: structuredClone(firstImage),
    after: partial
      ? {
          ...after,
          id: "demo:image:partial",
          geometry: rect(0.006, 0.003, 0.007, 0.006),
        }
      : structuredClone(after),
    available: scenario !== "unsupported",
    reason:
      scenario === "unsupported"
        ? "Нет подтверждённой пространственной сопоставимости"
        : null,
    intersection:
      scenario === "unsupported"
        ? null
        : partial
          ? rect(0.006, 0.003, 0.003, 0.006)
          : rect(0.001, 0.001, 0.008, 0.008),
    overlapHa: partial ? 0.2 : scenario === "unsupported" ? null : 0.8,
    scenario,
  };
}

function pairsFor(store: WorkflowStore, saved: ComparisonStore): ImagePair[] {
  const pairs = [
    makePair("demo:pair:improvement", "Улучшение NDVI", "improvement"),
    makePair("demo:pair:decline", "Ухудшение NDVI", "decline"),
    makePair("demo:pair:partial", "Частичное пересечение", "partial"),
    makePair("demo:pair:unsupported", "Несопоставимая пара", "unsupported"),
    {
      ...makePair(
        "demo:pair:poor",
        "Недостаточно пригодных пикселей",
        "unsupported",
      ),
      reason: "Недостаточно пригодных пикселей в пересечении",
    },
  ];

  for (const task of store.tasks.filter((item) => item.closedOn)) {
    const after: DemoImageInfo = {
      ...repeatImage,
      id: `demo:image:followup:${task.id}`,
      name: `demo_followup_${task.code}.tif`,
      capturedOn: day(task.closedOn!, 2),
    };

    pairs.push(
      makePair(
        `demo:pair:task:${task.id}`,
        `Повторное обследование ${task.code}`,
        "improvement",
        after,
      ),
    );
  }

  for (const pair of saved.pairs) {
    if (!pairs.some((item) => item.id === pair.id)) {
      pairs.push(pair);
    }
  }

  return pairs;
}

function makeResult(job: ComparisonJob, pair: ImagePair): ComparisonResult {
  if (!pair.intersection) {
    return error("У пары отсутствует подтверждённое пересечение.");
  }

  const polygons =
    pair.intersection.type === "Polygon"
      ? pair.intersection.coordinates
      : pair.intersection.coordinates[0];

  const xs = polygons[0].map((point) => point[0]);
  const ys = polygons[0].map((point) => point[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...xs) - x;
  const height = Math.max(...ys) - y;

  const feature = (
    id: string,
    layer: string,
    title: string,
    color: string,
    geometry: Geometry | null,
    clip = false,
  ): MapFeature => ({
    id,
    layer,
    title,
    color,
    geometry,
    clip,
    date: pair.after.capturedOn,
    ndvi: null,
    areaHa: null,
    links: [],
  });

  return {
    id: job.id,
    pairId: pair.id,
    fieldId: FIELD,
    beforeNdvi:
      pair.scenario === "partial"
        ? -0.1
        : pair.scenario === "decline"
          ? 0.51
          : 0.22,
    afterNdvi:
      pair.scenario === "partial"
        ? 0.08
        : pair.scenario === "decline"
          ? 0.16
          : 0.51,
    validOverlapShare: pair.scenario === "partial" ? 0.64 : 0.92,
    overlapHa: pair.overlapHa,
    intersection: pair.intersection,
    features: [
      {
        ...feature(
          "before",
          "before",
          "Контур первого снимка",
          "#397ca8",
          pair.before.geometry,
        ),
        links: [{ kind: "image", id: pair.before.id }],
      },
      {
        ...feature(
          "after",
          "after",
          "Контур повторного снимка",
          "#8351a0",
          pair.after.geometry,
        ),
        links: [{ kind: "image", id: pair.after.id }],
      },
      feature(
        "overlap",
        "overlap",
        "Область пересечения",
        "#789087",
        pair.intersection,
      ),
      feature(
        "better",
        "improvement",
        "Улучшение — тестовая зона",
        "#3d8c57",
        rect(x + width * 0.08, y + height * 0.1, width * 0.4, height * 0.7),
        true,
      ),
      feature(
        "worse",
        "decline",
        "Ухудшение — тестовая зона",
        "#bb6550",
        rect(x + width * 0.53, y + height * 0.1, width * 0.35, height * 0.35),
        true,
      ),
      feature(
        "nodata",
        "insufficient",
        "Недостаточные данные",
        "#8c9395",
        rect(x + width * 0.53, y + height * 0.52, width * 0.35, height * 0.3),
        true,
      ),
    ],
  };
}

export function createFeatureMocks(api: ProtectedApi): {
  map: FieldMapApi;
  comparison: ImageComparisonApi;
  workflow: TaskVerificationApi;
} {
  function requireRole(roles: string[]) {
    if (
      !api.write ||
      !api.roles?.some((role) => role === "admin" || roles.includes(role))
    ) {
      error("Недостаточно прав для этого действия.");
    }
  }

  async function synced(signal?: AbortSignal): Promise<WorkflowStore> {
    const store = workflowRead();
    const analysis = createMockImageAnalysisApi(api);
    const observations = await analysis.getObservations(firstImage.id, signal);

    let changed = false;

    for (const observation of observations) {
      const id = observation.id.replace("demo:observation:", "demo:problem:");

      if (store.issues.some((issue) => issue.id === id)) continue;

      const result = await analysis.getResult(observation.analysis_id, signal);

      const zone = result.zones.find((item) => item.id === observation.zone_id);

      if (!zone) continue;

      const points = zone.preview_polygon.map(([px, py]) => [
        0.001 + px * 0.008,
        0.009 - py * 0.008,
      ]);

      points.push([...points[0]]);

      store.issues.push({
        id,
        fieldId: FIELD,
        observationId: observation.id,
        imageId: firstImage.id,
        zoneId: zone.id,
        status: "open",
        type: observation.issue_name,
        detectedOn: observation.created_at.slice(0, 10),
        ndvi: observation.ndvi,
        areaHa: observation.area_ha,
        geometry: { type: "Polygon", coordinates: [points] },
      });

      changed = true;
    }

    if (changed) write(WORKFLOW_KEY, store);

    return store;
  }

  function bundle(store: WorkflowStore, id: string): TaskVerificationData {
    const task = store.tasks.find((item) => item.id === id);

    if (!task) return error("Тестовое поручение не найдено.");

    const issue = store.issues.find((item) => item.id === task.issueId);

    if (!issue) return error("Тестовая проблема не найдена.");

    const history = store.history.filter((item) => item.taskId === id);

    const last = history[history.length - 1];

    const canResolve =
      task.status === "closed" &&
      issue.status === "open" &&
      task.resolutionPolicy &&
      last?.source.kind === "inspection" &&
      last.assessment === "improved";

    let comparisons: ComparisonResult[] = [];

    try {
      const saved = comparisonRead();

      comparisons = saved.results.filter((result) =>
        saved.pairs.some(
          (pair) =>
            pair.id === result.pairId &&
            pair.fieldId === task.fieldId &&
            task.closedOn !== null &&
            pair.before.capturedOn <= task.closedOn &&
            pair.after.capturedOn > task.closedOn,
        ),
      );
    } catch {
      // Повреждение сравнений не блокирует проверку без сравнения.
    }

    return {
      task,
      issue,
      sources: sourcesFor(task),
      history,
      comparisons,
      canResolve,
      resolveReason: canResolve
        ? "Mock API разрешил отдельное подтверждение после проверки наземным обходом."
        : "Устранение не разрешено Mock API: требуется закрытое поручение, разрешающая политика и последняя проверка «Улучшение» по подходящему наземному обходу.",
    };
  }

  function advance(store: ComparisonStore, job: ComparisonJob): ComparisonJob {
    if (job.status === "completed" || job.status === "failed") {
      return job;
    }

    const elapsed = Date.now() - Date.parse(job.createdAt);

    if (elapsed < 800) {
      job.status = "queued";
    } else if (elapsed < (job.demoScenario === "slow" ? 8500 : 2700)) {
      job.status = "processing";
    } else {
      job.status = job.demoScenario === "failure" ? "failed" : "completed";

      job.error =
        job.status === "failed"
          ? "Воспроизводимая тестовая ошибка сравнения. Выберите успешный сценарий и повторите запуск."
          : null;

      if (
        job.status === "completed" &&
        !store.results.some((result) => result.id === job.id)
      ) {
        const pair = store.pairs.find((item) => item.id === job.pairId);

        if (!pair) {
          return error("Исходная пара сравнения не найдена.");
        }

        store.results.push(makeResult(job, pair));
      }
    }

    write(COMPARISON_KEY, store);
    return structuredClone(job);
  }

  function remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      error("Не удалось сбросить тестовые данные.");
    }
  }

  return {
    map: {
      available: true,

      async getMap(period, scenario, signal) {
        checkPeriod(period);
        await wait(signal);

        if (scenario === "failure") {
          return error(
            "Тестовая ошибка загрузки карты. Выберите обычный сценарий и повторите запрос.",
          );
        }

        if (scenario === "none") {
          return {
            fieldId: FIELD,
            name: "Демонстрационный участок",
            code: "ДЕМО-NDVI",
            source: "Не указано",
            features: [],
            message: "Геопривязка не указана",
          };
        }

        const map = mapRead();

        const features: MapFeature[] = [
          {
            id: "boundary",
            layer: "boundary",
            title: "Граница тестового участка",
            color: "#306b54",
            geometry: map.boundary,
            date: null,
            areaHa: null,
            ndvi: null,
            links: [],
          },
        ];

        let message: string | null = null;

        if (scenario !== "boundary_only") {
          for (const image of [firstImage, repeatImage]) {
            if (!inPeriod(image.capturedOn, period)) continue;

            features.push({
              id: image.id,
              layer: "footprint",
              title: image.name,
              color: "#397ca8",
              geometry: scenario === "ungeoreferenced" ? null : image.geometry,
              date: image.capturedOn,
              areaHa: image.areaHa,
              ndvi: null,
              links: [{ kind: "image", id: image.id }],
            });
          }

          if (scenario !== "ungeoreferenced") {
            try {
              const state = await synced(signal);

              for (const issue of state.issues) {
                if (!inPeriod(issue.detectedOn, period)) continue;

                features.push({
                  id: issue.zoneId,
                  layer: "zone",
                  title: issue.type,
                  color: issue.status === "resolved" ? "#799075" : "#b78c39",
                  geometry: issue.geometry,
                  date: issue.detectedOn,
                  areaHa: issue.areaHa,
                  ndvi: issue.ndvi,
                  issueType: issue.type,
                  links: [
                    { kind: "image", id: issue.imageId },
                    { kind: "observation", id: issue.observationId },
                    { kind: "issue", id: issue.id },
                  ],
                });
              }
            } catch (caught: unknown) {
              message =
                caught instanceof Error
                  ? caught.message
                  : "Зоны временно недоступны.";
            }
          } else {
            message =
              "У тестовых снимков геопривязка не указана. Граница поля сохранена.";
          }
        }

        if (features.length === 1 && scenario !== "boundary_only") {
          message =
            message ??
            "За выбранный период снимки и зоны отсутствуют. Граница отображается.";
        }

        return {
          fieldId: FIELD,
          name: "Демонстрационный участок",
          code: "ДЕМО-NDVI",
          source: map.source,
          features,
          message,
        };
      },

      async saveBoundary(geometry, source, confirmed, signal) {
        requireRole(["agronomist"]);
        const checked = validateGeometry(geometry);

        if (!confirmed || !source.trim() || source.trim().length > 120) {
          error("Укажите источник границы и подтвердите сохранение.");
        }

        await wait(signal);

        write(MAP_KEY, {
          boundary: checked,
          source: source.trim(),
        });
      },

      async reset(signal) {
        requireRole(["agronomist"]);
        await wait(signal);
        remove(MAP_KEY);
      },
    },

    comparison: {
      available: true,

      async getPairs(scenario, signal) {
        await wait(signal);

        if (scenario === "failure") {
          return error("Тестовая ошибка загрузки пар.");
        }

        if (scenario === "empty") return [];

        return pairsFor(workflowRead(), comparisonRead());
      },

      async start(pairId, scenario, signal) {
        requireRole(["operator", "agronomist"]);
        await wait(signal);

        if (!["success", "failure", "slow"].includes(scenario)) {
          error("Неизвестный тестовый сценарий.");
        }

        const store = comparisonRead();
        const pair = pairsFor(workflowRead(), store).find(
          (item) => item.id === pairId,
        );

        if (!pair?.available || !pair.intersection) {
          error(pair?.reason ?? "Сравнение пары недоступно.");
        }

        const active = store.jobs.find(
          (job) =>
            job.pairId === pairId &&
            (job.status === "queued" || job.status === "processing"),
        );

        if (
          active &&
          ["queued", "processing"].includes(advance(store, active).status)
        ) {
          error("Сравнение этой пары уже выполняется.");
        }

        if (!store.pairs.some((item) => item.id === pairId)) {
          store.pairs.push(structuredClone(pair));
        }

        const job: ComparisonJob = {
          id: `demo:comparison:${crypto.randomUUID()}`,
          pairId,
          fieldId: FIELD,
          status: "queued",
          createdAt: new Date().toISOString(),
          error: null,
          demoScenario: scenario,
        };

        store.jobs.push(job);
        write(COMPARISON_KEY, store);

        return structuredClone(job);
      },

      async getStatus(id, signal) {
        await wait(signal);

        const store = comparisonRead();
        const job = store.jobs.find((item) => item.id === id);

        if (!job) return error("Сравнение не найдено.");

        return advance(store, job);
      },

      async getLatest(pairId, signal) {
        await wait(signal);

        const store = comparisonRead();
        const job = [...store.jobs]
          .reverse()
          .find((item) => item.pairId === pairId);

        return job ? advance(store, job) : null;
      },

      async getResult(id, signal) {
        await wait(signal);

        const result = comparisonRead().results.find((item) => item.id === id);

        return result
          ? structuredClone(result)
          : error("Сохранённый результат не найден.");
      },

      async getSaved(signal) {
        await wait(signal);
        return structuredClone(comparisonRead().results);
      },

      async reset(signal) {
        requireRole(["operator", "agronomist"]);
        await wait(signal);
        remove(COMPARISON_KEY);
      },
    },

    workflow: {
      available: true,

      async getIssues(signal) {
        await wait(signal);
        return structuredClone((await synced(signal)).issues);
      },

      async getRecommendation(id, signal): Promise<RecommendationData> {
        await wait(signal);

        const store = await synced(signal);
        const issue = store.issues.find((item) => item.id === id);

        if (!issue) {
          return error("Демонстрационная проблема не найдена.");
        }

        return {
          issue: structuredClone(issue),
          action:
            "Провести осмотр выделенной зоны и уточнить причину изменения состояния растений",
          reason:
            "Условное тестовое предложение. Причина проблемы должна быть подтверждена специалистом.",
          evidence: [issue.observationId, issue.imageId, issue.zoneId],
          priority: "normal",
          activeTask:
            store.tasks.find(
              (task) => task.issueId === id && task.status !== "closed",
            ) ?? null,
          assignees: assignments,
        };
      },

      async createTask(input, signal) {
        requireRole(["agronomist"]);
        await wait(signal);

        const store = await synced(signal);
        const issue = store.issues.find((item) => item.id === input.issueId);

        if (!issue || issue.status !== "open") {
          return error("Открытая тестовая проблема не найдена.");
        }

        if (
          !input.confirmed ||
          !input.action.trim() ||
          input.action.length > 2000 ||
          !["normal", "high"].includes(input.priority) ||
          !dateValid(input.dueOn) ||
          input.dueOn < new Date().toISOString().slice(0, 10) ||
          !assignments.some((item) => item.id === input.assigneeId)
        ) {
          return error(
            "Проверьте действие, приоритет, исполнителя, срок и подтверждение.",
          );
        }

        if (input.demoFail) {
          return error(
            "Тестовая ошибка создания поручения. Данные не сохранены.",
          );
        }

        const existing = store.tasks.find(
          (task) => task.issueId === input.issueId && task.status !== "closed",
        );

        if (existing) return structuredClone(existing);

        const task: DemoTask = {
          id: `demo:task:${crypto.randomUUID()}`,
          code: `ДЕМО-${store.tasks.length + 1}`,
          fieldId: FIELD,
          issueId: issue.id,
          action: input.action.trim(),
          priority: input.priority,
          dueOn: input.dueOn,
          assigneeId: input.assigneeId,
          createdAt: new Date().toISOString(),
          closedOn: null,
          status: "assigned",
          resolutionPolicy: true,
        };

        store.tasks.push(task);
        write(WORKFLOW_KEY, store);

        return structuredClone(task);
      },

      async getTask(id, signal) {
        await wait(signal);
        return structuredClone(bundle(await synced(signal), id));
      },

      async closeTask(id, date, confirmed, fail, signal) {
        requireRole(["agronomist"]);
        await wait(signal);

        const store = await synced(signal);
        const task = store.tasks.find((item) => item.id === id);

        if (
          !task ||
          !dateValid(date) ||
          date < task.createdAt.slice(0, 10) ||
          !confirmed
        ) {
          return error("Проверьте дату закрытия и подтверждение.");
        }

        if (fail) {
          return error("Тестовая ошибка закрытия. Поручение не изменено.");
        }

        if (task.status === "closed") {
          if (task.closedOn !== date) {
            error("Дата закрытого поручения не изменяется этим действием.");
          }

          return;
        }

        task.status = "closed";
        task.closedOn = date;

        write(WORKFLOW_KEY, store);
      },

      async verify(input, signal) {
        requireRole(["agronomist"]);
        await wait(signal);

        const store = await synced(signal);
        const data = bundle(store, input.taskId);
        const source = data.sources.find((item) => item.id === input.sourceId);

        if (
          data.task.status !== "closed" ||
          !source?.eligible ||
          source.fieldId !== data.task.fieldId ||
          !source.date ||
          !data.task.closedOn ||
          source.date <= data.task.closedOn ||
          !input.confirmed ||
          input.comment.length > 2000 ||
          !["improved", "unchanged", "worsened", "insufficient"].includes(
            input.assessment,
          )
        ) {
          error(
            "Выберите допустимый источник после закрытия того же поля, оценку и подтверждение.",
          );
        }

        if (input.comparisonId) {
          const saved = comparisonRead();
          const result = data.comparisons.find(
            (item) => item.id === input.comparisonId,
          );

          const pair = saved.pairs.find((item) => item.id === result?.pairId);

          if (!result || !pair || pair.after.capturedOn > source.date) {
            error(
              "Сравнение не соответствует полю или периоду источника проверки.",
            );
          }
        }

        if (input.demoFail) {
          error("Тестовая ошибка сохранения проверки. История не изменена.");
        }

        const existing = data.history.find(
          (item) =>
            item.source.id === source.id &&
            item.assessment === input.assessment &&
            item.comment === input.comment.trim() &&
            item.comparisonId === input.comparisonId,
        );

        if (existing) return structuredClone(existing);

        const verification: Verification = {
          id: `demo:verification:${crypto.randomUUID()}`,
          taskId: input.taskId,
          source: structuredClone(source),
          assessment: input.assessment,
          comment: input.comment.trim(),
          comparisonId: input.comparisonId,
          createdAt: new Date().toISOString(),
        };

        store.history.push(verification);
        write(WORKFLOW_KEY, store);

        return structuredClone(verification);
      },

      async resolve(id, confirmed, fail, signal) {
        requireRole(["agronomist"]);
        await wait(signal);

        const store = await synced(signal);

        if (!confirmed || !bundle(store, id).canResolve) {
          return error("Mock API не разрешил устранение проблемы.");
        }

        if (fail) {
          return error(
            "Тестовая ошибка подтверждения устранения. Статус не изменён.",
          );
        }

        const issue = store.issues.find(
          (item) => item.id === bundle(store, id).issue.id,
        );

        if (!issue) return error("Проблема не найдена.");

        issue.status = "resolved";
        write(WORKFLOW_KEY, store);
      },

      async getImage(id, signal) {
        await wait(signal);

        const pairs = pairsFor(workflowRead(), comparisonRead());

        const image = [
          firstImage,
          repeatImage,
          ...pairs.flatMap((pair) => [pair.before, pair.after]),
        ].find((item) => item.id === id);

        return image
          ? structuredClone(image)
          : error("Тестовый снимок не найден.");
      },

      async reset(signal) {
        requireRole(["agronomist"]);
        await wait(signal);
        remove(WORKFLOW_KEY);
      },
    },
  };
}
