import type { ProtectedApi } from "./ApiContext";
import { FEATURES_MOCK_MODE } from "./imageAnalysis";
import type {
  FieldMapApi,
  ImageComparisonApi,
  TaskVerificationApi,
} from "./featureTypes";
import { createFeatureMocks } from "../mocks/features.mock";

export function canEditFeature(api: ProtectedApi, roles: string[]): boolean {
  return Boolean(
    api.write &&
    api.roles?.some((role) => role === "admin" || roles.includes(role)),
  );
}

async function unavailable(): Promise<never> {
  throw new Error(
    "Функция пока недоступна. Требуется подключение серверного модуля.",
  );
}

export function getFieldMapApi(api: ProtectedApi): FieldMapApi {
  if (FEATURES_MOCK_MODE) return createFeatureMocks(api).map;

  // Подключить ProtectedApi после согласования серверного контракта.
  return {
    available: false,
    getMap: unavailable,
    saveBoundary: unavailable,
    reset: unavailable,
  };
}

export function getImageComparisonApi(api: ProtectedApi): ImageComparisonApi {
  if (FEATURES_MOCK_MODE) return createFeatureMocks(api).comparison;

  return {
    available: false,
    getPairs: unavailable,
    start: unavailable,
    getStatus: unavailable,
    getLatest: unavailable,
    getResult: unavailable,
    getSaved: unavailable,
    reset: unavailable,
  };
}

export function getTaskVerificationApi(api: ProtectedApi): TaskVerificationApi {
  if (FEATURES_MOCK_MODE) return createFeatureMocks(api).workflow;

  return {
    available: false,
    getIssues: unavailable,
    getRecommendation: unavailable,
    createTask: unavailable,
    getTask: unavailable,
    closeTask: unavailable,
    verify: unavailable,
    resolve: unavailable,
    getImage: unavailable,
    reset: unavailable,
  };
}

export function demoProblemId(observationId: string): string | null {
  return observationId.startsWith("demo:observation:")
    ? `demo:problem:${observationId.slice("demo:observation:".length)}`
    : null;
}
