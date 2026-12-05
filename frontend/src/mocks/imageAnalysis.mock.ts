import type { ProtectedApi } from "../api/ApiContext";
import type {
  AnalysisImage,
  AnalysisMetadata,
  AnalysisObservation,
  AnalysisZone,
  ChannelProfile,
  DemoAnalysisScenario,
  ImageAnalysisApi,
  ImageAnalysisJob,
  ImageAnalysisResult,
} from "../api/imageAnalysis";

const STORAGE_KEY = "agrodrone.demo.imageAnalysis";
const VERSION = 1;

const profile: ChannelProfile = {
  id: "demo:profile:red3-nir4",
  name: "Тестовый профиль RED 3 / NIR 4",
  red_band: 3,
  nir_band: 4,
  confirmed: true,
};

const issueTypes = [
  {
    code: "demo:issue:water",
    name: "Водный стресс — тестовый тип",
  },
  {
    code: "demo:issue:leaf",
    name: "Повреждение листьев — тестовый тип",
  },
  {
    code: "demo:issue:review",
    name: "Требует проверки — тестовый тип",
  },
];

function demoImage(id: string, name: string, type: string): AnalysisImage {
  return {
    id,
    origin: "demo",
    image_id: null,
    flight_id: "demo:flight:ndvi",
    field_id: "demo:field:ndvi",
    field_name: "Демонстрационный участок",
    name,
    content_type: type,
    size_bytes: 8_388_608,
    captured_at: "2026-08-20T09:00:00Z",
    uploaded_at: "2026-08-20T09:30:00Z",
  };
}

const images: AnalysisImage[] = [
  demoImage("demo:image:multispectral", "demo_multispectral.tif", "image/tiff"),
  demoImage("demo:image:rgb", "demo_rgb.jpg", "image/jpeg"),
  demoImage("demo:image:no-nir", "demo_without_nir.tif", "image/tiff"),
  demoImage("demo:image:unknown", "demo_unknown.tif", "image/tiff"),
];

type StoredJob = ImageAnalysisJob & {
  demo_scenario: DemoAnalysisScenario;
};

interface Store {
  version: number;
  jobs: StoredJob[];
  results: ImageAnalysisResult[];
  observations: AnalysisObservation[];
}

