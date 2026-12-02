import type { ProtectedApi } from "./ApiContext";
import type { DashboardResponse, RecommendationsResponse } from "./types";

export const DEFAULT_AS_OF = "2026-08-31";

export function getDashboard(
  api: ProtectedApi,
  asOf: string = DEFAULT_AS_OF,
  signal?: AbortSignal,
): Promise<DashboardResponse | null> {
  const params = new URLSearchParams({
    as_of: asOf,
  });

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
): Promise<RecommendationsResponse | null> {
  const params = new URLSearchParams({
    as_of: asOf,
    limit: "20",
    offset: String(offset),
  });

  return api.get<RecommendationsResponse | null>(
    `/recommendations?${params.toString()}`,
    signal,
  );
}
