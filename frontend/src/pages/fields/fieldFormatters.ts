export function fieldTimestamp(value: string): number {
  const normalized = value.length === 10 ? `${value}T00:00:00Z` : value;

  return Date.parse(normalized);
}

export function formatFieldDate(value: string, includeTime = false): string {
  const timestamp = fieldTimestamp(value);

  if (!Number.isFinite(timestamp)) {
    return "Некорректная дата";
  }

  const showTime = includeTime && value.includes("T");

  const formatted = new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
    ...(showTime
      ? {
          hour: "2-digit",
          minute: "2-digit",
        }
      : {}),
  }).format(new Date(timestamp));

  return showTime ? `${formatted} UTC` : formatted;
}

export function formatFieldNumber(value: number | null): string {
  if (value === null) {
    return "Нет данных";
  }

  return value.toLocaleString("ru-RU", {
    maximumFractionDigits: 4,
  });
}

export function getEventLabel(type: string): string {
  switch (type) {
    case "flight":
      return "Полёт";
    case "inspection":
      return "Наземный обход";
    case "task":
      return "Поручение";
    case "observation":
      return "Наблюдение";
    default:
      return type;
  }
}