function fail(code: string, message: string): never {
  const error = new Error(message);
  error.name = code;
  throw error;
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function ndvi(value: unknown): boolean {
  return value === null || (finite(value) && value >= -1 && value <= 1);
}

function area(value: unknown): boolean {
  return value === null || (finite(value) && value >= 0);
}

function timestamp(value: unknown): boolean {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function demoId(value: unknown, prefix: string): value is string {
  return typeof value === "string" && value.startsWith(`demo:${prefix}:`);
}

function knownImage(value: unknown): boolean {
  return images.some((image) => image.id === value);
}

function isJob(value: unknown): value is StoredJob {
  if (!isObject(value)) return false;

  return (
    demoId(value.id, "analysis") &&
    knownImage(value.source_id) &&
    ["queued", "processing", "completed", "failed"].includes(
      String(value.status),
    ) &&
    value.profile_id === profile.id &&
    finite(value.threshold) &&
    value.threshold >= -1 &&
    value.threshold <= 1 &&
    timestamp(value.created_at) &&
    (value.finished_at === null || timestamp(value.finished_at)) &&
    (value.error === null || typeof value.error === "string") &&
    ["success", "failure", "empty", "slow"].includes(
      String(value.demo_scenario),
    )
  );
}

function isZone(value: unknown): value is AnalysisZone {
  if (!isObject(value)) return false;

  return (
    demoId(value.id, "zone") &&
    demoId(value.analysis_id, "analysis") &&
    knownImage(value.source_id) &&
    ndvi(value.mean_ndvi) &&
    area(value.area_ha) &&
    Array.isArray(value.preview_polygon) &&
    value.preview_polygon.length >= 3 &&
    value.preview_polygon.every(
      (point: unknown) =>
        Array.isArray(point) &&
        point.length === 2 &&
        point.every(
          (coordinate: unknown) =>
            finite(coordinate) && coordinate >= 0 && coordinate <= 1,
        ),
    )
  );
}

function isResult(value: unknown): value is ImageAnalysisResult {
  if (
    !isObject(value) ||
    !isObject(value.profile) ||
    !isObject(value.preview)
  ) {
    return false;
  }

  return (
    demoId(value.analysis_id, "analysis") &&
    knownImage(value.source_id) &&
    ndvi(value.mean_ndvi) &&
    (value.valid_pixel_share === null ||
      (finite(value.valid_pixel_share) &&
        value.valid_pixel_share >= 0 &&
        value.valid_pixel_share <= 1)) &&
    value.profile.id === profile.id &&
    value.profile.name === profile.name &&
    value.profile.red_band === 3 &&
    value.profile.nir_band === 4 &&
    value.profile.confirmed === true &&
    finite(value.threshold) &&
    value.threshold >= -1 &&
    value.threshold <= 1 &&
    value.preview.kind === "schematic" &&
    value.preview.width === 1000 &&
    value.preview.height === 600 &&
    Array.isArray(value.zones) &&
    value.zones.every(isZone)
  );
}

function isObservation(value: unknown): value is AnalysisObservation {
  if (!isObject(value)) return false;

  return (
    value.origin === "demo" &&
    demoId(value.id, "observation") &&
    demoId(value.analysis_id, "analysis") &&
    knownImage(value.source_id) &&
    demoId(value.zone_id, "zone") &&
    value.field_id === "demo:field:ndvi" &&
    value.flight_id === "demo:flight:ndvi" &&
    typeof value.fragment_code === "string" &&
    value.fragment_code.length > 0 &&
    value.fragment_code.length <= 120 &&
    ndvi(value.ndvi) &&
    area(value.area_ha) &&
    timestamp(value.created_at) &&
    typeof value.comment === "string" &&
    value.comment.length <= 1000 &&
    issueTypes.some(
      (type) =>
        type.code === value.issue_type && type.name === value.issue_name,
    )
  );
}

function isStore(value: unknown): value is Store {
  if (
    !isObject(value) ||
    value.version !== VERSION ||
    !Array.isArray(value.jobs) ||
    !value.jobs.every(isJob) ||
    !Array.isArray(value.results) ||
    !value.results.every(isResult) ||
    !Array.isArray(value.observations) ||
    !value.observations.every(isObservation)
  ) {
    return false;
  }

  const jobs = value.jobs as StoredJob[];
  const results = value.results as ImageAnalysisResult[];
  const observations = value.observations as AnalysisObservation[];

  return (
    new Set(jobs.map((job) => job.id)).size === jobs.length &&
    results.every(
      (result) =>
        jobs.some(
          (job) =>
            job.id === result.analysis_id &&
            job.source_id === result.source_id &&
            job.status === "completed",
        ) &&
        result.zones.every(
          (zone) =>
            zone.analysis_id === result.analysis_id &&
            zone.source_id === result.source_id,
        ),
    ) &&
    observations.every((observation) =>
      results.some(
        (result) =>
          result.analysis_id === observation.analysis_id &&
          result.source_id === observation.source_id &&
          result.zones.some((zone) => zone.id === observation.zone_id),
      ),
    )
  );
}

function readStore(): Store {
  let raw: string | null;

  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return fail(
      "demo_storage_unavailable",
      "Браузер запретил демонстрационное хранилище.",
    );
  }

  if (raw === null) {
    return {
      version: VERSION,
      jobs: [],
      results: [],
      observations: [],
    };
  }

  try {
    const value: unknown = JSON.parse(raw);

    if (isStore(value)) {
      return value;
    }
  } catch {
    // Повреждённый JSON обрабатывается ниже.
  }

  return fail(
    "demo_storage_corrupt",
    "Демонстрационные данные повреждены или имеют другую версию. Сбросьте тестовые данные.",
  );
}

function writeStore(store: Store): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    fail(
      "demo_storage_unavailable",
      "Не удалось сохранить тестовые данные. Проверьте доступ к хранилищу браузера.",
    );
  }
}

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Запрос отменён", "AbortError");
  }
}

function delay(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Запрос отменён", "AbortError"));
      return;
    }

    const cancel = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(new DOMException("Запрос отменён", "AbortError"));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, 180);

    signal?.addEventListener("abort", cancel, { once: true });
  });
}

