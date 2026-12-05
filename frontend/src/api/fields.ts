import type { ProtectedApi } from "./ApiContext";
import { allRows } from "./pagination";
import type {
  Field,
  FieldTimelineEvent,
  NdviHistoryEntry,
  PaginatedResponse,
} from "./types";

export interface FieldScope {
  farmId?: number | null;
  cropId?: number | null;
}

interface GetFieldsOptions extends FieldScope {
  limit?: number;
  offset?: number;
}

export interface FieldFilterOption {
  id: number;
  name: string;
}

export interface FieldFilterOptions {
  farms: FieldFilterOption[];
  crops: FieldFilterOption[];
}

export type FieldSearchOption = Pick<Field, "id" | "name" | "code">;

function checkFieldId(fieldId: number): void {
  if (!Number.isSafeInteger(fieldId)) {
    throw new Error("Идентификатор поля должен быть целым числом.");
  }
}

export function appendFieldScope(
  params: URLSearchParams,
  scope: FieldScope,
): void {
  const entries = [
    ["farm_id", scope.farmId],
    ["crop_id", scope.cropId],
  ] as const;

  for (const [name, value] of entries) {
    if (value === null || value === undefined) {
      continue;
    }

    if (!Number.isSafeInteger(value)) {
      throw new Error(
        name === "farm_id"
          ? "Идентификатор хозяйства должен быть целым числом."
          : "Идентификатор культуры должен быть целым числом.",
      );
    }

    params.set(name, String(value));
  }
}

export function getFieldsPath(options: GetFieldsOptions = {}): string {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Количество записей на странице должно быть от 1 до 100.");
  }

  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error(
      "Смещение списка должно быть целым неотрицательным числом.",
    );
  }

  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });

  appendFieldScope(params, options);

  return `/fields?${params.toString()}`;
}

export function getFields(
  api: ProtectedApi,
  options: GetFieldsOptions = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<Field> | null> {
  return api.get<PaginatedResponse<Field> | null>(
    getFieldsPath(options),
    signal,
  );
}

export function getField(
  api: ProtectedApi,
  fieldId: number,
  signal?: AbortSignal,
): Promise<Field | null> {
  checkFieldId(fieldId);

  return api.get<Field | null>(
    `/fields/${encodeURIComponent(String(fieldId))}`,
    signal,
  );
}

export function getNdviHistory(
  api: ProtectedApi,
  fieldId: number,
  asOf?: string,
  signal?: AbortSignal,
): Promise<NdviHistoryEntry[] | null> {
  checkFieldId(fieldId);

  const params = new URLSearchParams();

  if (asOf) {
    params.set("as_of", asOf);
  }

  const query = params.toString();
  const suffix = query ? `?${query}` : "";

  return api.get<NdviHistoryEntry[] | null>(
    `/fields/${encodeURIComponent(String(fieldId))}/ndvi-history${suffix}`,
    signal,
  );
}

export function getFieldTimeline(
  api: ProtectedApi,
  fieldId: number,
  signal?: AbortSignal,
): Promise<FieldTimelineEvent[] | null> {
  checkFieldId(fieldId);

  return api.get<FieldTimelineEvent[] | null>(
    `/fields/${encodeURIComponent(String(fieldId))}/timeline`,
    signal,
  );
}

export async function getFieldSearchOptions(
  api: ProtectedApi,
  signal?: AbortSignal,
): Promise<FieldSearchOption[]> {
  const rows = await allRows(api, "/fields", signal);

  return rows.map((row): FieldSearchOption => {
    if (
      !Number.isSafeInteger(row.id) ||
      typeof row.name !== "string" ||
      typeof row.code !== "string"
    ) {
      throw new Error(
        "Справочник полей содержит запись неподдерживаемого формата.",
      );
    }

    return {
      id: row.id,
      name: row.name,
      code: row.code,
    };
  });
}

export async function getFieldFilterOptions(
  api: ProtectedApi,
  signal?: AbortSignal,
): Promise<FieldFilterOptions> {
  const rows = await allRows(api, "/fields", signal);

  const farms = new Map<number, string>();
  const crops = new Map<number, string>();

  for (const row of rows) {
    if (
      typeof row.farm_id === "number" &&
      Number.isSafeInteger(row.farm_id) &&
      typeof row.farm_name === "string" &&
      row.farm_name.trim() !== ""
    ) {
      farms.set(row.farm_id, row.farm_name);
    }

    if (
      typeof row.crop_id === "number" &&
      Number.isSafeInteger(row.crop_id) &&
      typeof row.crop_name === "string" &&
      row.crop_name.trim() !== ""
    ) {
      crops.set(row.crop_id, row.crop_name);
    }
  }

  function options(values: Map<number, string>): FieldFilterOption[] {
    return Array.from(values, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "ru"),
    );
  }

  return {
    farms: options(farms),
    crops: options(crops),
  };
}
