import mockResponses from "../mocks/api_responses_v1.json";
import type { DashboardResponse, RecommendationsResponse } from "./types";

export const DEMO_AS_OF = mockResponses._as_of;

type MockScenario = "success" | "error" | "empty";

const mockSettings: { scenario: MockScenario } = {
  scenario: "success",
};

const dashboardResponse: DashboardResponse =
  mockResponses.responses["GET /api/v1/dashboard?as_of=2026-08-31"];

const recommendationsResponse: RecommendationsResponse =
  mockResponses.responses["GET /api/v1/recommendations?as_of=2026-08-31"];

async function simulateRequest(asOf: string): Promise<void> {
  if (asOf !== DEMO_AS_OF) {
    const displayDate = DEMO_AS_OF.split("-").reverse().join(".");

    throw new Error(
      `Демонстрационные данные доступны только на ${displayDate}.`,
    );
  }

  await new Promise<void>((resolve) => {
    setTimeout(resolve, 400);
  });

  if (mockSettings.scenario === "error") {
    throw new Error(
      "Проверка обработки ошибки: источник данных временно недоступен.",
    );
  }
}

export async function getDashboard(
  asOf: string = DEMO_AS_OF,
): Promise<DashboardResponse | null> {
  await simulateRequest(asOf);

  if (mockSettings.scenario === "empty") {
    return null;
  }

  if (dashboardResponse.as_of !== asOf) {
    throw new Error(
      "Дата в демонстрационном ответе не совпадает с запрошенной.",
    );
  }

  return structuredClone(dashboardResponse);
}

export async function getRecommendations(
  asOf: string = DEMO_AS_OF,
): Promise<RecommendationsResponse | null> {
  await simulateRequest(asOf);

  if (mockSettings.scenario === "empty") {
    return null;
  }

  return structuredClone(recommendationsResponse);
}
