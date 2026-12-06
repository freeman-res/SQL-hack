import "../src/index.css";
import { createRoot } from "react-dom/client";
import { ApiContext, type ProtectedApi } from "../src/api/ApiContext";
import { ServerImageComparison, ServerImageAnalysis, ServerTaskVerification, ServerFieldMap } from "../src/pages/ServerFeatures";
import type { ImageRecord } from "../src/api/types";

// Component contract fixtures; PostgreSQL separately verifies eligibility and persistence.
const analysis = (id: number) => ({
  id, status: "completed", red_band: 1, nir_band: 2, threshold: id === 1 ? .35 : .45,
  created_at: "2026-12-01T10:00:00Z", author: "operator", algorithm_version: "ndvi-v1",
  metrics: { mean_ndvi: .4, valid_fraction: 1, low_pixels: id === 1 ? 0 : 900 }, zones: [], preview_url: null,
});
const comparison = (id: number) => ({ id, status: id === 2 ? "failed" : "completed", reason: id === 2 ? "processing_error" : null,
  created_at: "2026-12-02T10:00:00Z", author: "agronomist", algorithm_version: "ndvi-v1",
  before_parameters: { image_id: 1, analysis_id: 1, red_band: 1, nir_band: 2, threshold: .35 },
  after_parameters: { image_id: 2, analysis_id: 3, red_band: 1, nir_band: 2, threshold: .7 },
  metrics: id === 2 ? null : { mean_before: 0, mean_after: .5, delta_ndvi: .5, overlap_fraction: 1,
    min_overlap: .6, min_valid_pixels: 20, change_threshold: .1,
    improved_area_ha: 9, worsened_area_ha: 0, zones: [] },
});
const writes: { path: string; body: unknown }[] = [];
(window as Window & { featureWrites: typeof writes }).featureWrites = writes;
let boundary = { geometry: { type: "Polygon", coordinates: [[[39,55],[39.01,55],[39.01,55.01],[39,55.01],[39,55]]] }, source: "survey" };
const verificationRows: object[] = [];
function page(items: unknown[], url: URL) {
  const offset = Number(url.searchParams.get("offset") ?? 0), limit = Number(url.searchParams.get("limit") ?? 20);
  return { items: items.slice(offset, offset+limit), total: items.length, offset, limit };
}
const api: ProtectedApi = {
  roles: new URLSearchParams(location.search).has("readonly") ? ["operator"] : ["admin"],
  async get<T>(path: string): Promise<T> {
    const url = new URL(path, location.origin);
    let value: unknown;
    if (path.includes("image-pairs")) value = page([{ before_image_id: 1, after_image_id: 2,
      before_at: "2026-12-01", after_at: "2026-12-02", reason: null }], url);
    else if (url.pathname === "/fields/1/changes") value = page([comparison(2), comparison(1)], url);
    else if (path.includes("/changes/")) value = comparison(Number(url.pathname.split("/").at(-1)));
    else if (/\/analysis\/\d+$/.test(url.pathname)) value = analysis(Number(url.pathname.split("/").at(-1)));
    else if (path.includes("/analysis?")) value = page(Array.from({ length: 202 }, (_, i) => analysis(202-i)), url);
    else if (path === "/reference-data") value = { issue_types: [] };
    else if (path.includes("/verification-sources?")) value = page([{ id: url.searchParams.get("kind") === "inspection" ? 8 : 7, label: "После мероприятия", evidence_at: "2026-12-03T10:00:00Z" }], url);
    else if (path.includes("/verification-comparisons?")) value = page(url.searchParams.get("source_id") === "7" ? [comparison(1)] : [], url);
    else if (path.includes("/verifications?")) value = page(verificationRows, url);
    else if (path.includes("/map?")) value = { field_id: 1, boundary: location.search.includes("empty") && !writes.some(w => w.path.endsWith("/boundary")) ? null : boundary, items: [], total: 0 };
    else throw new Error(`Unexpected request: ${path}`);
    return value as T;
  },
  async write<T>(path: string, _method: string, body: unknown): Promise<T> {
    writes.push({ path, body });
    if (path.endsWith("/boundary")) {
      if ((body as typeof boundary).source === "reject") throw new Error("Контур пересекает себя или не имеет площади");
      boundary = structuredClone(body as typeof boundary);
      return boundary as T;
    }
    if (path.endsWith("/verifications")) {
      verificationRows.unshift({ id: verificationRows.length+1, ...(body as object), author: "agronomist", evidence_at: "2026-12-03" });
      return verificationRows[0] as T;
    }
    return (path.includes("/changes") ? { id: 1, status: "completed", reason: null }
      : { id: 1, status: "completed", image_id: 1 }) as T;
  },
};
createRoot(document.getElementById("root")!).render(<ApiContext.Provider value={api}>
  <ServerImageComparison fieldId={1} />
  <ServerImageAnalysis image={{ id: 1, file_path: "test.tif" } as ImageRecord} onClose={() => {}} />
  <ServerTaskVerification task={{ id: 1, field_id: 1, status: "closed" }} />
  <ServerFieldMap fieldId={1} />
</ApiContext.Provider>);