function metadata(image: AnalysisImage): AnalysisMetadata {
  const demo = images.find((item) => item.id === image.id);

  if (image.origin !== "demo" || !demo) {
    return {
      image: copy(image),
      georeferenced: null,
      has_red: null,
      has_nir: null,
      ndvi_available: false,
      unavailable_reason:
        "Спектральные метаданные настоящего снимка не подтверждены. Для тестового анализа выберите демонстрационный снимок.",
      issue_types: [],
    };
  }

  const supported = demo.id === "demo:image:multispectral";
  const unknown = demo.id === "demo:image:unknown";

  return {
    image: copy(demo),
    georeferenced: unknown ? null : demo.id !== "demo:image:rgb",
    has_red: unknown ? null : true,
    has_nir: unknown ? null : supported,
    ndvi_available: supported,
    unavailable_reason: supported
      ? null
      : unknown
        ? "Спектральные метаданные и геопривязка неизвестны."
        : "В тестовом снимке отсутствует подтверждённый канал NIR.",
    issue_types: copy(issueTypes),
  };
}

function makeResult(job: StoredJob): ImageAnalysisResult {
  // Заранее заданные тестовые значения.
  // Пиксели и настоящие файлы не анализируются.

  const samples: {
    mean: number;
    area: number | null;
    points: [number, number][];
  }[] = [
    {
      mean: -0.12,
      area: 0.18,
      points: [
        [0.12, 0.18],
        [0.35, 0.15],
        [0.39, 0.42],
        [0.16, 0.46],
      ],
    },
    {
      mean: 0.19,
      area: 0.26,
      points: [
        [0.56, 0.24],
        [0.81, 0.2],
        [0.87, 0.53],
        [0.62, 0.57],
      ],
    },
    {
      mean: 0.31,
      area: null,
      points: [
        [0.32, 0.65],
        [0.56, 0.61],
        [0.61, 0.85],
        [0.37, 0.89],
      ],
    },
  ];

  const zones =
    job.demo_scenario === "empty"
      ? []
      : samples
          .map(
            (sample, index): AnalysisZone => ({
              id: `demo:zone:${job.id.slice("demo:analysis:".length)}:${index + 1}`,
              analysis_id: job.id,
              source_id: job.source_id,
              mean_ndvi: sample.mean,
              area_ha: sample.area,
              preview_polygon: sample.points,
            }),
          )
          .filter(
            (zone) => zone.mean_ndvi !== null && zone.mean_ndvi < job.threshold,
          );

  return {
    analysis_id: job.id,
    source_id: job.source_id,
    mean_ndvi: 0.47,
    valid_pixel_share: 0.93,
    profile: copy(profile),
    threshold: job.threshold,
    preview: {
      kind: "schematic",
      width: 1000,
      height: 600,
    },
    zones,
  };
}

function advance(store: Store, job: StoredJob): StoredJob {
  if (job.status === "completed" || job.status === "failed") {
    return job;
  }

  const elapsed = Date.now() - Date.parse(job.created_at);
  const duration = job.demo_scenario === "slow" ? 8500 : 2700;

  if (elapsed >= duration) {
    job.status = job.demo_scenario === "failure" ? "failed" : "completed";

    job.finished_at = new Date().toISOString();

    job.error =
      job.status === "failed"
        ? "Тестовая ошибка модуля анализа. Выберите успешный сценарий и повторите запуск."
        : null;

    if (
      job.status === "completed" &&
      !store.results.some((item) => item.analysis_id === job.id)
    ) {
      store.results.push(makeResult(job));
    }
  } else {
    job.status = elapsed < 800 ? "queued" : "processing";
  }

  writeStore(store);

  return job;
}

