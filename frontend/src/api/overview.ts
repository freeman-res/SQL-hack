import type { ProtectedApi } from "./ApiContext";
import type { DashboardResponse, RecommendationsResponse } from "./types";

export const DEFAULT_AS_OF = "2026-08-31";

export function getDashboard(
  api: ProtectedApi,
  asOf: string = DEFAULT_AS_OF,
  signal?: AbortSignal,
  filters: { farmId?: number; cropId?: number } = {},
): Promise<DashboardResponse | null> {
  const params = new URLSearchParams({
    as_of: asOf,
  });
  if (filters.farmId !== undefined) params.set("farm_id", String(filters.farmId));
  if (filters.cropId !== undefined) params.set("crop_id", String(filters.cropId));

  return api.get<DashboardResponse | null>(
    `/dashboard?${params.toString()}`,
    signal,
  );
}

export function getRecommendations(
  api: ProtectedApi,
  asOf: string = DEFAULT_AS_OF,
  signal?: AbortSignal,
  offset = 0,
  filters: { fieldId?: number; rule?: string } = {},
): Promise<RecommendationsResponse | null> {
  const params = new URLSearchParams({
    as_of: asOf,
    limit: "20",
    offset: String(offset),
  });
  if (filters.fieldId !== undefined) params.set("field_id", String(filters.fieldId));
  if (filters.rule) params.set("rule", filters.rule);

  return api.get<RecommendationsResponse | null>(
    `/recommendations?${params.toString()}`,
    signal,
  );
}
