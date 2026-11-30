import { createContext } from "react";

export interface ProtectedApi {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
}

export const ApiContext = createContext<ProtectedApi | null>(null);
