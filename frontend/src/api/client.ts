const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1"
).replace(/\/+$/, "");

interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
  onUnauthorized?: () => void;
  responseType?: "blob";
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(
    message: string,
    status: number,
    code: string,
    details: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStatusMessage(status: number): string {
  switch (status) {
    case 401:
      return "Не удалось подтвердить вход. Проверьте логин и пароль.";

    case 403:
      return "Недостаточно прав для выполнения запроса.";

    case 409:
      return "Данные изменились. Повторите запрос.";

    case 422:
      return "Проверьте введённые данные.";

    default:
      return "Не удалось выполнить запрос. Повторите попытку.";
  }
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers({
    Accept: "application/json",
  });

  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  let response: Response;
  const endpoint = path.replace(/^\/+/, "").replace(/^api\/v1\//, "");

  try {
    response = await fetch(`${API_BASE_URL}/${endpoint}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined :
        options.body instanceof FormData ? options.body : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    throw new ApiError(
      "Не удалось связаться с сервером. Проверьте подключение и повторите попытку.",
      0,
      "network_error",
    );
  }

  if (response.ok && options.responseType === "blob") {
    return await response.blob() as T;
  }

  const text = await response.text();
  let payload: unknown = null;

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) {
        throw new ApiError(
          "Сервер вернул ответ в неподдерживаемом формате.",
          response.status,
          "invalid_response",
        );
      }
    }
  }

  if (!response.ok) {
    if (response.status === 401 && options.token) {
      options.onUnauthorized?.();
    }

    const message =
      isObject(payload) && typeof payload.message === "string"
        ? payload.message
        : getStatusMessage(response.status);

    const code =
      isObject(payload) && typeof payload.code === "string"
        ? payload.code
        : `http_${response.status}`;

    const details = isObject(payload)
      ? (payload.details ?? payload.detail ?? null)
      : null;

    throw new ApiError(message, response.status, code, details);
  }

  return payload as T;
}
