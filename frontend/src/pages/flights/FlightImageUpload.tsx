import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent } from "react";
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

type FileCheck = "idle" | "checking" | "valid" | "invalid";

function containsFiles(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes("Files");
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
  const validationRef = useRef(0);
  const dragDepthRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [fileCheck, setFileCheck] = useState<FileCheck>("idle");
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);

  const [captureDate, setCaptureDate] = useState("");
  const [captureTime, setCaptureTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    function preventFileNavigation(event: globalThis.DragEvent) {
      if (event.dataTransfer && containsFiles(event.dataTransfer)) {
        event.preventDefault();
      }
    }

    function finishDragging(event: globalThis.DragEvent) {
      preventFileNavigation(event);
      dragDepthRef.current = 0;
      setDragging(false);
    }

    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", finishDragging);
    window.addEventListener("dragend", finishDragging);

    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", finishDragging);
      window.removeEventListener("dragend", finishDragging);

      validationRef.current += 1;
      requestRef.current?.abort();
    };
  }, []);

  function clearNativeInput() {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function selectFiles(files: File[]) {
    if (requestRef.current) {
      return;
    }

    const validationNumber = ++validationRef.current;

    setError("");
    setFileError("");
    clearNativeInput();

    if (files.length !== 1) {
      setFile(null);
      setFileCheck("invalid");
      setFileError(
        files.length > 1
          ? "За одну операцию можно загрузить один снимок. Выберите один файл."
          : "Не удалось получить файл. Перетащите один снимок или выберите его на компьютере.",
      );
      return;
    }

    const selected = files[0];

    setFile(selected);

    const selectionError = validateImageSelection(selected);

    if (selectionError) {
      setFileCheck("invalid");
      setFileError(selectionError);
      return;
    }

    setFileCheck("checking");

    try {
      await validateImageContents(selected);

      if (validationRef.current !== validationNumber) {
        return;
      }

      setFileCheck("valid");
    } catch (validationError: unknown) {
      if (validationRef.current !== validationNumber) {
        return;
      }

      setFileCheck("invalid");
      setFileError(imageErrorMessage(validationError));
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);

    // Закрытие системного окна без выбора не сбрасывает текущий файл.
    if (files.length === 0) {
      return;
    }

    void selectFiles(files);
  }

  function removeFile() {
    if (requestRef.current) {
      return;
    }

    validationRef.current += 1;
    setFile(null);
    setFileCheck("idle");
    setFileError("");
    setError("");
    clearNativeInput();
  }

  function dragEnter(event: DragEvent<HTMLDivElement>) {
    if (!containsFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (requestRef.current) {
      return;
    }

    dragDepthRef.current += 1;
    setDragging(true);
  }

  function dragOver(event: DragEvent<HTMLDivElement>) {
    if (!containsFiles(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    event.dataTransfer.dropEffect = requestRef.current ? "none" : "copy";
  }

  function dragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();

    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);

    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();

    dragDepthRef.current = 0;
    setDragging(false);

    if (requestRef.current) {
      return;
    }

    if (!containsFiles(event.dataTransfer)) {
      return;
    }

    void selectFiles(Array.from(event.dataTransfer.files));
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

    if (fileCheck !== "valid") {
      setError(
        fileCheck === "checking"
          ? "Дождитесь окончания проверки файла."
          : "Выберите файл, прошедший предварительную проверку.",
      );
      return;
    }

    if (!captureDate || !captureTime) {
      setError("Укажите дату и время съёмки.");
      return;
    }

    let capturedAtUtc: string;

    try {
      capturedAtUtc = capturedAtToUtc(`${captureDate}T${captureTime}`);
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
      // Перед отправкой повторно используем существующие проверки.
      const selectionError = validateImageSelection(file);

      if (selectionError) {
        setFileCheck("invalid");
        setFileError(selectionError);
        return;
      }

      try {
        await validateImageContents(file);
      } catch (validationError: unknown) {
        if (!controller.signal.aborted) {
          setFileCheck("invalid");
          setFileError(imageErrorMessage(validationError));
        }
        return;
      }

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

          <div
            className={[
              "flight-images__dropzone",
              dragging ? "flight-images__dropzone--active" : "",
              busy ? "flight-images__dropzone--disabled" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onDragEnter={dragEnter}
            onDragOver={dragOver}
            onDragLeave={dragLeave}
            onDrop={dropFile}
          >
            <svg
              className="flight-images__drop-icon"
              viewBox="0 0 48 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M24 31V9m-8 8 8-8 8 8" />
              <path d="M10 29v8a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-8" />
            </svg>

            <p className="flight-images__drop-title">Перетащите снимок сюда</p>

            <p className="flight-images__drop-description">
              или выберите файл на компьютере
            </p>

            <button
              className="flight-button flight-button--secondary"
              type="button"
              onClick={() => inputRef.current?.click()}
            >
              Выбрать файл
            </button>

            <p className="flight-images__note">
              JPG, PNG, TIF, TIFF · до 25 МиБ
            </p>
          </div>

          {file && (
            <div className="flight-images__file-card">
              <svg
                className="flight-images__file-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" />
                <path d="M14 3v6h6M8 14h8M8 17h5" />
              </svg>

              <dl className="flight-images__selected-file">
                <div>
                  <dt>Название</dt>
                  <dd>{file.name}</dd>
                </div>

                <div>
                  <dt>Формат</dt>
                  <dd>{getImageFormat(file.name) ?? "Не поддерживается"}</dd>
                </div>

                <div>
                  <dt>Размер</dt>
                  <dd>{formatImageSize(file.size)}</dd>
                </div>
              </dl>

              <button
                className="flight-images__remove-file"
                type="button"
                onClick={removeFile}
                aria-label={`Убрать файл ${file.name} из формы`}
                title="Убрать файл из формы"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          )}

          <div aria-live="polite" aria-atomic="true">
            {fileCheck === "checking" && (
              <p className="flight-images__note">
                Проверяем формат, размер и содержимое файла…
              </p>
            )}

            {fileCheck === "valid" && (
              <p className="flight-images__check-success">
                Предварительная проверка пройдена. Формат, размер и сигнатура
                файла соответствуют требованиям.
              </p>
            )}

            {fileError && <p className="flight-images__error">{fileError}</p>}
          </div>

          <div className="flight-images__capture-fields">
            <label
              className="flight-images__capture-field"
              htmlFor={`${generatedId}-date`}
            >
              Дата съёмки
              <input
                id={`${generatedId}-date`}
                type="date"
                required
                value={captureDate}
                aria-describedby={`${generatedId}-timezone`}
                onChange={(event) => {
                  setCaptureDate(event.target.value);
                  setError("");
                }}
              />
            </label>

            <label
              className="flight-images__capture-field"
              htmlFor={`${generatedId}-time`}
            >
              Время съёмки
              <input
                id={`${generatedId}-time`}
                type="time"
                step="1"
                required
                value={captureTime}
                aria-describedby={`${generatedId}-timezone`}
                onChange={(event) => {
                  setCaptureTime(event.target.value);
                  setError("");
                }}
              />
            </label>
          </div>

          <p className="flight-images__note" id={`${generatedId}-timezone`}>
            Местное время браузера
            {timeZone ? ` (${timeZone})` : ""}; перед отправкой переводится в
            UTC.
          </p>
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
          <button
            className="flight-button"
            type="submit"
            disabled={busy || !file || fileCheck !== "valid"}
          >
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
