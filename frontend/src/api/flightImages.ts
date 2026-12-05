import type { ProtectedApi } from "./ApiContext";
import { ApiError } from "./client";
import type { ImageRecord, Row } from "./types";

export const MAX_IMAGE_BYTES = 26_214_400;

export const IMAGE_ACCEPT =
  ".jpg,.jpeg,.png,.tif,.tiff,image/jpeg,image/png,image/tiff";

export interface UploadedImage extends ImageRecord {
  download_url: string;
  size_bytes: number;
  content_type: string;
  sha256: string;
}

export function imageFileName(image: Row): string {
  if (
    typeof image.original_name === "string" &&
    image.original_name.trim() !== ""
  ) {
    return image.original_name;
  }

  if (typeof image.file_path === "string" && image.file_path) {
    return image.file_path.split(/[\\/]/).pop() || `Снимок ${image.id}`;
  }

  return `Снимок ${image.id}`;
}

export function formatImageSize(bytes: number): string {
  const format = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 2,
  });

  if (bytes >= 1024 * 1024) {
    return `${format.format(bytes / (1024 * 1024))} МиБ`;
  }

  if (bytes >= 1024) {
    return `${format.format(bytes / 1024)} КиБ`;
  }

  return `${format.format(bytes)} байт`;
}

export function getImageFormat(name: string): string | null {
  if (/\.jpe?g$/i.test(name)) return "JPG";
  if (/\.png$/i.test(name)) return "PNG";
  if (/\.tiff?$/i.test(name)) return "TIFF";
  return null;
}

export function validateImageSelection(file: File): string | null {
  const format = getImageFormat(file.name);

  if (!format) {
    return "Допустимы только файлы JPG, PNG, TIF и TIFF.";
  }

  if (file.size === 0) {
    return "Выбранный файл пуст.";
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return "Размер файла превышает 25 МиБ.";
  }

  const type = file.type.toLowerCase();

  const types: Record<string, string[]> = {
    JPG: ["image/jpeg", "image/jpg", "image/pjpeg"],
    PNG: ["image/png", "image/x-png"],
    TIFF: ["image/tiff", "image/tif", "image/x-tiff"],
  };

  if (
    type !== "" &&
    type !== "application/octet-stream" &&
    !types[format].includes(type)
  ) {
    return "Тип файла не соответствует его расширению.";
  }

  return null;
}

export async function validateImageContents(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const format = getImageFormat(file.name);

  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  const png = [137, 80, 78, 71, 13, 10, 26, 10].every(
    (value, index) => bytes[index] === value,
  );

  const tiff =
    (bytes[0] === 0x49 &&
      bytes[1] === 0x49 &&
      (bytes[2] === 42 || bytes[2] === 43) &&
      bytes[3] === 0) ||
    (bytes[0] === 0x4d &&
      bytes[1] === 0x4d &&
      bytes[2] === 0 &&
      (bytes[3] === 42 || bytes[3] === 43));

  if (
    (format === "JPG" && jpeg) ||
    (format === "PNG" && png) ||
    (format === "TIFF" && tiff)
  ) {
    return;
  }

  throw new Error(
    "Содержимое файла не соответствует формату JPG, PNG или TIFF.",
  );
}

export function capturedAtToUtc(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    value,
  );

  if (!match) {
    throw new Error("Укажите корректные дату и время съёмки.");
  }

  const [, year, month, day, hour, minute, second = "0"] = match;
  const date = new Date(value);

  if (
    Number(year) < 1 ||
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== Number(year) ||
    date.getMonth() + 1 !== Number(month) ||
    date.getDate() !== Number(day) ||
    date.getHours() !== Number(hour) ||
    date.getMinutes() !== Number(minute) ||
    date.getSeconds() !== Number(second)
  ) {
    throw new Error("Укажите существующие дату и время съёмки.");
  }

  return date.toISOString();
}

export function imageErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error
      ? error.message
      : "Не удалось выполнить действие со снимком.";
  }

  const messages = Array.isArray(error.details)
    ? error.details.flatMap((detail: unknown) => {
        if (
          typeof detail === "object" &&
          detail !== null &&
          "msg" in detail &&
          typeof detail.msg === "string"
        ) {
          return [detail.msg];
        }

        return [];
      })
    : [];

  return messages.length > 0
    ? `${error.message} ${messages.join("; ")}`
    : error.message;
}

export async function uploadFlightImage(
  api: ProtectedApi,
  flightId: number,
  file: File,
  capturedAt: string,
  signal?: AbortSignal,
): Promise<UploadedImage> {
  if (!Number.isSafeInteger(flightId)) {
    throw new Error("Некорректный идентификатор рейса.");
  }

  if (!api.upload) {
    throw new Error("Загрузка недоступна. Войдите в систему повторно.");
  }

  const body = new FormData();
  body.append("file", file);
  body.append("captured_at", capturedAt);

  const image = await api.upload<UploadedImage>(
    `/flights/${flightId}/images/upload`,
    body,
    signal,
  );

  if (
    !image ||
    !Number.isSafeInteger(image.id) ||
    typeof image.download_url !== "string" ||
    image.download_url.trim() === "" ||
    !Number.isSafeInteger(image.size_bytes) ||
    image.size_bytes < 0 ||
    typeof image.content_type !== "string" ||
    typeof image.sha256 !== "string"
  ) {
    throw new Error(
      "Сервер вернул неполные сведения о загруженном снимке. Обновите список перед повторной отправкой.",
    );
  }

  return image;
}
