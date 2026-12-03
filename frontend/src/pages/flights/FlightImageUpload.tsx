import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useApi } from "../../api/useApi";
import {
  capturedAtToUtc,
  formatImageSize,
  getImageFormat,
  IMAGE_ACCEPT,
  imageErrorMessage,
  uploadFlightImage,
  validateImageContents,
  validateImageSelection,
} from "../../api/flightImages";
import type { UploadedImage } from "../../api/flightImages";

interface FlightImageUploadProps {
  flightId: number;
  onSaved: (image: UploadedImage) => void;
  onCancel: () => void;
}

export default function FlightImageUpload({
  flightId,
  onSaved,
  onCancel,
}: FlightImageUploadProps) {
  const api = useApi();
  const generatedId = useId();

  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [capturedAt, setCapturedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
    };
  }, []);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;

    setFile(selected);
    setError(selected ? (validateImageSelection(selected) ?? "") : "");
  }

  function removeFile() {
    setFile(null);
    setError("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (requestRef.current) {
      return;
    }

    if (!file) {
      setError("Выберите файл снимка.");
      return;
    }

    const selectionError = validateImageSelection(file);

    if (selectionError) {
      setError(selectionError);
      return;
    }

    if (!capturedAt) {
      setError("Укажите дату и время съёмки.");
      return;
    }

    let capturedAtUtc: string;

    try {
      capturedAtUtc = capturedAtToUtc(capturedAt);
    } catch (validationError: unknown) {
      setError(imageErrorMessage(validationError));
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;

    setBusy(true);
    setError("");
    setStatus("Проверяем файл…");

    try {
      await validateImageContents(file);

      if (controller.signal.aborted) {
        return;
      }

      setStatus("Отправляем снимок…");

      const image = await uploadFlightImage(
        api,
        flightId,
        file,
        capturedAtUtc,
        controller.signal,
      );

      if (!controller.signal.aborted) {
        onSaved(image);
      }
    } catch (uploadError: unknown) {
      if (!controller.signal.aborted) {
        setError(imageErrorMessage(uploadError));
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
      }

      if (!controller.signal.aborted) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  return (
    <section className="flight-images__upload">
      <h3>Загрузка снимка</h3>

      <form onSubmit={submit} noValidate aria-busy={busy}>
        <fieldset disabled={busy}>
          <input
            ref={inputRef}
            id={`${generatedId}-file`}
            className="flight-images__file-input"
            type="file"
            accept={IMAGE_ACCEPT}
            onChange={chooseFile}
            aria-label="Файл снимка"
          />

          <div className="flight-images__upload-actions">
            <button
              className="flight-button flight-button--secondary"
              type="button"
              onClick={() => inputRef.current?.click()}
            >
              {file ? "Выбрать другой файл" : "Выбрать файл"}
            </button>

            {file && (
              <button
                className="flight-button flight-button--secondary"
                type="button"
                onClick={removeFile}
              >
                Убрать файл
              </button>
            )}
          </div>

          <p className="flight-images__note">
            JPG, PNG, TIF или TIFF. Не более 25 МиБ.
          </p>

          {file && (
            <dl className="flight-images__selected-file">
              <div>
                <dt>Название</dt>
                <dd>{file.name}</dd>
              </div>

              <div>
                <dt>Размер</dt>
                <dd>{formatImageSize(file.size)}</dd>
              </div>

              <div>
                <dt>Формат</dt>
                <dd>{getImageFormat(file.name) ?? "Не поддерживается"}</dd>
              </div>
            </dl>
          )}

          <label
            className="flight-images__capture-field"
            htmlFor={`${generatedId}-captured`}
          >
            Дата и время съёмки
            <input
              id={`${generatedId}-captured`}
              type="datetime-local"
              step="1"
              required
              value={capturedAt}
              onChange={(event) => {
                setCapturedAt(event.target.value);
                setError("");
              }}
            />
            <small>Местное время браузера; сохраняется в UTC.</small>
          </label>
        </fieldset>

        {error && (
          <p className="flight-images__error" role="alert">
            {error}
          </p>
        )}

        {busy && (
          <p className="flight-images__note" role="status">
            {status}
          </p>
        )}

        <div className="flight-images__upload-actions">
          <button className="flight-button" type="submit" disabled={busy}>
            {busy ? "Загружаем…" : "Загрузить снимок"}
          </button>

          <button
            className="flight-button flight-button--secondary"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Отмена
          </button>
        </div>
      </form>
    </section>
  );
}
