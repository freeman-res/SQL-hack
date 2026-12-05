import { useEffect, useRef, useState } from "react";
import EntryForm from "../../components/EntryForm";
import { useApi } from "../../api/useApi";
import type { ImageDeleteResult, ImageRecord, Row } from "../../api/types";
import {
  formatImageSize,
  getImageFormat,
  imageErrorMessage,
  imageFileName,
} from "../../api/flightImages";
import { display } from "../../utils/formatters";
import FlightImageUpload from "./FlightImageUpload";
import ImageDeleteButton from "./ImageDeleteButton";
import ImageAnalysis from "./ImageAnalysis";
import "./FlightImages.css";

interface FlightImagesProps {
  data: Row;
  id: number;
  canOperator: boolean;
  onChanged: () => void;
  loading?: boolean;
  onImage?: (id: number) => void;
  onBack: () => void;
  onDeleteImage?: (
    imageId: number,
    signal?: AbortSignal,
  ) => Promise<ImageDeleteResult>;
}

interface ImageItemProps {
  image: ImageRecord;
  canDelete: boolean;
  onDelete?: (
    imageId: number,
    signal?: AbortSignal,
  ) => Promise<ImageDeleteResult>;
  onDeleted: (result: ImageDeleteResult) => void;
  onImage?: (id: number) => void;
  onAnalyze: (id: number) => void;
}