export function createMockImageAnalysisApi(
  api: ProtectedApi,
): ImageAnalysisApi {
  function requireWrite() {
    if (
      !api.write ||
      !api.roles?.some((role) => role === "operator" || role === "admin")
    ) {
      fail(
        "forbidden",
        "Запуск анализа и создание наблюдений доступны оператору и администратору.",
      );
    }
  }

  return {
    mode: "mock",

    async getDemoImages(signal) {
      await delay(signal);
      return copy(images);
    },

    async getMetadata(image, signal) {
      await delay(signal);
      return metadata(image);
    },

    async getProfiles(sourceId, signal) {
      await delay(signal);

      return sourceId === "demo:image:multispectral" ? [copy(profile)] : [];
    },

    async start(input, signal) {
      requireWrite();

      await delay(signal);
      checkAbort(signal);

      const image = images.find((item) => item.id === input.source_id);

      if (!image || !metadata(image).ndvi_available) {
        fail("unsupported", "Анализ этого снимка недоступен.");
      }

      if (
        input.profile_id !== profile.id ||
        !finite(input.threshold) ||
        input.threshold < -1 ||
        input.threshold > 1 ||
        !["success", "failure", "empty", "slow"].includes(input.demo_scenario)
      ) {
        fail(
          "validation_error",
          "Выберите подтверждённый профиль и порог от −1 до 1.",
        );
      }

      const store = readStore();

      const active = store.jobs.find(
        (job) =>
          job.source_id === input.source_id &&
          (job.status === "queued" || job.status === "processing"),
      );

      if (
        active &&
        ["queued", "processing"].includes(advance(store, active).status)
      ) {
        fail("analysis_in_progress", "Анализ этого снимка уже выполняется.");
      }

      const job: StoredJob = {
        id: `demo:analysis:${crypto.randomUUID()}`,
        source_id: image.id,
        profile_id: profile.id,
        threshold: input.threshold,
        demo_scenario: input.demo_scenario,
        status: "queued",
        created_at: new Date().toISOString(),
        finished_at: null,
        error: null,
      };

      store.jobs.push(job);
      writeStore(store);

      return copy(job);
    },

    async getStatus(id, signal) {
      await delay(signal);
      checkAbort(signal);

      const store = readStore();
      const job = store.jobs.find((item) => item.id === id);

      if (!job) {
        fail("not_found", "Демонстрационный анализ не найден.");
      }

      return copy(advance(store, job));
    },

    async getLatest(sourceId, signal) {
      await delay(signal);
      checkAbort(signal);

      if (!knownImage(sourceId)) {
        return null;
      }

      const store = readStore();

      const job = [...store.jobs]
        .reverse()
        .find((item) => item.source_id === sourceId);

      return job ? copy(advance(store, job)) : null;
    },

    async getResult(id, signal) {
      await delay(signal);

      const store = readStore();

      const result = store.results.find((item) => item.analysis_id === id);

      if (!result) {
        fail("result_unavailable", "Результат анализа пока недоступен.");
      }

      return copy(result);
    },

    async getObservations(sourceId, signal) {
      await delay(signal);

      if (!knownImage(sourceId)) {
        return [];
      }

      return copy(
        readStore().observations.filter((item) => item.source_id === sourceId),
      );
    },

    async getPreview(id, signal) {
      await delay(signal);

      if (!readStore().results.some((item) => item.analysis_id === id)) {
        fail("not_found", "Результат анализа не найден.");
      }

      // Демонстрация использует схему, а не файл обследования.
      return null;
    },

    async createObservation(input, signal) {
      requireWrite();

      await delay(signal);
      checkAbort(signal);

      const store = readStore();

      const result = store.results.find(
        (item) => item.analysis_id === input.analysis_id,
      );

      const zone = result?.zones.find((item) => item.id === input.zone_id);

      const issue = issueTypes.find((item) => item.code === input.issue_type);

      if (!result || !zone) {
        fail("not_found", "Зона завершённого анализа не найдена.");
      }

      if (
        input.confirmed !== true ||
        !issue ||
        !input.fragment_code.trim() ||
        input.fragment_code.trim().length > 120 ||
        input.comment.length > 1000
      ) {
        fail(
          "validation_error",
          "Укажите код фрагмента, тип проблемы и подтвердите создание.",
        );
      }

      const existing = store.observations.find(
        (item) =>
          item.analysis_id === result.analysis_id && item.zone_id === zone.id,
      );

      if (existing) {
        return copy(existing);
      }

      const observation: AnalysisObservation = {
        id: `demo:observation:${crypto.randomUUID()}`,
        origin: "demo",
        analysis_id: result.analysis_id,
        source_id: result.source_id,
        zone_id: zone.id,
        field_id: "demo:field:ndvi",
        flight_id: "demo:flight:ndvi",
        fragment_code: input.fragment_code.trim(),
        ndvi: zone.mean_ndvi,
        area_ha: zone.area_ha,
        issue_type: issue.code,
        issue_name: issue.name,
        comment: input.comment.trim(),
        created_at: new Date().toISOString(),
      };

      store.observations.push(observation);
      writeStore(store);

      return copy(observation);
    },

    async resetDemo(signal) {
      requireWrite();

      await delay(signal);
      checkAbort(signal);

      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        fail(
          "demo_storage_unavailable",
          "Не удалось сбросить тестовое хранилище.",
        );
      }
    },
  };
}
