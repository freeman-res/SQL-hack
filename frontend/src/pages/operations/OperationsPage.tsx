import { useState } from "react";
import { useApi } from "../../api/useApi";
import type { Section } from "../../sections";
import FlightDetail from "../flights/FlightDetail";
import TaskDetail from "../tasks/TaskDetail";
import ObservationDetail from "../observations/ObservationDetail";
import CreateRecord from "./CreateRecord";
import { display } from "../../utils/formatters";
import type { References, Row } from "../../api/types";
import type { RecordListState } from "../../components/RecordList";
import { useResource } from "../../api/useResource";
import RisksPage from "../overview/RisksPage";
import "../../components/Operations.css";
import FlightsPage from "../flights/FlightsPage";
import TaskListPage from "../tasks/TaskListPage";
import ObservationsPage from "../observations/ObservationsPage";
import InspectionsPage from "../inspections/InspectionsPage";
import DronesPage from "../drones/DronesPage";
import ComparisonPage from "../analytics/ComparisonPage";
import ProblemsPage from "../observations/ProblemsPage";

type Kind = "tasks" | "flights" | "observations" | "inspections";

type FlightSubsection = "Журнал" | "Детали рейса" | "Снимки";

interface OperationsPageProps {
  section: Section;
  subsection: string;

  selectedFlightId: number | null;
  onSelectedFlightChange: (id: number) => void;

  flightListState: RecordListState;
  onFlightListStateChange: (state: RecordListState) => void;

  onFlightSubsectionChange?: (subsection: FlightSubsection) => void;
}

