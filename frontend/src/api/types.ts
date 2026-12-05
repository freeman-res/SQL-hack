export interface RiskFactor {
  code: string;
  value: number | null;
  weight: number;
  reason: string;
}

export interface FieldRisk {
  field_id: number;
  score: number | null;
  level: string;
  coverage: number;
  as_of: string;
  warning: string | null;
  factors: RiskFactor[];
}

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

export interface Recommendation {
  field_id: number;
  rule: string;
  reason: string;
  evidence_ids: number[];
  action: string;
  requires_confirmation: boolean;
}

export interface RecommendationsResponse {
  items: Recommendation[];
  total: number;
  limit: number;
  offset: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type Row = {
  id: number;
  [key: string]: unknown;
};

export type References = Record<
  "fields" | "drones" | "pilots" | "agronomists" | "issue_types",
  Row[]
>;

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

export interface NdviHistoryEntry {
  flight_id: number;
  flight_code: string;
  started_at: string;
  mean_ndvi: number | null;
  valid_count: number | null;
  threshold: number | null;
}

export interface FieldTimelineEvent {
  type: string;
  at: string;
  id: number;
}

export interface ImageDeleteResult {
  deleted: true;
  image_id: number;
  file_removed: boolean;
}

export interface ImageRecord extends Row {
  file_path?: string | null;
  original_name?: string | null;
  size_bytes?: number | null;
  content_type?: string | null;
  sha256?: string | null;
  uploaded_at?: string | null;
  captured_at?: string | null;
  download_url?: string | null;
  archive_folder?: string | null;
  observation_count?: number | null;
}

export interface FlightEvidence {
  mean_ndvi: number | null;
  valid_observations: number;
  issue_share: number | null;
  quality_counts: {
    usable: number;
    cloudy: number;
    retake: number;
  };
}

export interface ComparisonItem {
  inspection_id: number;
  field_id: number;
  flight_id: number | null;
  match_type: "explicit" | "candidate" | "unmatched";
  days_apart: number | null;
  moisture_pct: number | null;
  assessment: string | null;
  flight_evidence: FlightEvidence | null;
}

export type ComparisonResponse = PaginatedResponse<ComparisonItem>;

export interface BeforeAfterItem {
  task_id: number;
  field_id: number;
  closed_on: string;
  before_flight_id: number | null;
  after_flight_id: number | null;
  before_days: number | null;
  after_days: number | null;
  before_evidence: FlightEvidence | null;
  after_evidence: FlightEvidence | null;
}

export type BeforeAfterResponse = PaginatedResponse<BeforeAfterItem>;
