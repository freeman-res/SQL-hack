import { useEffect, useRef, useState } from "react";
import { imageErrorMessage } from "../../api/flightImages";

interface ImageDeleteButtonProps {
  imageId: number;
  onDelete?: (imageId: number, signal?: AbortSignal) => Promise<void>;
  onDeleted: () => void;
}

export default function ImageDeleteButton({
  imageId,
  onDelete,
  onDeleted,
}: ImageDeleteButtonProps) {
  const requestRef = useRef<AbortController | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
    };
  }, []);

  async function handleDelete() {
    if (!onDelete || requestRef.current) {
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
      // Обработчик должен завершаться успешно только после
      // подтверждённого удаления на сервере.
      await onDelete(imageId, controller.signal);

      if (!controller.signal.aborted) {
        onDeleted();
      }
    } catch (deleteError: unknown) {
      if (!controller.signal.aborted) {
        setError(imageErrorMessage(deleteError));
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
    <div className="flight-images__delete">
      <button
        className="flight-button flight-button--secondary"
        type="button"
        disabled={!onDelete || busy}
        onClick={handleDelete}
        title={!onDelete ? "Удаление пока недоступно" : undefined}
        aria-label={`Удалить снимок №${imageId}`}
      >
        {busy ? "Удаляем…" : "Удалить"}
      </button>

      {!onDelete && (
        <small className="flight-images__note">Удаление пока недоступно.</small>
      )}

      {error && (
        <p className="flight-images__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