export default function OperationsPage({
  section,
  subsection,
  selectedFlightId,
  onSelectedFlightChange,
  flightListState,
  onFlightListStateChange,
  onFlightSubsectionChange,
}: OperationsPageProps) {
  const api = useApi();

  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);

  const references = useResource<References>("/reference-data", retry);

  const [selected, setSelected] = useState<{
    kind: "tasks" | "flights" | "observations";
    id: number;
  } | null>(null);

  const [create, setCreate] = useState<{
    kind: Kind;
    image?: number;
  } | null>(null);

  const [notice, setNotice] = useState("");
  const [asOf, setAsOf] = useState("2026-08-31");

  const canWrite = (role: string) =>
    Boolean(
      api.write &&
      api.roles?.some((value) => value === role || value === "admin"),
    );

  const changed = () => setRevision((current) => current + 1);

  function select(kind: "tasks" | "flights" | "observations", row: Row) {
    setCreate(null);
    setSelected({ kind, id: row.id });
    setNotice("");
  }

  function navigateFlight(nextSubsection: FlightSubsection) {
    setCreate(null);
    setSelected(null);
    onFlightSubsectionChange?.(nextSubsection);
  }

  function selectFlight(row: Row) {
    onSelectedFlightChange(row.id);
    setNotice("");
    navigateFlight("Детали рейса");
  }

  function createObservation(imageId: number) {
    setSelected(null);
    setNotice("");
    setCreate({
      kind: "observations",
      image: imageId,
    });
  }

  function saved(row: Row) {
    const kind = create?.kind;

    setCreate(null);
    changed();

    setNotice(`Запись сохранена: ${display(row.code ?? row.id)}`);

    if (section === "Полёты") {
      if (kind === "flights") {
        onSelectedFlightChange(row.id);
        setSelected(null);
        onFlightSubsectionChange?.("Детали рейса");
        return;
      }

      if (kind === "observations") {
        setSelected(null);
        onFlightSubsectionChange?.("Снимки");
        return;
      }
    }

    if (kind && kind !== "inspections") {
      setSelected({ kind, id: row.id });
    }
  }

  if (!api.roles) {
    return (
      <section className="ops-panel">
        <h2>Раздел работает через API</h2>

        <p>
          Для журналов и форм войдите с учётной записью оператора или агронома.
        </p>
      </section>
    );
  }

  if (references.loading) {
    return <p role="status">Загрузка справочников…</p>;
  }

  if (references.error || !references.data) {
    return (
      <div role="alert">
        {references.error ?? "Справочники недоступны"}{" "}
        <button
          type="button"
          onClick={() => setRetry((current) => current + 1)}
        >
          Повторить
        </button>
      </div>
    );
  }

  const refs = references.data;

  if (section === "Полёты") {
    const showJournal = subsection === "Журнал" && create?.kind !== "flights";

    function flightContent() {
      if (subsection === "Журнал") {
        if (create?.kind === "flights") {
          return (
            <CreateRecord
              kind="flights"
              refs={refs}
              onSaved={saved}
              onCancel={() => setCreate(null)}
            />
          );
        }

        return null;
      }

      if (selectedFlightId === null) {
        return (
          <section className="selection-state">
            <h2>Выберите рейс</h2>

            <p>
              Откройте журнал и нажмите на код рейса, чтобы посмотреть его
              детали или снимки.
            </p>

            <button
              className="selection-state__button"
              type="button"
              onClick={() => navigateFlight("Журнал")}
            >
              К журналу рейсов
            </button>
          </section>
        );
      }

      if (subsection === "Детали рейса") {
        return (
          <FlightDetail
            key={`details-${selectedFlightId}`}
            id={selectedFlightId}
            refs={refs}
            revision={revision}
            view="details"
            onChanged={changed}
            onBack={() => navigateFlight("Журнал")}
            onImage={createObservation}
            onOpenImages={() => navigateFlight("Снимки")}
          />
        );
      }

      if (subsection === "Снимки") {
        if (create?.kind === "observations") {
          return (
            <CreateRecord
              kind="observations"
              refs={refs}
              initialImage={create.image}
              onSaved={saved}
              onCancel={() => setCreate(null)}
            />
          );
        }

        return (
          <FlightDetail
            key={`images-${selectedFlightId}`}
            id={selectedFlightId}
            refs={refs}
            revision={revision}
            view="images"
            onChanged={changed}
            onBack={() => navigateFlight("Журнал")}
            onImage={createObservation}
            onOpenDetails={() => navigateFlight("Детали рейса")}
          />
        );
      }

      return null;
    }

    return (
      <div className="ops-page">
        {notice && (
          <p role="status" className="ops-notice">
            {notice}
          </p>
        )}

        <div
          key="flight-journal"
          hidden={!showJournal}
          style={showJournal ? undefined : { display: "none" }}
        >
          <FlightsPage
            refs={refs}
            revision={revision}
            subsection="Журнал"
            canWrite={canWrite("operator")}
            listState={flightListState}
            onListStateChange={onFlightListStateChange}
            onCreate={() => {
              setNotice("");
              setSelected(null);
              setCreate({ kind: "flights" });
            }}
            onSelect={selectFlight}
          />
        </div>

        {flightContent()}
      </div>
    );
  }

  function content() {
    if (create) {
      return (
        <CreateRecord
          kind={create.kind}
          refs={refs}
          initialImage={create.image}
          onSaved={saved}
          onCancel={() => setCreate(null)}
        />
      );
    }

    if (selected?.kind === "flights") {
      return (
        <FlightDetail
          key={`${selected.kind}-${selected.id}`}
          id={selected.id}
          refs={refs}
          revision={revision}
          onChanged={changed}
          onBack={() => setSelected(null)}
          onImage={(id) =>
            setCreate({
              kind: "observations",
              image: id,
            })
          }
        />
      );
    }

    if (selected?.kind === "tasks") {
      return (
        <TaskDetail
          key={`${selected.kind}-${selected.id}`}
          id={selected.id}
          refs={refs}
          revision={revision}
          onChanged={changed}
          onBack={() => setSelected(null)}
          onObservation={(id) =>
            setSelected({
              kind: "observations",
              id,
            })
          }
        />
      );
    }

    if (selected?.kind === "observations") {
      return (
        <ObservationDetail
          key={`${selected.kind}-${selected.id}`}
          id={selected.id}
          refs={refs}
          revision={revision}
          onChanged={changed}
          onBack={() => setSelected(null)}
        />
      );
    }

    if (section === "Аналитика" && subsection === "Риски") {
      return <RisksPage />;
    }

    if (
      (section === "Аналитика" && subsection === "Сопоставление") ||
      (section === "Наземные обходы" && subsection === "Сверка")
    ) {
      return (
        <ComparisonPage
          refs={refs}
          revision={revision}
          asOf={asOf}
          onApply={setAsOf}
        />
      );
    }

    if (section === "Дроны") {
      return <DronesPage refs={refs} revision={revision} />;
    }

    if (section === "Наблюдения" && subsection === "Проблемы") {
      return (
        <ProblemsPage
          refs={refs}
          revision={revision}
          onSelect={(id) =>
            setSelected({
              kind: "observations",
              id,
            })
          }
        />
      );
    }

    if (section === "Мероприятия") {
      return (
        <TaskListPage
          refs={refs}
          revision={revision}
          subsection={subsection}
          canWrite={canWrite("agronomist")}
          onCreate={() => {
            setNotice("");
            setCreate({ kind: "tasks" });
          }}
          onSelect={(row) => select("tasks", row)}
        />
      );
    }

    if (section === "Наблюдения") {
      return (
        <ObservationsPage
          refs={refs}
          revision={revision}
          canWrite={canWrite("operator")}
          onCreate={() => {
            setNotice("");
            setCreate({
              kind: "observations",
            });
          }}
          onSelect={(row) => select("observations", row)}
        />
      );
    }

    return (
      <InspectionsPage
        refs={refs}
        revision={revision}
        canWrite={canWrite("agronomist")}
        onCreate={() => {
          setNotice("");
          setCreate({
            kind: "inspections",
          });
        }}
      />
    );
  }

  return (
    <div className="ops-page">
      {notice && (
        <p role="status" className="ops-notice">
          {notice}
        </p>
      )}

      {content()}
    </div>
  );
}
