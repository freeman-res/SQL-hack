import { Fragment, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useApi } from "../api/useApi";
import { ApiError } from "../api/client";
import type { Row } from "../api/types";
import { dateTimeInputToUtc, formatDateTimeInput } from "../utils/dateInputs";

export type InputSpec = {
  name: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "date"
    | "datetime-local"
    | "textarea"
    | "select"
    | "multi";
  options?: { value: string; label: string }[];
  required?: boolean;
  numeric?: boolean;
  min?: number | string;
  max?: number;
  step?: string;
  initial?: string;
};

interface EntryFormProps {
  title: string;
  path: string;
  fields: InputSpec[];
  method?: "POST" | "PATCH";
  transform?: (data: Record<string, unknown>) => Record<string, unknown>;
  onSaved: (row: Row) => void;
  onCancel: () => void;

  className?: string;
  submitLabel?: string;
  cancelLabel?: string;
  submitDisabled?: boolean;
  beforeFields?: ReactNode;
  beforeField?: {
    name: string;
    content: ReactNode;
  };
}

export default function EntryForm({
  title,
  path,
  fields,
  method = "POST",
  transform,
  onSaved,
  onCancel,
  className = "",
  submitLabel = "Подтвердить",
  cancelLabel = "Отмена",
  submitDisabled = false,
  beforeFields,
  beforeField,
}: EntryFormProps) {
  const api = useApi();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const useDottedDateTime =
    path === "/flights" || /^\/flights\/\d+\/images$/.test(path);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || submitDisabled) return;

    const form = new FormData(event.currentTarget);

    setError("");
    setBusy(true);

    try {
      let data: Record<string, unknown> = {};

      for (const field of fields) {
        const raw = String(form.get(field.name) ?? "").trim();

        if (field.type === "multi") {
          data[field.name] = form
            .getAll(field.name)
            .map((value) => (field.numeric ? Number(value) : String(value)));
          continue;
        }

        if (raw === "") {
          data[field.name] = null;
          continue;
        }

        if (field.type === "number" || field.numeric) {
          data[field.name] = Number(raw);
          continue;
        }

        if (field.type === "datetime-local") {
          try {
            data[field.name] = useDottedDateTime
              ? dateTimeInputToUtc(raw)
              : new Date(raw).toISOString();
          } catch (validationError: unknown) {
            const message =
              validationError instanceof Error
                ? validationError.message
                : "Укажите корректные дату и время.";

            throw new Error(`${field.label}: ${message}`, {
              cause: validationError,
            });
          }

          continue;
        }

        data[field.name] = raw;
      }

      if (transform) data = transform(data);

      if (!api.write) {
        throw new Error("Сохранение недоступно. Войдите в систему повторно");
      }

      const row = await api.write<Row>(path, method, data);

      onSaved(row);
    } catch (e: unknown) {
      let message = e instanceof Error ? e.message : "Не удалось сохранить";

      if (e instanceof ApiError && Array.isArray(e.details)) {
        const details = e.details as { loc?: string[]; msg?: string }[];

        message +=
          ": " +
          details
            .map(
              (d) =>
                `${fields.find((f) => d.loc?.includes(f.name))?.label ?? "Данные"} — ${d.msg ?? "некорректное значение"}`,
            )
            .join("; ");
      }

      if (e instanceof ApiError && e.status === 409) {
        message +=
          ". Обновите карточку и проверьте актуальный статус или уникальность записи";
      }

      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={["ops-panel", className].filter(Boolean).join(" ")}
      aria-label={title}
    >
      <h2>{title}</h2>

      <form onSubmit={submit} className="ops-form" aria-busy={busy}>
        <fieldset disabled={busy}>
          {beforeFields && (
            <div className="entry-form__before-fields">{beforeFields}</div>
          )}

          {fields.map((field) => {
            const dottedDateTime =
              useDottedDateTime && field.type === "datetime-local";

            return (
              <Fragment key={field.name}>
                {beforeField?.name === field.name && beforeField.content}

                <label className="entry-form__field" data-field={field.name}>
                  {field.label}

                  {field.type === "textarea" ? (
                    <textarea
                      aria-label={field.label}
                      name={field.name}
                      required={field.required}
                      defaultValue={field.initial}
                    />
                  ) : field.type === "select" || field.type === "multi" ? (
                    <select
                      aria-label={field.label}
                      name={field.name}
                      multiple={field.type === "multi"}
                      required={field.required}
                      defaultValue={
                        field.type === "multi" ? [] : (field.initial ?? "")
                      }
                    >
                      {field.type !== "multi" && (
                        <option value="">Выберите…</option>
                      )}

                      {field.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label={field.label}
                      name={field.name}
                      type={dottedDateTime ? "text" : (field.type ?? "text")}
                      required={field.required}
                      min={dottedDateTime ? undefined : field.min}
                      max={dottedDateTime ? undefined : field.max}
                      step={
                        dottedDateTime
                          ? undefined
                          : (field.step ??
                            (field.type === "number" ? "any" : undefined))
                      }
                      placeholder={
                        dottedDateTime ? "ДД.ММ.ГГГГ ЧЧ:ММ" : undefined
                      }
                      maxLength={dottedDateTime ? 19 : undefined}
                      pattern={
                        dottedDateTime
                          ? "[0-9]{2}\\.[0-9]{2}\\.[0-9]{4} [0-9]{2}:[0-9]{2}(:[0-9]{2})?"
                          : undefined
                      }
                      title={
                        dottedDateTime
                          ? "Дата и время: ДД.ММ.ГГГГ ЧЧ:ММ. Можно указать секунды: ЧЧ:ММ:СС."
                          : undefined
                      }
                      defaultValue={
                        dottedDateTime
                          ? formatDateTimeInput(field.initial)
                          : field.initial
                      }
                    />
                  )}

                  {field.type === "multi" && (
                    <small>
                      Для нескольких оснований удерживайте Ctrl / Cmd
                    </small>
                  )}
                  {field.type === "datetime-local" && !useDottedDateTime && (
                    <small>Местное время браузера; сохраняется в UTC.</small>
                  )}
                </label>
              </Fragment>
            );
          })}
        </fieldset>

        {error && <p role="alert">{error}</p>}

        <div className="ops-toolbar">
          <button type="submit" disabled={busy || submitDisabled}>
            {busy ? "Сохраняем…" : submitLabel}
          </button>

          <button type="button" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      </form>
    </section>
  );
}
