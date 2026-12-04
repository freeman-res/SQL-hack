const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1"
).replace(/\/+$/, "");

interface AuthorizationOptions {
  token?: string;
  signal?: AbortSignal;
  onUnauthorized?: () => void;
}

interface ApiRequestOptions extends AuthorizationOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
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

function networkError(): ApiError {
  return new ApiError(
    "Не удалось связаться с сервером. Проверьте подключение и повторите попытку.",
    0,
    "network_error",
  );
}

function rethrowConnectionError(error: unknown): never {
  if (error instanceof Error && error.name === "AbortError") {
    throw error;
  }

  throw networkError();
}

function getStatusMessage(status: number, authenticated: boolean): string {
  switch (status) {
    case 401:
      return authenticated
        ? "Авторизация истекла. Войдите в систему повторно."
        : "Не удалось подтвердить вход. Проверьте логин и пароль.";
    case 403:
      return "Недостаточно прав для выполнения запроса.";
    case 409:
      return "Запрос конфликтует с существующими данными.";
    case 422:
      return "Проверьте введённые данные.";
    default:
      return "Не удалось выполнить запрос. Повторите попытку.";
  }
}

async function readPayload(response: Response): Promise<unknown> {
  let text: string;

  try {
    text = await response.text();
  } catch (error: unknown) {
    rethrowConnectionError(error);
  }

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (response.ok) {
      throw new ApiError(
        "Сервер вернул ответ в неподдерживаемом формате.",
        response.status,
        "invalid_response",
      );
    }

    return null;
  }
}

async function throwResponseError(
  response: Response,
  authenticated: boolean,
): Promise<never> {
  const payload = await readPayload(response);
  const root = isObject(payload) ? payload : null;
  const detail = root && isObject(root.detail) ? root.detail : null;

  const message =
    typeof root?.message === "string"
      ? root.message
      : typeof root?.detail === "string"
        ? root.detail
        : typeof detail?.message === "string"
          ? detail.message
          : getStatusMessage(response.status, authenticated);

  const code =
    typeof root?.code === "string"
      ? root.code
      : typeof detail?.code === "string"
        ? detail.code
        : `http_${response.status}`;

  const details = root
    ? (root.details ?? detail?.details ?? root.detail ?? null)
    : null;

  throw new ApiError(message, response.status, code, details);
}

async function requestResponse(
  path: string,
  options: AuthorizationOptions,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body: BodyInit | undefined,
  accept: string,
  contentType?: string,
): Promise<Response> {
  const headers = new Headers({ Accept: accept });

  if (contentType) {
    headers.set("Content-Type", contentType);
  }

  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}/${path.replace(/^\/+/, "")}`, {
      method,
      headers,
      body,
      signal: options.signal,
    });
  } catch (error: unknown) {
    rethrowConnectionError(error);
  }

  if (response.status === 401 && options.token) {
    options.onUnauthorized?.();
  }

  if (!response.ok) {
    await throwResponseError(response, Boolean(options.token));
  }

  return response;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const response = await requestResponse(
    path,
    options,
    options.method ?? "GET",
    options.body === undefined ? undefined : JSON.stringify(options.body),
    "application/json",
    options.body === undefined ? undefined : "application/json",
  );

  return (await readPayload(response)) as T;
}

export async function apiUpload<T>(
  path: string,
  body: FormData,
  options: AuthorizationOptions = {},
): Promise<T> {
  const response = await requestResponse(
    path,
    options,
    "POST",
    body,
    "application/json",
  );

  if (response.status !== 201) {
    throw new ApiError(
      "Сервер не подтвердил создание снимка ожидаемым ответом. Обновите список перед повторной отправкой.",
      response.status,
      "invalid_response",
    );
  }

  return (await readPayload(response)) as T;
}

export async function apiBlobRequest(
  path: string,
  options: AuthorizationOptions = {},
): Promise<Blob> {
  const response = await requestResponse(
    path,
    options,
    "GET",
    undefined,
    "image/jpeg, image/png, image/tiff, application/octet-stream",
  );

  try {
    return await response.blob();
  } catch (error: unknown) {
    rethrowConnectionError(error);
  }
}

export async function apiDelete(
  path: string,
  options: AuthorizationOptions = {},
): Promise<void> {
  const response = await requestResponse(
    path,
    options,
    "DELETE",
    undefined,
    "application/json",
  );
  const payload = await readPayload(response);

  if (!isObject(payload) || payload.deleted !== true) {
    throw new ApiError(
      "Сервер не подтвердил удаление снимка. Обновите список и проверьте состояние.",
      response.status,
      "invalid_response",
    );
  }
}
