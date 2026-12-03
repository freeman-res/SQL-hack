import { useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../api/useApi";
import { ApiError } from "../api/client";
import type { Row } from "../api/types";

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
export default function EntryForm({
  title,
  path,
  fields,
  method = "POST",
  transform,
  onSaved,
  onCancel,
}: {
  title: string;
  path: string;
  fields: InputSpec[];
  method?: "POST" | "PATCH";
  transform?: (data: Record<string, unknown>) => Record<string, unknown>;
  onSaved: (row: Row) => void;
  onCancel: () => void;
}) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      let data: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = String(form.get(field.name) ?? "").trim();
        data[field.name] =
          field.type === "multi"
            ? form
                .getAll(field.name)
                .map((value) => (field.numeric ? Number(value) : String(value)))
            : raw === ""
              ? null
              : field.type === "number" || field.numeric
                ? Number(raw)
                : field.type === "datetime-local"
                  ? new Date(raw).toISOString()
                  : raw;
      }
      if (transform) data = transform(data);
      if (!api.write) {
        throw new Error("Сохранение недоступно. Войдите в систему повторно.");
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
      if (e instanceof ApiError && e.status === 409)
        message +=
          ". Обновите карточку и проверьте актуальный статус или уникальность записи.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="ops-panel" aria-label={title}>
      <h2>{title}</h2>
      <form onSubmit={submit} className="ops-form">
        <fieldset disabled={busy}>
          {fields.map((field) => (
            <label key={field.name}>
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
                  type={field.type ?? "text"}
                  required={field.required}
                  min={field.min}
                  max={field.max}
                  step={
                    field.step ?? (field.type === "number" ? "any" : undefined)
                  }
                  defaultValue={field.initial}
                />
              )}
              {field.type === "multi" && (
                <small>Для нескольких оснований удерживайте Ctrl / Cmd.</small>
              )}
              {field.type === "datetime-local" && (
                <small>Местное время браузера; сохраняется в UTC.</small>
              )}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="ops-toolbar">
          <button type="submit" disabled={busy}>
            {busy ? "Сохраняем…" : "Подтвердить"}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Отмена
          </button>
        </div>
      </form>
    </section>
  );
}