function formatCapturedAt(value: unknown): string {
  if (typeof value !== "string" || !value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return display(value);
  }

  return (
    new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

function ImageItem({
  image,
  canDelete,
  onDelete,
  onDeleted,
  onImage,
  onAnalyze,
}: ImageItemProps) {
  const api = useApi();

  const requestRef = useRef<AbortController | null>(null);

  const downloadsRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const name = imageFileName(image);
  const format = getImageFormat(name);

  const observationCount =
    typeof image.observation_count === "number" &&
    Number.isSafeInteger(image.observation_count) &&
    image.observation_count >= 0
      ? image.observation_count
      : undefined;

  const isTiff =
    format === "TIFF" ||
    (typeof image.content_type === "string" &&
      image.content_type.toLowerCase().includes("tif"));

  const canPreview =
    !isTiff &&
    (format === "JPG" ||
      format === "PNG" ||
      image.content_type === "image/jpeg" ||
      image.content_type === "image/png");

  const hasFile =
    typeof image.download_url === "string" && image.download_url.trim() !== "";

  const size =
    typeof image.size_bytes === "number" &&
    Number.isFinite(image.size_bytes) &&
    image.size_bytes >= 0
      ? formatImageSize(image.size_bytes)
      : "—";

  useEffect(() => {
    const downloads = downloadsRef.current;

    return () => {
      requestRef.current?.abort();

      for (const [url, timer] of downloads) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }

      downloads.clear();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function download(blob: Blob) {
    const url = URL.createObjectURL(blob);

    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      downloadsRef.current.delete(url);
    }, 60_000);

    downloadsRef.current.set(url, timer);

    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function openFile() {
    if (!hasFile || requestRef.current) return;
    if (previewUrl && canPreview) return;

    if (!api.getBlob) {
      setError("Открытие файла недоступно. Войдите в систему повторно.");
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;

    setBusy(true);
    setError("");

    try {
      const blob = await api.getBlob(
        `/images/${image.id}/file`,
        controller.signal,
      );

      if (controller.signal.aborted) return;

      const type = blob.type.toLowerCase();

      if (canPreview && ["image/jpeg", "image/png"].includes(type)) {
        setPreviewUrl(URL.createObjectURL(blob));
      } else {
        download(blob);
      }
    } catch (fileError: unknown) {
      if (!controller.signal.aborted) {
        setError(imageErrorMessage(fileError));
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
      }

      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  return (
    <li className="flight-images__item">
      <div className="flight-images__item-header">
        <h4>Снимок №{image.id}</h4>
        <span>{formatCapturedAt(image.captured_at)}</span>
      </div>

      <dl className="flight-images__details">
        <div>
          <dt>Название файла</dt>
          <dd>{name}</dd>
        </div>

        <div>
          <dt>Путь файла</dt>
          <dd>{display(image.file_path)}</dd>
        </div>

        <div>
          <dt>Размер</dt>
          <dd>{size}</dd>
        </div>

        <div>
          <dt>Тип файла</dt>
          <dd>{display(image.content_type)}</dd>
        </div>

        <div>
          <dt>Дата и время загрузки</dt>
          <dd>{formatCapturedAt(image.uploaded_at)}</dd>
        </div>

        {image.archive_folder != null && image.archive_folder !== "" && (
          <div>
            <dt>Папка архива</dt>
            <dd>{display(image.archive_folder)}</dd>
          </div>
        )}
      </dl>

      <button
        className="flight-images__open image-analysis__open"
        type="button"
        onClick={() => onAnalyze(image.id)}
      >
        Анализ NDVI
      </button>

      {hasFile && (
        <button
          className="flight-images__open"
          type="button"
          disabled={busy}
          onClick={openFile}
        >
          {busy ? "Получаем файл…" : canPreview ? "Открыть" : "Скачать"}
        </button>
      )}

      {error && (
        <p className="flight-images__error" role="alert">
          {error}
        </p>
      )}

      {previewUrl && (
        <div className="flight-images__preview">
          <img src={previewUrl} alt={`Снимок ${name}`} />

          <button
            className="flight-button flight-button--secondary"
            type="button"
            onClick={() => setPreviewUrl(null)}
          >
            Закрыть просмотр
          </button>
        </div>
      )}

      {onImage && (
        <div className="flight-images__upload-actions">
          <button
            className="flight-images__open"
            type="button"
            onClick={() => onImage(image.id)}
          >
            Создать наблюдение
          </button>
        </div>
      )}

      {canDelete && (
        <ImageDeleteButton
          imageId={image.id}
          observationCount={observationCount}
          onDelete={onDelete}
          onDeleted={onDeleted}
        />
      )}
    </li>
  );
}

export default function FlightImages({
  data,
  id,
  canOperator,
  onChanged,
  onImage,
  onDeleteImage,
  loading = false,
}: FlightImagesProps) {
  const [uploadOpen, setUploadOpen] = useState(true);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const [analysisImageId, setAnalysisImageId] = useState<number | null>(null);

  const images = Array.isArray(data.images)
    ? (data.images as ImageRecord[])
    : null;

  const analysisImage =
    images?.find((image) => image.id === analysisImageId) ?? null;

  const canRegister = !loading && canOperator && data.status === "completed";

  function handleSaved(message: string) {
    setUploadOpen(false);
    setArchiveOpen(false);
    setNotice(message);
    onChanged();
  }

  function handleDeleted(result: ImageDeleteResult) {
    setNotice(
      result.file_removed
        ? `Снимок №${result.image_id} удалён.`
        : `Запись снимка №${result.image_id} удалена. Удаление физического файла не подтверждено.`,
    );

    onChanged();
  }

  return (
    <div className="flight-images">
      <div className="flight-images__heading">
        <svg
          className="flight-images__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="8" cy="9" r="1.5" />
          <path d="m4 17 5-5 4 4 3-3 4 4" />
        </svg>

        <div>
          <h3>Материалы обследования</h3>
        </div>
      </div>

      {analysisImage && (
        <ImageAnalysis
          key={analysisImage.id}
          image={analysisImage}
          flightId={id}
          fieldId={typeof data.field_id === "number" ? data.field_id : null}
          fieldName={
            typeof data.field_name === "string" ? data.field_name : null
          }
          formatDateTime={formatCapturedAt}
          onClose={() => setAnalysisImageId(null)}
        />
      )}

      <div className="flight-images__content" hidden={analysisImage !== null}>
        {notice && (
          <p className="flight-images__success" role="status">
            {notice}
          </p>
        )}

        {canRegister && (
          <div className="flight-images__forms">
            {uploadOpen ? (
              <FlightImageUpload
                flightId={id}
                onCancel={() => setUploadOpen(false)}
                onSaved={(image) =>
                  handleSaved(`Снимок №${image.id} успешно загружен.`)
                }
              />
            ) : (
              <div className="flight-images__upload-actions">
                <button
                  className="flight-button"
                  type="button"
                  onClick={() => {
                    setNotice("");
                    setUploadOpen(true);
                  }}
                >
                  Загрузить файл
                </button>
              </div>
            )}

            <details
              className="flight-images__archive"
              open={archiveOpen}
              onToggle={(event) => {
                setArchiveOpen(event.currentTarget.open);
              }}
            >
              <summary className="flight-images__archive-summary">
                Регистрация архивного снимка по пути
              </summary>

              {archiveOpen && (
                <div className="flight-images__registration">
                  <EntryForm
                    title="Регистрация снимка по пути"
                    path={`/flights/${id}/images`}
                    fields={[
                      {
                        name: "file_path",
                        label: "Путь файла снимка",
                        required: true,
                      },
                      {
                        name: "captured_at",
                        label: "Дата и время съёмки",
                        type: "datetime-local",
                        required: true,
                      },
                      {
                        name: "archive_folder",
                        label: "Папка архива",
                      },
                    ]}
                    onCancel={() => setArchiveOpen(false)}
                    onSaved={() =>
                      handleSaved("Снимок зарегистрирован по пути.")
                    }
                  />

                  <p className="flight-images__note">
                    Регистрация сохраняет путь и сведения о снимке без передачи
                    файла.
                  </p>
                </div>
              )}
            </details>
          </div>
        )}

        {!loading && canOperator && data.status !== "completed" && (
          <p className="flight-images__note">
            Загрузка и регистрация снимков доступны для завершённых рейсов.
          </p>
        )}

        {!loading &&
          (images === null ? (
            <p className="flight-images__empty">
              Сведения о снимках не получены. Попробуйте обновить снимки рейса.
            </p>
          ) : images.length === 0 ? (
            <p className="flight-images__empty">
              Снимков этого рейса пока нет.
            </p>
          ) : (
            <ul className="flight-images__list">
              {images.map((image) => (
                <ImageItem
                  key={image.id}
                  image={image}
                  canDelete={canOperator}
                  onDelete={onDeleteImage}
                  onImage={canOperator ? onImage : undefined}
                  onAnalyze={setAnalysisImageId}
                  onDeleted={handleDeleted}
                />
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
