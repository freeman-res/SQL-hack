import { capturedAtToUtc } from "../api/flightImages";

export function dateInputToIso(value: string): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());

  if (!match) {
    throw new Error("Введите дату в формате ДД.ММ.ГГГГ.");
  }

  const [, day, month, year] = match;

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));

  if (
    Number(year) < 1 ||
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() + 1 !== Number(month) ||
    date.getUTCDate() !== Number(day)
  ) {
    throw new Error("Укажите существующую дату.");
  }

  return `${year}-${month}-${day}`;
}

export function dateTimeInputToUtc(value: string): string {
  const match = /^(\d{2}\.\d{2}\.\d{4})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(
    value.trim(),
  );

  if (!match) {
    throw new Error("Введите дату и время в формате ДД.ММ.ГГГГ ЧЧ:ММ.");
  }

  const [, date, time] = match;

  return capturedAtToUtc(`${dateInputToIso(date)}T${time}`);
}

export function formatDateTimeInput(value?: string): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const pad = (part: number) => String(part).padStart(2, "0");

  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = String(date.getFullYear()).padStart(4, "0");
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());
  const second = pad(date.getSeconds());

  return `${day}.${month}.${year} ${hour}:${minute}:${second}`;
}
