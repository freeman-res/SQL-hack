import type { ProtectedApi } from "./ApiContext";
import { ApiError } from "./client";
import type { Field, PaginatedResponse, Task } from "./types";
import { DEMO_AS_OF, getDashboard, getRecommendations } from "./mockApi";
import mockResponses from "../mocks/api_responses_v1.json";

const fieldsResponse: PaginatedResponse<Field> =
  mockResponses.responses["GET /api/v1/fields"];

const tasksResponse: PaginatedResponse<Task> =
  mockResponses.responses["GET /api/v1/tasks"];

const examples: Record<string, unknown> = mockResponses.responses;

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Запрос отменён.", "AbortError");
  }
}

function readInteger(
  params: URLSearchParams,
  name: string,
  fallback: number,
): number {
  const rawValue = params.get(name);

  if (rawValue === null) {
    return fallback;
  }

  const value = Number(rawValue);

  if (!Number.isSafeInteger(value)) {
    throw new Error(`Параметр ${name} должен быть целым числом.`);
  }

  return value;
}

function paginate<T>(
  items: T[],
  params: URLSearchParams,
): PaginatedResponse<T> {
  const limit = readInteger(params, "limit", 20);
  const offset = readInteger(params, "offset", 0);

  if (limit < 1 || limit > 100 || offset < 0) {
    throw new Error("Некорректные параметры страницы списка.");
  }

  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    limit,
    offset,
  };
}

async function waitForPreview(signal?: AbortSignal): Promise<void> {
  checkAborted(signal);

  await new Promise<void>((resolve) => {
    setTimeout(resolve, 400);
  });

  checkAborted(signal);
}

function findField(fieldId: number): Field {
  const field = fieldsResponse.items.find((item) => item.id === fieldId);

  if (!field) {
    throw new ApiError(
      "Поле не найдено в демонстрационном наборе.",
      404,
      "not_found",
    );
  }

  return field;
}

function hasExample(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(examples, key);
}

function readHistoryExample(pathname: string, label: string): unknown {
  const key = `GET /api/v1${pathname}`;

  if (!hasExample(key)) {
    throw new ApiError(
      `Для выбранного поля в демонстрационном наборе нет примера: ${label}.`,
      404,
      "preview_sample_missing",
    );
  }

  return examples[key];
}

function checkDemoDate(asOf: string): void {
  if (asOf !== DEMO_AS_OF) {
    const displayDate = DEMO_AS_OF.split("-").reverse().join(".");

    throw new Error(
      `Демонстрационные данные доступны только на ${displayDate}.`,
    );
  }
}

export const previewApi: ProtectedApi = {
  async get<T>(path: string, signal?: AbortSignal): Promise<T> {
    checkAborted(signal);

    const [pathname, query = ""] = path.split("?");
    const params = new URLSearchParams(query);

    let result: unknown;

    if (pathname === "/dashboard") {
      const asOf = params.get("as_of") ?? DEMO_AS_OF;
      result = await getDashboard(asOf);
    } else if (pathname === "/recommendations") {
      const asOf = params.get("as_of") ?? DEMO_AS_OF;
      const data = await getRecommendations(asOf);
      result = data ? paginate(data.items, params) : null;
    } else if (pathname === "/fields") {
      await waitForPreview(signal);

      let items = fieldsResponse.items;

      if (params.has("farm_id")) {
        const farmId = readInteger(params, "farm_id", 0);

        items = items.filter((field) => field.farm_id === farmId);
      }

      result = paginate(items, params);
    } else if (pathname === "/tasks") {
      await waitForPreview(signal);

      let items = tasksResponse.items;

      if (params.has("field_id")) {
        const fieldId = readInteger(params, "field_id", 0);

        items = items.filter((task) => task.field_id === fieldId);
      }

      const status = params.get("status");

      if (status) {
        items = items.filter((task) => task.status === status);
      }

      result = paginate(items, params);
    } else {
      const match = /^\/fields\/(-?\d+)(?:\/(ndvi-history|timeline))?$/.exec(
        pathname,
      );

      if (!match) {
        throw new Error(
          "Этот запрос пока не поддерживается в демонстрационном просмотре.",
        );
      }

      await waitForPreview(signal);

      const fieldId = Number(match[1]);
      const resource = match[2];
      const field = findField(fieldId);

      if (resource === "ndvi-history") {
        checkDemoDate(params.get("as_of") ?? DEMO_AS_OF);

        result = readHistoryExample(pathname, "история NDVI");
      } else if (resource === "timeline") {
        result = readHistoryExample(pathname, "события поля");
      } else {
        const key = `GET /api/v1${pathname}`;

        // Если отдельного примера карточки нет,
        // список содержит те же сведения о поле.
        result = hasExample(key) ? examples[key] : field;
      }
    }

    checkAborted(signal);

    return structuredClone(result) as T;
  },
};
