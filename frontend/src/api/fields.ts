import type { ProtectedApi } from "./ApiContext";
import { allRows } from "./pagination";
import type {
  Field,
  FieldTimelineEvent,
  NdviHistoryEntry,
  PaginatedResponse,
} from "./types";

interface GetFieldsOptions {
  limit?: number;
  offset?: number;
  farmId?: number;
}

export type FieldSearchOption = Pick<Field, "id" | "name" | "code">;

function checkFieldId(fieldId: number): void {
  if (!Number.isSafeInteger(fieldId)) {
    throw new Error("Идентификатор поля должен быть целым числом.");
  }
}

export function getFields(
  api: ProtectedApi,
  options: GetFieldsOptions = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<Field> | null> {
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

  if (options.farmId !== undefined) {
    if (!Number.isSafeInteger(options.farmId)) {
      throw new Error("Идентификатор хозяйства должен быть целым числом.");
    }

    params.set("farm_id", String(options.farmId));
  }

  return api.get<PaginatedResponse<Field> | null>(
    `/fields?${params.toString()}`,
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
