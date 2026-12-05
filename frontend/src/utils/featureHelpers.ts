import type { Geometry, Period } from "../api/featureTypes";

export function parseFeatureDate(text: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text.trim());

  if (!match) return null;

  const value = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${value}T00:00:00Z`);

  return Number(match[3]) > 0 &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

export function featureDate(value: string | null): string {
  return value ? value.slice(0, 10).split("-").reverse().join(".") : "—";
}

export function featureToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function checkPeriod(period: Period): void {
  for (const value of [period.from, period.to]) {
    if (value && parseFeatureDate(featureDate(value)) !== value) {
      throw new Error("Укажите существующие даты.");
    }
  }

  if (period.from && period.to && period.from > period.to) {
    throw new Error("Начало периода не может быть позже окончания.");
  }
}

export function inPeriod(value: string | null, period: Period): boolean {
  return (
    value !== null &&
    (!period.from || value.slice(0, 10) >= period.from) &&
    (!period.to || value.slice(0, 10) <= period.to)
  );
}

export function geometryPolygons(geometry: Geometry): number[][][][] {
  return geometry.type === "Polygon"
    ? [geometry.coordinates]
    : geometry.coordinates;
}

export function validateGeometry(input: unknown): Geometry {
  if (typeof input !== "object" || input === null || !("type" in input)) {
    throw new Error("Ожидается GeoJSON Polygon или MultiPolygon.");
  }

  if (input.type === "Feature" && "geometry" in input) {
    return validateGeometry(input.geometry);
  }

  if (
    (input.type !== "Polygon" && input.type !== "MultiPolygon") ||
    !("coordinates" in input)
  ) {
    throw new Error(
      "Поддерживаются только Polygon, MultiPolygon или Feature с такой геометрией.",
    );
  }

  const coordinates: unknown = input.coordinates;

  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    throw new Error("Геометрия не содержит координат.");
  }

  const polygons: unknown[] =
    input.type === "Polygon" ? [coordinates] : coordinates;

  let count = 0;

  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || polygon.length === 0) {
      throw new Error("Полигон не содержит колец.");
    }

    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 4) {
        throw new Error(
          "Кольцо должно содержать минимум четыре позиции с замыканием.",
        );
      }

      const points: number[][] = [];

      for (const point of ring) {
        if (
          !Array.isArray(point) ||
          point.length !== 2 ||
          !point.every(
            (value: unknown) =>
              typeof value === "number" && Number.isFinite(value),
          )
        ) {
          throw new Error(
            "Каждая позиция должна содержать две конечные числовые координаты.",
          );
        }

        const pair = point as number[];

        if (Math.abs(pair[0]) > 180 || Math.abs(pair[1]) > 90) {
          throw new Error(
            "Долгота должна быть в пределах ±180°, широта — ±90°.",
          );
        }

        points.push(pair);

        if (++count > 100000) {
          throw new Error(
            "Для демонстрации допускается не более 100000 координат.",
          );
        }
      }

      const first = points[0];
      const last = points[points.length - 1];

      if (first[0] !== last[0] || first[1] !== last[1]) {
        throw new Error(
          "Кольцо должно быть замкнуто: последняя позиция равна первой.",
        );
      }

      if (new Set(points.map((point) => `${point[0]},${point[1]}`)).size < 3) {
        throw new Error("В кольце недостаточно различных точек.");
      }

      const signedArea = points
        .slice(1)
        .reduce(
          (sum, point, index) =>
            sum + points[index][0] * point[1] - point[0] * points[index][1],
          0,
        );

      if (Math.abs(signedArea) < 1e-12) {
        throw new Error("Контур явно вырожден или имеет нулевую площадь.");
      }
    }
  }

  return structuredClone(input) as Geometry;
}

export function parseFeatureGeoJSON(text: string): Geometry {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Некорректный JSON.");
  }

  return validateGeometry(value);
}

export function featureMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Не удалось выполнить действие.";
}
