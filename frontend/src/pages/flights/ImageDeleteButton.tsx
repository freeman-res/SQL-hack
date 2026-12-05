import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { ImageDeleteResult } from "../../api/types";
import { imageErrorMessage } from "../../api/flightImages";

interface ImageDeleteButtonProps {
  imageId: number;
  observationCount?: number;
  onDelete?: (
    imageId: number,
    signal?: AbortSignal,
  ) => Promise<ImageDeleteResult>;
  onDeleted: (result: ImageDeleteResult) => void;
}

const observationsMessage =
  "Невозможно удалить снимок, поскольку с ним связаны наблюдения";

export default function ImageDeleteButton({
  imageId,
  observationCount,
  onDelete,
  onDeleted,
}: ImageDeleteButtonProps) {
  const requestRef = useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const hasObservations = (observationCount ?? 0) > 0;

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
    };
  }, []);

  async function handleDelete() {
    if (!onDelete || hasObservations || requestRef.current) {
      return;
    }

    const confirmed = window.confirm(`Удалить снимок №${imageId}?`);

    if (!confirmed) {
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;

    setBusy(true);
    setError("");

    try {
      const result = await onDelete(imageId, controller.signal);

      if (!controller.signal.aborted) {
        onDeleted(result);
      }
    } catch (deleteError: unknown) {
      if (!controller.signal.aborted) {
        if (
          deleteError instanceof ApiError &&
          deleteError.status === 409 &&
          deleteError.code === "image_has_observations"
        ) {
          setError(observationsMessage);
        } else if (
          deleteError instanceof ApiError &&
          deleteError.status === 404
        ) {
          setError("Снимок не найден. Обновите список снимков рейса.");
        } else {
          setError(imageErrorMessage(deleteError));
        }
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

  const unavailableMessage = hasObservations
    ? observationsMessage
    : !onDelete
      ? "Удаление пока недоступно."
      : "";

  return (
    <div className="flight-images__delete">
      <button
        className="flight-button flight-button--secondary"
        type="button"
        disabled={!onDelete || hasObservations || busy}
        onClick={handleDelete}
        title={unavailableMessage || undefined}
        aria-label={`Удалить снимок №${imageId}`}
      >
        {busy ? "Удаляем…" : "Удалить"}
      </button>

      {unavailableMessage && (
        <small className="flight-images__note">{unavailableMessage}</small>
      )}

      {error && (
        <p className="flight-images__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
