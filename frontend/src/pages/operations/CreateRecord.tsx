import { useEffect, useState } from "react";
import { useApi } from "../../api/useApi";
import EntryForm from "../../components/EntryForm";
import type { InputSpec } from "../../components/EntryForm";
import { allRows } from "../../api/pagination";
import { fieldName } from "../../utils/formatters";
import type { References, Row } from "../../api/types";
import { flightFields } from "../flights/flightConfig";
import { taskFields } from "../tasks/taskConfig";
import { observationFields } from "../observations/observationConfig";
import { inspectionFields } from "../inspections/inspectionConfig";
import FlightStatusSelect from "../flights/FlightStatusSelect";
import ObservationFlightSelect from "../observations/ObservationFlightSelect";
import "./CreateRecord.css";

interface CreateRecordProps {
  kind: "flights" | "tasks" | "observations" | "inspections";
  refs: References;
  initialImage?: number;
  onSaved: (row: Row) => void;
  onCancel: () => void;
}

interface OptionsState {
  sourceKey: string;
  items: Row[];
  error: string;
  loading: boolean;
}

export default function CreateRecord({
  kind,
  refs,
  initialImage,
  onSaved,
  onCancel,
}: CreateRecordProps) {
  const api = useApi();

  const [field, setField] = useState("");
  const [flight, setFlight] = useState("");
  const [flightStatus, setFlightStatus] = useState("completed");

  const [observationFlights, setObservationFlights] = useState<Row[]>([]);

  const [state, setState] = useState<OptionsState>({
    sourceKey: "",
    items: [],
    error: "",
    loading: true,
  });

  const [retry, setRetry] = useState(0);

  const sourceKey = JSON.stringify([
    kind,
    field,
    flight,
    initialImage ?? null,
    retry,
  ]);

  const currentState = state.sourceKey === sourceKey;
  const loading = !currentState || state.loading;
  const error = currentState ? state.error : "";
  const items = currentState ? state.items : [];

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setState({
        sourceKey,
        items: [],
        error: "",
        loading: true,
      });

      try {
        let path: string | null = null;

        if (kind === "tasks" && field) {
          path = `/issues?field_id=${field}&status=open`;
        }

        if (kind === "inspections" && field) {
          path = `/flights?field_id=${field}&status=completed`;
        }

        if (kind === "observations" && !initialImage) {
          path = flight
            ? `/images?flight_id=${flight}`
            : "/flights?status=completed";
        }

        const loadedItems = path
          ? await allRows(api, path, controller.signal)
          : [];

        if (controller.signal.aborted) {
          return;
        }

        if (kind === "observations" && !initialImage && !flight) {
          setObservationFlights(loadedItems);
        }

        setState({
          sourceKey,
          items: loadedItems,
          error: "",
          loading: false,
        });
      } catch (e: unknown) {
        if (!controller.signal.aborted) {
          setState({
            sourceKey,
            items: [],
            error: e instanceof Error ? e.message : "Ошибка загрузки",
            loading: false,
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [api, kind, field, flight, initialImage, sourceKey]);

  const fieldInput: InputSpec = {
    name: "field_id",
    label: "Поле",
    type: "select",
    numeric: true,
    required: true,
    options: refs.fields.map((row) => ({
      value: String(row.id),
      label: fieldName(refs, row.id),
    })),
  };

  const titles = {
    flights: "Создать рейс",
    tasks: "Создать поручение",
    observations: "Создать наблюдение",
    inspections: "Создать обход",
  };

  let fields: InputSpec[] = [];

  if (kind === "flights") {
    fields = flightFields(fieldInput, refs, flightStatus);
  }

  if (kind === "tasks") {
    fields = taskFields(items, refs);
  }

  if (kind === "observations") {
    fields = observationFields(
      initialImage,
      flight && !loading && !error ? items : [],
      refs,
    );
  }

  if (kind === "inspections") {
    fields = inspectionFields(items, refs);
  }

  const ready =
    !loading &&
    !error &&
    (kind === "flights" ||
      (kind === "tasks" && Boolean(field) && items.length > 0) ||
      (kind === "inspections" && Boolean(field)) ||
      (kind === "observations" &&
        Boolean(initialImage || (flight && items.length > 0))));

  function transform(values: Record<string, unknown>) {
    return {
      ...values,
      ...(kind === "flights"
        ? {
            status: flightStatus,
            ...(flightStatus === "cancelled" ? { ended_at: null } : {}),
          }
        : {}),
      ...(kind === "tasks" || kind === "inspections"
        ? { field_id: Number(field) }
        : {}),
      ...(kind === "observations" && initialImage
        ? { image_id: initialImage }
        : {}),
    };
  }

  const loadingState = (
    <>
      {loading && <p role="status">Загрузка вариантов…</p>}

      {error && (
        <div role="alert">
          <p>{error}</p>

          <button
            type="button"
            onClick={() => setRetry((current) => current + 1)}
          >
            Повторить
          </button>
        </div>
      )}
    </>
  );

  if (kind === "flights" || kind === "observations") {
    return (
      <EntryForm
        key={`${kind}-${initialImage ?? "new"}`}
        className={`create-record create-record--${kind}`}
        title={titles[kind]}
        path={`/${kind}`}
        fields={kind === "observations" || ready ? fields : []}
        submitLabel="Сохранить"
        cancelLabel="Назад"
        submitDisabled={!ready}
        beforeFields={
          kind === "observations" || loading || Boolean(error) ? (
            <>
              {kind === "observations" && (
                <ObservationFlightSelect
                  initialImage={initialImage}
                  flight={flight}
                  loading={loading && !flight}
                  items={observationFlights}
                  refs={refs}
                  onChange={setFlight}
                />
              )}

              {loadingState}

              {kind === "observations" &&
                flight &&
                !loading &&
                !error &&
                items.length === 0 && (
                  <p>У рейса нет снимков. Добавьте снимок в карточке рейса.</p>
                )}
            </>
          ) : undefined
        }
        beforeField={
          kind === "flights"
            ? {
                name: "started_at",
                content: (
                  <FlightStatusSelect
                    value={flightStatus}
                    onChange={setFlightStatus}
                  />
                ),
              }
            : undefined
        }
        transform={transform}
        onSaved={onSaved}
        onCancel={onCancel}
      />
    );
  }

  return (
    <section className="ops-panel" aria-label="Новая запись">
      <label>
        Поле для новой записи
        <select
          aria-label="Поле для новой записи"
          value={field}
          onChange={(event) => setField(event.target.value)}
        >
          <option value="">Выберите поле…</option>

          {refs.fields.map((row) => (
            <option key={row.id} value={row.id}>
              {fieldName(refs, row.id)}
            </option>
          ))}
        </select>
      </label>

      {loadingState}

      {kind === "tasks" &&
        field &&
        !loading &&
        !error &&
        items.length === 0 && (
          <p>
            У поля нет открытых проблем. Создайте наблюдение с проблемой или
            выберите другое поле.
          </p>
        )}

      {ready && (
        <EntryForm
          key={`${kind}-${field}-${flight}-${initialImage}`}
          title={titles[kind]}
          path={`/${kind}`}
          fields={fields}
          transform={transform}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      )}

      <button type="button" onClick={onCancel}>
        Вернуться без сохранения
      </button>
    </section>
  );
}
