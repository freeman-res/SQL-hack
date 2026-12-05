// Все контракты этого файла предварительные: согласовать с Егором.

export type Geometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export type DemoKind =
  | "field"
  | "image"
  | "observation"
  | "issue"
  | "task"
  | "comparison";

export interface DemoTarget {
  kind: DemoKind;
  id: string;
}

export interface Period {
  from: string;
  to: string;
}

export interface MapFeature {
  id: string;
  layer: string;
  title: string;
  color: string;
  geometry: Geometry | null;
  date: string | null;
  areaHa: number | null;
  ndvi: number | null;
  issueType?: string;
  clip?: boolean;
  links: DemoTarget[];
}

export interface FieldMapData {
  fieldId: string;
  name: string;
  code: string;
  source: string;
  features: MapFeature[];
  message: string | null;
}

export interface DemoImageInfo {
  id: string;
  name: string;
  fieldId: string;
  flightId: string;
  capturedOn: string;
  areaHa: number | null;
  geometry: Geometry | null;
}

export interface ImagePair {
  id: string;
  fieldId: string;
  title: string;
  before: DemoImageInfo;
  after: DemoImageInfo;
  available: boolean;
  reason: string | null;
  intersection: Geometry | null;
  overlapHa: number | null;
  scenario: "improvement" | "decline" | "partial" | "unsupported";
}

export type JobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "unsupported";

export interface ComparisonJob {
  id: string;
  pairId: string;
  fieldId: string;
  status: JobStatus;
  createdAt: string;
  error: string | null;
  demoScenario: "success" | "failure" | "slow";
}

export interface ComparisonResult {
  id: string;
  pairId: string;
  fieldId: string;
  beforeNdvi: number | null;
  afterNdvi: number | null;
  validOverlapShare: number | null;
  overlapHa: number | null;
  intersection: Geometry;
  features: MapFeature[];
}

export interface DemoIssue {
  id: string;
  fieldId: string;
  observationId: string;
  imageId: string;
  zoneId: string;
  status: "open" | "resolved";
  type: string;
  detectedOn: string;
  ndvi: number | null;
  areaHa: number | null;
  geometry: Geometry;
}

export interface DemoTask {
  id: string;
  code: string;
  fieldId: string;
  issueId: string;
  action: string;
  priority: "normal" | "high";
  dueOn: string;
  assigneeId: string;
  createdAt: string;
  closedOn: string | null;
  status: "assigned" | "closed";
  resolutionPolicy: boolean;
}

export type Assessment = "improved" | "unchanged" | "worsened" | "insufficient";

export interface VerificationSource {
  id: string;
  kind: "observation" | "inspection";
  fieldId: string | null;
  date: string | null;
  label: string;
  eligible: boolean;
  reason: string | null;
}

export interface Verification {
  id: string;
  taskId: string;
  createdAt: string;
  source: VerificationSource;
  assessment: Assessment;
  comment: string;
  comparisonId: string | null;
}

export interface TaskVerificationData {
  task: DemoTask;
  issue: DemoIssue;
  sources: VerificationSource[];
  history: Verification[];
  comparisons: ComparisonResult[];
  canResolve: boolean;
  resolveReason: string;
}

export interface RecommendationData {
  issue: DemoIssue;
  action: string;
  reason: string;
  evidence: string[];
  priority: "normal" | "high";
  activeTask: DemoTask | null;
  assignees: { id: string; name: string }[];
}

export interface CreateDemoTaskInput {
  issueId: string;
  action: string;
  priority: "normal" | "high";
  dueOn: string;
  assigneeId: string;
  confirmed: boolean;
  demoFail?: boolean;
}

export interface CreateVerificationInput {
  taskId: string;
  sourceId: string;
  assessment: Assessment;
  comment: string;
  comparisonId: string | null;
  confirmed: boolean;
  demoFail?: boolean;
}

export interface FieldMapApi {
  available: boolean;
  getMap(
    period: Period,
    scenario: string,
    signal?: AbortSignal,
  ): Promise<FieldMapData>;
  saveBoundary(
    geometry: Geometry,
    source: string,
    confirmed: boolean,
    signal?: AbortSignal,
  ): Promise<void>;
  reset(signal?: AbortSignal): Promise<void>;
}

export interface ImageComparisonApi {
  available: boolean;
  getPairs(scenario: string, signal?: AbortSignal): Promise<ImagePair[]>;
  start(
    pairId: string,
    scenario: ComparisonJob["demoScenario"],
    signal?: AbortSignal,
  ): Promise<ComparisonJob>;
  getStatus(id: string, signal?: AbortSignal): Promise<ComparisonJob>;
  getLatest(
    pairId: string,
    signal?: AbortSignal,
  ): Promise<ComparisonJob | null>;
  getResult(id: string, signal?: AbortSignal): Promise<ComparisonResult>;
  getSaved(signal?: AbortSignal): Promise<ComparisonResult[]>;
  reset(signal?: AbortSignal): Promise<void>;
}

export interface TaskVerificationApi {
  available: boolean;
  getIssues(signal?: AbortSignal): Promise<DemoIssue[]>;
  getRecommendation(
    id: string,
    signal?: AbortSignal,
  ): Promise<RecommendationData>;
  createTask(
    input: CreateDemoTaskInput,
    signal?: AbortSignal,
  ): Promise<DemoTask>;
  getTask(id: string, signal?: AbortSignal): Promise<TaskVerificationData>;
  closeTask(
    id: string,
    date: string,
    confirmed: boolean,
    fail: boolean,
    signal?: AbortSignal,
  ): Promise<void>;
  verify(
    input: CreateVerificationInput,
    signal?: AbortSignal,
  ): Promise<Verification>;
  resolve(
    id: string,
    confirmed: boolean,
    fail: boolean,
    signal?: AbortSignal,
  ): Promise<void>;
  getImage(id: string, signal?: AbortSignal): Promise<DemoImageInfo>;
  reset(signal?: AbortSignal): Promise<void>;
}
