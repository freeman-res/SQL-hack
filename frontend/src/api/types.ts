/**
 * Один фактор оценки риска.
 */
export interface RiskFactor {
  code: string;
  value: number | null;
  weight: number;
  reason: string;
}

/**
 * Оценка риска для одного поля.
 */
export interface FieldRisk {
  field_id: number;
  score: number | null;
  level: string;
  coverage: number;
  as_of: string;
  warning: string | null;
  factors: RiskFactor[];
}

/**
 * Ответ GET /api/v1/dashboard.
 */
export interface DashboardResponse {
  as_of: string;
  fields: number;
  flights: number;
  completed_flights: number;
  cancelled_flights: number;
  observations: number;
  open_tasks: number;
  risks: FieldRisk[];
}

/**
 * Одна рекомендация.
 */
export interface Recommendation {
  field_id: number;
  rule: string;
  reason: string;
  evidence_ids: number[];
  action: string;
  requires_confirmation: boolean;
}

/**
 * Ответ GET /api/v1/recommendations.
 */
export interface RecommendationsResponse {
  items: Recommendation[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Общая структура списка с пагинацией.
 */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type Row = { id: number; [key: string]: unknown };
export type References = Record<'fields' | 'drones' | 'pilots' | 'agronomists' | 'issue_types', Row[]>;

/**
 * Данные поля.
 * Nullable-значения отображаем как отсутствие данных.
 */
export interface Field {
  id: number;
  code: string;
  name: string;
  farm_id: number | null;
  farm_name: string | null;
  crop_id: number | null;
  crop_name: string | null;
  area_ha: number | null;
}

/**
 * Поручение по полю.
 */
export interface Task {
  id: number;
  code: string;
  field_id: number;
  issue_ids: number[];
  action: string;
  priority: string;
  due_date: string | null;
  created_by: string;
  created_at: string;
  status: string;
  closed_on: string | null;
  result: string | null;
  assignee_id: number | null;
}

/**
 * Одно измерение в истории NDVI.
 */
export interface NdviHistoryEntry {
  flight_id: number;
  flight_code: string;
  started_at: string;
  mean_ndvi: number | null;
  valid_count: number | null;
  threshold: number | null;
}

/**
 * Одно событие поля.
 * ID относится к записи соответствующего типа.
 */
export interface FieldTimelineEvent {
  type: string;
  at: string;
  id: number;
}
