import { useState } from "react";
import type { FormEvent } from "react";
import "./DateSliceInput.css";

interface DateSliceInputProps {
  value: string;
  onApply: (value: string) => void;
}

function toDisplayDate(value: string): string {
  return value.split("-").reverse().join(".");
}

function toApiDate(value: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());

  if (!match) {
    return null;
  }

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  const date = new Date(`${isoDate}T00:00:00Z`);

  if (
    Number(year) < 1 ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== isoDate
  ) {
    return null;
  }

  return isoDate;
}

export default function DateSliceInput({
  value,
  onApply,
}: DateSliceInputProps) {
  const [draft, setDraft] = useState(() => toDisplayDate(value));

  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const apiDate = toApiDate(draft);

    if (!apiDate) {
      setError("Введите существующую дату в формате ДД.ММ.ГГГГ.");
      return;
    }

    setError(null);
    setDraft(toDisplayDate(apiDate));
    onApply(apiDate);
  }

  return (
    <form className="date-slice" onSubmit={handleSubmit} noValidate>
      <div className="date-slice__row">
        <label htmlFor="dashboard-slice-date">Дата среза</label>

        <input
          id="dashboard-slice-date"
          name="as_of"
          type="text"
          placeholder="ДД.ММ.ГГГГ"
          maxLength={10}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "dashboard-slice-date-error" : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
        />

        <button type="submit">Применить</button>
      </div>

      {error && (
        <p
          id="dashboard-slice-date-error"
          className="date-slice__error"
          role="alert"
        >
          {error}
        </p>
      )}
    </form>
  );
}
