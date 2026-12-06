import { createRoot } from "react-dom/client";
import { ApiContext, type ProtectedApi } from "../src/api/ApiContext";
import { ServerImageComparison, ServerImageAnalysis } from "../src/pages/ServerFeatures";
import type { ImageRecord } from "../src/api/types";

// Model the real API's compact cached POST and paginated newest-first list.
const analysis = (id: number, threshold: number) => ({
  id, status: "completed", red_band: 1, nir_band: 2, threshold,
  metrics: { mean_ndvi: .4, valid_fraction: 1, low_pixels: id === 1 ? 0 : 900 },
  zones: [], preview_url: null,
});
const api: ProtectedApi = {
  roles: ["admin"],
  async get<T>(path: string): Promise<T> {
    let value: unknown;
    if (path.includes("image-pairs")) value = { items: [{ before_image_id: 1, after_image_id: 2,
      before_at: "2026-12-01", after_at: "2026-12-02", reason: null }], total: 1 };
    else if (path.includes("/changes/")) value = { id: 1, status: "completed", metrics: {
      mean_before: 0, mean_after: .5, delta_ndvi: .5, overlap_fraction: 1,
      improved_area_ha: 9, worsened_area_ha: 0, zones: [] } };
    else if (path === "/images/1/analysis/1") value = analysis(1, .35);
    else if (path.includes("/analysis?")) value = { items: [analysis(202, .45)], total: 202 };
    else if (path === "/reference-data") value = { issue_types: [] };
    else throw new Error(`Unexpected request: ${path}`);
    return value as T;
  },
  async write<T>(path: string): Promise<T> {
    return (path.includes("/changes") ? { id: 1, status: "completed", reason: null }
      : { id: 1, status: "completed", image_id: 1 }) as T;
  },
};
createRoot(document.getElementById("root")!).render(<ApiContext.Provider value={api}>
  <ServerImageComparison fieldId={1} />
  <ServerImageAnalysis image={{ id: 1, file_path: "test.tif" } as ImageRecord} onClose={() => {}} />
</ApiContext.Provider>);
