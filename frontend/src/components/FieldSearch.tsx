import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import { useApi } from "../api/useApi";
import type { ProtectedApi } from "../api/ApiContext";
import { getFieldSearchOptions } from "../api/fields";
import type { FieldSearchOption } from "../api/fields";
import "./FieldSearch.css";

interface FieldSearchProps {
  value: number | null;
  onChange: (fieldId: number | null) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}

type SourceState =
  | {
      api: ProtectedApi;
      revision: number;
      status: "success";
      options: FieldSearchOption[];
    }
  | {
      api: ProtectedApi;
      revision: number;
      status: "error";
      message: string;
    };

interface SearchDraft {
  forValue: number | null;
  text: string;
}

function normalize(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("ru-RU");
}

function optionText(option: FieldSearchOption): string {
  return `${option.name} · ${option.code} · ID ${option.id}`;
}

export default function FieldSearch({
  value,
  onChange,
  label = "Поиск",
  placeholder = "Введите название, код или ID поля",
  disabled = false,
}: FieldSearchProps) {
  const api = useApi();

  const generatedId = useId();
  const inputId = `${generatedId}-input`;
  const listId = `${generatedId}-list`;

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<SourceState | null>(null);

  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);

  const [draft, setDraft] = useState<SearchDraft | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getFieldSearchOptions(api, controller.signal)
      .then((options) => {
        if (!controller.signal.aborted) {
          setSource({
            api,
            revision,
            status: "success",
            options,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSource({
            api,
            revision,
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Не удалось загрузить справочник полей.",
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [api, revision]);

  useEffect(() => {
    function handleOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        rootRef.current &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handleOutside);

    return () => {
      document.removeEventListener("pointerdown", handleOutside);
    };
  }, []);

  const currentSource =
    source?.api === api && source.revision === revision ? source : null;

  const loading = currentSource === null;

  const sourceError =
    currentSource?.status === "error" ? currentSource.message : null;

  const options =
    currentSource?.status === "success" ? currentSource.options : [];

  const selected = options.find((option) => option.id === value);

  const selectedText = selected
    ? optionText(selected)
    : value !== null
      ? `ID ${value}`
      : "";

  const text = draft && draft.forValue === value ? draft.text : selectedText;

  const query = value !== null && text === selectedText ? "" : normalize(text);

  const matches = options.filter((option) => {
    const searchable = normalize(`${option.name} ${option.code} ${option.id}`);

    return searchable.includes(query);
  });

  const expanded = open && !disabled;

  const activeIndex =
    cursor >= 0 && matches.length > 0
      ? Math.min(cursor, matches.length - 1)
      : -1;

  const activeOptionId =
    expanded && activeIndex >= 0
      ? `${listId}-option-${matches[activeIndex].id}`
      : undefined;

  useEffect(() => {
    if (activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView({
        block: "nearest",
      });
    }
  }, [activeOptionId]);

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    setDraft({
      forValue: null,
      text: event.target.value,
    });

    setCursor(-1);
    setOpen(true);

    if (value !== null) {
      onChange(null);
    }
  }

  function choose(option: FieldSearchOption) {
    setDraft({
      forValue: option.id,
      text: optionText(option),
    });

    onChange(option.id);

    inputRef.current?.focus();
    setCursor(-1);
    setOpen(false);
  }

  function clear() {
    setDraft({
      forValue: null,
      text: "",
    });

    onChange(null);

    inputRef.current?.focus();
    setCursor(-1);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      setCursor(-1);
      return;
    }

    if (event.key === "Tab") {
      setOpen(false);
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);

      if (matches.length === 0) {
        setCursor(-1);
        return;
      }

      if (event.key === "ArrowDown") {
        setCursor(expanded ? (activeIndex + 1) % matches.length : 0);
      } else {
        setCursor(
          !expanded || activeIndex <= 0 ? matches.length - 1 : activeIndex - 1,
        );
      }

      return;
    }

    if (
      expanded &&
      matches.length > 0 &&
      (event.key === "Home" || event.key === "End")
    ) {
      event.preventDefault();

      setCursor(event.key === "Home" ? 0 : matches.length - 1);

      return;
    }

    if (event.key === "Enter" && expanded) {
      event.preventDefault();

      if (activeIndex >= 0) {
        choose(matches[activeIndex]);
      }
    }
  }

  return (
    <div className="field-search" ref={rootRef}>
      <label className="field-search__label" htmlFor={inputId}>
        {label}
      </label>

      <div className="field-search__control">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={text}
          disabled={disabled}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onFocus={() => setOpen(true)}
        />

        {(text !== "" || value !== null) && (
          <button
            className="field-search__clear"
            type="button"
            disabled={disabled}
            onClick={clear}
            aria-label="Очистить поиск и сбросить фильтр по полю"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="field-search__dropdown">
          {loading && (
            <p className="field-search__message" role="status">
              Загружаем поля…
            </p>
          )}

          {sourceError && (
            <div className="field-search__error">
              <p role="alert">{sourceError}</p>

              <button
                type="button"
                onClick={() => {
                  setCursor(-1);
                  setRevision((current) => current + 1);
                }}
              >
                Повторить загрузку
              </button>
            </div>
          )}

          {!loading && !sourceError && matches.length === 0 && (
            <p className="field-search__message" role="status">
              Подходящих полей не найдено
            </p>
          )}

          <ul
            className="field-search__list"
            id={listId}
            role="listbox"
            aria-label="Подходящие поля"
          >
            {!loading &&
              !sourceError &&
              matches.map((option, index) => (
                <li
                  id={`${listId}-option-${option.id}`}
                  key={option.id}
                  role="option"
                  tabIndex={-1}
                  aria-selected={option.id === value}
                  className={
                    index === activeIndex
                      ? "field-search__option field-search__option--active"
                      : "field-search__option"
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setCursor(index)}
                  onClick={() => choose(option)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      choose(option);
                    }
                  }}
                >
                  <span className="field-search__name">{option.name}</span>

                  <span className="field-search__details">
                    {option.code} · ID {option.id}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
