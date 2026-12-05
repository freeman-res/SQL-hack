import type { ProtectedApi } from "./ApiContext";
import { createMockImageAnalysisApi } from "../mocks/imageAnalysis.mock";

// ПРЕДВАРИТЕЛЬНЫЕ контракты.
// Согласовать с Егором перед подключением настоящего HTTP API.

export const FEATURES_MOCK_MODE =
  import.meta.env.VITE_FEATURES_MOCK_MODE === "true";

export type AnalysisStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "unsupported";

export type DemoAnalysisScenario = "success" | "failure" | "empty" | "slow";

export interface AnalysisImage {
  id: string;
  origin: "server" | "demo";
  image_id: number | null;
  flight_id: number | string | null;
  field_id: number | string | null;
  field_name: string | null;
  name: string;
  size_bytes: number | null;
  content_type: string | null;
  captured_at: string | null;
  uploaded_at: string | null;
}

export interface ChannelProfile {
  id: string;
  name: string;
  red_band: number;
  nir_band: number;
  confirmed: boolean;
}

export interface AnalysisMetadata {
  image: AnalysisImage;
  georeferenced: boolean | null;
  has_red: boolean | null;
  has_nir: boolean | null;
  ndvi_available: boolean;
  unavailable_reason: string | null;
  issue_types: {
    code: string;
    name: string;
  }[];
}

export interface StartImageAnalysisInput {
  source_id: string;
  profile_id: string;
  threshold: number;

  // Только настройка демонстрации.
  // В настоящий запрос backend это поле не включать.
  demo_scenario: DemoAnalysisScenario;
}

export interface ImageAnalysisJob {
  id: string;
  source_id: string;
  status: AnalysisStatus;
  profile_id: string;
  threshold: number;
  created_at: string;
  finished_at: string | null;
  error: string | null;
}

export interface AnalysisZone {
  id: string;
  analysis_id: string;
  source_id: string;
  mean_ndvi: number | null;
  area_ha: number | null;

  // Относительные координаты preview: 0..1.
  // Это не географические координаты.
  preview_polygon: [number, number][];
}

export interface ImageAnalysisResult {
  analysis_id: string;
  source_id: string;
  mean_ndvi: number | null;
  valid_pixel_share: number | null;
  profile: ChannelProfile;
  threshold: number;
  preview: {
    kind: "schematic" | "protected";
    width: number;
    height: number;
  };
  zones: AnalysisZone[];
}

export interface CreateZoneObservationInput {
  analysis_id: string;
  zone_id: string;
  fragment_code: string;
  issue_type: string;
  comment: string;
  confirmed: boolean;
}

export interface AnalysisObservation {
  id: string;
  origin: "demo" | "server";
  analysis_id: string;
  source_id: string;
  zone_id: string;
  field_id: string | number;
  flight_id: string | number;
  fragment_code: string;
  ndvi: number | null;
  area_ha: number | null;
  issue_type: string;
  issue_name: string;
  comment: string;
  created_at: string;
}

export interface ImageAnalysisApi {
  readonly mode: "mock" | "server" | "unavailable";

  getDemoImages(signal?: AbortSignal): Promise<AnalysisImage[]>;

  getMetadata(
    image: AnalysisImage,
    signal?: AbortSignal,
  ): Promise<AnalysisMetadata>;

  getProfiles(
    sourceId: string,
    signal?: AbortSignal,
  ): Promise<ChannelProfile[]>;

  start(
    input: StartImageAnalysisInput,
    signal?: AbortSignal,
  ): Promise<ImageAnalysisJob>;

  getStatus(id: string, signal?: AbortSignal): Promise<ImageAnalysisJob>;

  getLatest(
    sourceId: string,
    signal?: AbortSignal,
  ): Promise<ImageAnalysisJob | null>;

  getResult(id: string, signal?: AbortSignal): Promise<ImageAnalysisResult>;

  getPreview(id: string, signal?: AbortSignal): Promise<Blob | null>;

  getObservations(
    sourceId: string,
    signal?: AbortSignal,
  ): Promise<AnalysisObservation[]>;

  createObservation(
    input: CreateZoneObservationInput,
    signal?: AbortSignal,
  ): Promise<AnalysisObservation>;

  resetDemo(signal?: AbortSignal): Promise<void>;
}

export function canManageImageAnalysis(api: ProtectedApi): boolean {
  return Boolean(
    api.write &&
    api.roles?.some((role) => role === "operator" || role === "admin"),
  );
}

export const ANALYSIS_STATUS_LABELS: Record<AnalysisStatus, string> = {
  queued: "Ожидает обработки",
  processing: "Выполняется анализ",
  completed: "Анализ завершён",
  failed: "Ошибка анализа",
  unsupported: "Анализ недоступен",
};

export function getImageAnalysisApi(api: ProtectedApi): ImageAnalysisApi {
  if (FEATURES_MOCK_MODE) {
    return createMockImageAnalysisApi(api);
  }

  // Здесь Егор подключит настоящий адаптер через ProtectedApi.
  // Вымышленные HTTP-маршруты не вызываются.
  // Автоматического переключения на моки при ошибках нет.

  async function unavailable(): Promise<never> {
    throw new Error(
      "Анализ NDVI пока недоступен. Требуется подключение серверного модуля анализа",
    );
  }

  return {
    mode: "unavailable",
    getDemoImages: unavailable,
    getMetadata: unavailable,
    getProfiles: unavailable,
    start: unavailable,
    getStatus: unavailable,
    getLatest: unavailable,
    getResult: unavailable,
    getPreview: unavailable,
    getObservations: unavailable,
    createObservation: unavailable,
    resetDemo: unavailable,
  };
}
