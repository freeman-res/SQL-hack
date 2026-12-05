import { createContext, useContext } from "react";
import type { DemoTarget } from "./featureTypes";

export const FeatureNavigationContext = createContext<{
  open: (target: DemoTarget) => void;
} | null>(null);

export function useFeatureNavigation() {
  const context = useContext(FeatureNavigationContext);

  if (!context) {
    throw new Error("Не подключён DemoFeatureHost.");
  }

  return context;
}
