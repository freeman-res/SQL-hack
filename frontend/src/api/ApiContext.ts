import { createContext } from "react";

export interface ProtectedApi {
  roles?: string[];
  write?<T>(path: string, method: "POST" | "PATCH", body: unknown): Promise<T>;
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  getBlob?(path: string, signal?: AbortSignal): Promise<Blob>;
}

export const ApiContext = createContext<ProtectedApi | null>(null);
