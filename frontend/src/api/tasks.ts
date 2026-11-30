import type { ProtectedApi } from "./ApiContext";
import type { PaginatedResponse, Task } from "./types";

interface GetTasksOptions {
  limit?: number;
  offset?: number;
  fieldId?: number;
  status?: string;
}

export function getTasks(
  api: ProtectedApi,
  options: GetTasksOptions = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<Task> | null> {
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

  if (options.fieldId !== undefined) {
    if (!Number.isInteger(options.fieldId)) {
      throw new Error("Идентификатор поля должен быть целым числом.");
    }

    params.set("field_id", String(options.fieldId));
  }

  if (options.status) {
    params.set("status", options.status);
  }

  return api.get<PaginatedResponse<Task> | null>(
    `/tasks?${params.toString()}`,
    signal,
  );
}
