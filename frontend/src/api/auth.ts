import { ApiError, apiRequest } from "./client";

export interface LoginCredentials {
  login: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
}

export interface AuthUser {
  login: string;
  roles: string[];
}

export interface AuthSession {
  accessToken: string;
  expiresAt: number;
  user: AuthUser;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLoginResponse(value: unknown): value is LoginResponse {
  return (
    isObject(value) &&
    typeof value.access_token === "string" &&
    value.access_token.trim().length > 0 &&
    value.token_type === "bearer" &&
    typeof value.expires_in === "number" &&
    Number.isFinite(value.expires_in) &&
    value.expires_in > 0
  );
}

function isAuthUser(value: unknown): value is AuthUser {
  return (
    isObject(value) &&
    typeof value.login === "string" &&
    Array.isArray(value.roles) &&
    value.roles.every((role) => typeof role === "string")
  );
}

export async function signIn(
  credentials: LoginCredentials,
  signal?: AbortSignal,
): Promise<AuthSession> {
  const tokenResponse = await apiRequest<unknown>("/auth/login", {
    method: "POST",
    body: credentials,
    signal,
  });

  if (!isLoginResponse(tokenResponse)) {
    throw new ApiError(
      "Сервер вернул некорректные данные авторизации.",
      200,
      "invalid_auth_response",
    );
  }

  const expiresAt = Date.now() + tokenResponse.expires_in * 1000;

  const user = await apiRequest<unknown>("/auth/me", {
    token: tokenResponse.access_token,
    signal,
  });

  if (!isAuthUser(user)) {
    throw new ApiError(
      "Сервер вернул некорректные данные пользователя.",
      200,
      "invalid_user_response",
    );
  }

  if (Date.now() >= expiresAt) {
    throw new ApiError(
      "Время действия входа истекло. Войдите повторно.",
      401,
      "session_expired",
    );
  }

  return {
    accessToken: tokenResponse.access_token,
    expiresAt,
    user,
  };
}
