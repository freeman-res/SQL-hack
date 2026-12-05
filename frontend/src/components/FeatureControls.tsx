import { useCallback, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useApi } from "../api/useApi";
import { getField } from "../api/fields";
import { useFeatureData } from "../api/useFeatureData";
import { useFeatureNavigation } from "../api/featureNavigation";
import type { DemoTarget, Period } from "../api/featureTypes";
import {
  checkPeriod,
  featureDate,
  parseFeatureDate,
} from "../utils/featureHelpers";
import "./Features.css";

export function FeatureNotice({ children }: { children?: ReactNode }) {
  return (
    <p className="features-notice">
      {children ??
        "Демонстрационный режим. Используется отдельный тестовый участок. Геометрии и результаты не относятся к настоящему полю и не записываются в PostgreSQL."}
    </p>
  );
}

export function FeatureUnavailable() {
  return (
    <p className="features-notice" role="status">
      Функция пока недоступна. Требуется подключение серверного модуля.
    </p>
  );
}

export function FeatureError({
  text,
  retry,
}: {
  text?: string | null;
  retry?: () => void;
}) {
  return text ? (
    <div className="features-error" role="alert">
      <p>{text}</p>
      {retry && (
        <button className="features-button" type="button" onClick={retry}>
          Повторить запрос
        </button>
      )}
    </div>
  ) : null;
}

export function FeatureFieldHeader({ fieldId }: { fieldId: number | null }) {
  const api = useApi();

  const load = useCallback(
    (signal: AbortSignal) =>
      fieldId === null ? Promise.resolve(null) : getField(api, fieldId, signal),
    [api, fieldId],
  );

  const resource = useFeatureData(load);

  if (fieldId === null) {
    return <h2>Демонстрационный участок · ДЕМО-NDVI</h2>;
  }

  return (
    <div>
      <h2>
        {resource.data
          ? `${resource.data.name} · ${resource.data.code}`
          : `Выбранное поле · ID ${fieldId}`}
      </h2>

      {resource.loading && <p role="status">Загружаем название поля…</p>}
      <FeatureError text={resource.error} />
    </div>
  );
}

export function FeatureLinks({ links }: { links: DemoTarget[] }) {
  const navigation = useFeatureNavigation();

  const labels = {
    field: "Поле",
    image: "Снимок",
    observation: "Наблюдение",
    issue: "Проблема",
    task: "Поручение",
    comparison: "Сравнение",
  };

  return (
    <div className="features-actions">
      {links.map((link) => (
        <button
          className="features-link"
          type="button"
          key={`${link.kind}:${link.id}`}
          onClick={() => navigation.open(link)}
        >
          {labels[link.kind]} · {link.id}
        </button>
      ))}
    </div>
  );
}

export function FeaturePeriod({
  value,
  onApply,
}: {
  value: Period;
  onApply: (value: Period) => void;
}) {
  const [from, setFrom] = useState(() =>
    value.from ? featureDate(value.from) : "",
  );

  const [to, setTo] = useState(() => (value.to ? featureDate(value.to) : ""));

  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const start = from.trim() ? parseFeatureDate(from) : "";
    const end = to.trim() ? parseFeatureDate(to) : "";

    if (start === null || end === null) {
      setError("Введите существующие даты в формате ДД.ММ.ГГГГ.");
      return;
    }

    try {
      const period = { from: start, to: end };
      checkPeriod(period);
      setError("");
      onApply(period);
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "Некорректный период.",
      );
    }
  }

  return (
    <form className="features-form" onSubmit={submit} noValidate>
      <div className="features-actions">
        <label>
          Период с
          <input
            placeholder="ДД.ММ.ГГГГ"
            maxLength={10}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>

        <label>
          Период по
          <input
            placeholder="ДД.ММ.ГГГГ"
            maxLength={10}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>

        <button className="features-button" type="submit">
          Применить
        </button>

        <button
          className="features-button"
          type="button"
          onClick={() => {
            setFrom("");
            setTo("");
            setError("");
            onApply({ from: "", to: "" });
          }}
        >
          Сбросить период
        </button>
      </div>

      <FeatureError text={error} />
    </form>
  );
}

export function FeatureReset({
  onReset,
  disabled,
}: {
  onReset: () => void;
  disabled?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="features-actions">
      {confirm ? (
        <>
          <span>Удалить тестовые данные только этой функции?</span>
          <button
            className="features-button"
            type="button"
            disabled={disabled}
            onClick={() => {
              setConfirm(false);
              onReset();
            }}
          >
            Подтвердить сброс
          </button>
          <button
            className="features-button"
            type="button"
            disabled={disabled}
            onClick={() => setConfirm(false)}
          >
            Отмена
          </button>
        </>
      ) : (
        <button
          className="features-button"
          type="button"
          disabled={disabled}
          onClick={() => setConfirm(true)}
        >
          Сбросить тестовые данные
        </button>
      )}
    </div>
  );
}
