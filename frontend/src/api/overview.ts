import type { ProtectedApi } from "./ApiContext";
import { appendFieldScope } from "./fields";
import type { FieldScope } from "./fields";
import type { DashboardResponse, RecommendationsResponse } from "./types";

export const DEFAULT_AS_OF = "2026-08-31";

export interface RiskFilters extends FieldScope {
  asOf: string;
  fieldId: number | null;
  offset: number;
}

export type RecommendationRule =
  | "review_risk"
  | "stale_flight"
  | "retake"
  | "overdue"
  | "issue_without_task"
  | "water_stress"
  | "leaf_damage";

export interface RecommendationFilters {
  asOf: string;
  fieldId: number | null;
  rule: RecommendationRule | "";
  offset: number;
}

interface RecommendationQueryOptions {
  fieldId?: number | null;
  rule?: RecommendationRule | "";
}

const RISK_PAGE_SIZE = 20;
const RECOMMENDATION_PAGE_SIZE = 20;

export function getDashboardPath(
  asOf: string = DEFAULT_AS_OF,
  scope: FieldScope = {},
): string {
  const params = new URLSearchParams({
    as_of: asOf,
  });

  appendFieldScope(params, scope);

  return `/dashboard?${params.toString()}`;
}

export function getDashboard(
  api: ProtectedApi,
  asOf: string = DEFAULT_AS_OF,
  signal?: AbortSignal,
  scope: FieldScope = {},
): Promise<DashboardResponse | null> {
  return api.get<DashboardResponse | null>(
    getDashboardPath(asOf, scope),
    signal,
  );
}

export function getRisksPath(filters: RiskFilters): string {
  if (!Number.isSafeInteger(filters.offset) || filters.offset < 0) {
    throw new Error(
      "Смещение списка должно быть целым неотрицательным числом.",
    );
  }

  const params = new URLSearchParams({
    as_of: filters.asOf,
    limit: String(RISK_PAGE_SIZE),
    offset: String(filters.offset),
  });

  if (filters.fieldId !== null) {
    if (!Number.isSafeInteger(filters.fieldId)) {
      throw new Error("Идентификатор поля должен быть целым числом.");
    }

    params.set("field_id", String(filters.fieldId));
  }

  appendFieldScope(params, filters);

  return `/analytics/risks?${params.toString()}`;
}

export function getRecommendationsPath(filters: RecommendationFilters): string {
  if (!Number.isSafeInteger(filters.offset) || filters.offset < 0) {
    throw new Error(
      "Смещение списка должно быть целым неотрицательным числом.",
    );
  }

  const params = new URLSearchParams({
    as_of: filters.asOf,
    limit: String(RECOMMENDATION_PAGE_SIZE),
    offset: String(filters.offset),
  });

  if (filters.fieldId !== null) {
    if (!Number.isSafeInteger(filters.fieldId)) {
      throw new Error("Идентификатор поля должен быть целым числом.");
    }

    params.set("field_id", String(filters.fieldId));
  }

  if (filters.rule !== "") {
    params.set("rule", filters.rule);
  }

  return `/recommendations?${params.toString()}`;
}

export function getRecommendations(
  api: ProtectedApi,
  asOf: string = DEFAULT_AS_OF,
  signal?: AbortSignal,
  offset = 0,
  options: RecommendationQueryOptions = {},
): Promise<RecommendationsResponse | null> {
  const path = getRecommendationsPath({
    asOf,
    offset,
    fieldId: options.fieldId ?? null,
    rule: options.rule ?? "",
  });

  return api.get<RecommendationsResponse | null>(path, signal);
}
