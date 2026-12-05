import type { BeforeAfterItem, FlightEvidence } from "../api/types";

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 3,
});

const percentFormatter = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  maximumFractionDigits: 1,
});

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCount(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isSafeInteger(value) && value >= 0;
}

function isNullableId(value: unknown): value is number | null {
  return (
    value === null || (isFiniteNumber(value) && Number.isSafeInteger(value))
  );
}

function isNullableDays(value: unknown): value is number | null {
  return value === null || isCount(value);
}

export function isFlightEvidence(value: unknown): value is FlightEvidence {
  if (!isObject(value) || !isObject(value.quality_counts)) {
    return false;
  }

  const meanNdvi = value.mean_ndvi;
  const issueShare = value.issue_share;
  const counts = value.quality_counts;

  return (
    (meanNdvi === null ||
      (isFiniteNumber(meanNdvi) && meanNdvi >= -1 && meanNdvi <= 1)) &&
    isCount(value.valid_observations) &&
    (issueShare === null ||
      (isFiniteNumber(issueShare) && issueShare >= 0 && issueShare <= 1)) &&
    isCount(counts.usable) &&
    isCount(counts.cloudy) &&
    isCount(counts.retake)
  );
}

export function isBeforeAfterItem(value: unknown): value is BeforeAfterItem {
  if (!isObject(value)) {
    return false;
  }

  const closedOn = value.closed_on;

  if (typeof closedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(closedOn)) {
    return false;
  }

  const date = new Date(`${closedOn}T00:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== closedOn
  ) {
    return false;
  }

  return (
    isFiniteNumber(value.task_id) &&
    Number.isSafeInteger(value.task_id) &&
    isFiniteNumber(value.field_id) &&
    Number.isSafeInteger(value.field_id) &&
    isNullableId(value.before_flight_id) &&
    isNullableId(value.after_flight_id) &&
    isNullableDays(value.before_days) &&
    isNullableDays(value.after_days) &&
    (value.before_evidence === null ||
      isFlightEvidence(value.before_evidence)) &&
    (value.after_evidence === null || isFlightEvidence(value.after_evidence))
  );
}

export function formatAnalyticsNumber(value: unknown): string {
  return isFiniteNumber(value) ? numberFormatter.format(value) : "—";
}

export function formatAnalyticsShare(value: unknown): string {
  return isFiniteNumber(value) && value >= 0 && value <= 1
    ? percentFormatter.format(value)
    : "—";
}

export function formatAnalyticsDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "—";
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return "—";
  }

  return value.split("-").reverse().join(".");
}

export function getNdviDifference(
  beforeEvidence: unknown,
  afterEvidence: unknown,
): number | null {
  if (
    !isFlightEvidence(beforeEvidence) ||
    !isFlightEvidence(afterEvidence) ||
    beforeEvidence.mean_ndvi === null ||
    afterEvidence.mean_ndvi === null
  ) {
    return null;
  }

  const difference = Number(
    (afterEvidence.mean_ndvi - beforeEvidence.mean_ndvi).toFixed(3),
  );

  return Object.is(difference, -0) ? 0 : difference;
}

export function formatNdviDifference(value: number | null): string {
  if (value === null) {
    return "Недостаточно данных";
  }

  return `${value > 0 ? "+" : ""}${numberFormatter.format(value)}`;
}
