import { useContext } from "react";
import { ApiContext } from "./ApiContext";

export function useApi() {
  const api = useContext(ApiContext);

  if (!api) {
    throw new Error("Защищённые запросы доступны только после входа.");
  }

  return api;
}
