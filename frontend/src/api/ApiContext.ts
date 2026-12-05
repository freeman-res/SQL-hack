import { createContext } from "react";

export interface ProtectedApi {
  roles?: string[];

  write?<T>(path: string, method: "POST" | "PATCH" | "PUT", body: unknown): Promise<T>;

  delete?<T>(path: string, signal?: AbortSignal): Promise<T>;

  upload?<T>(path: string, body: FormData, signal?: AbortSignal): Promise<T>;

  getBlob?(path: string, signal?: AbortSignal): Promise<Blob>;

  get<T>(path: string, signal?: AbortSignal): Promise<T>;
}

export const ApiContext = createContext<ProtectedApi | null>(null);
