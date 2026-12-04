import { useState } from "react";
import { useApi } from "../../api/useApi";
import { useResource } from "../../api/useResource";
import type { References, Row } from "../../api/types";
import type { RecordListState } from "../../components/RecordList";
import { display } from "../../utils/formatters";
import CreateRecord from "../operations/CreateRecord";
import ObservationsPage from "./ObservationsPage";
import ProblemsPage from "./ProblemsPage";
import ObservationDetail from "./ObservationDetail";
import "../../components/Operations.css";
import "../fields/FieldsPage.css";

type ObservationList = "Фрагменты" | "Проблемы";

export interface ObservationWorkspaceState {
  selectedId: number | null;
  source: ObservationList;
  fragments: RecordListState;
  problems: RecordListState;
}

interface ObservationsWorkspaceProps {
  subsection: string;
  state: ObservationWorkspaceState;
  onStateChange: (state: ObservationWorkspaceState) => void;
  onSubsectionChange: (
    subsection: "Фрагменты" | "Проблемы" | "Карточка",
  ) => void;
}

export default function ObservationsWorkspace({
  subsection,
  state,
  onStateChange,
  onSubsectionChange,
}: ObservationsWorkspaceProps) {
  const api = useApi();

  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");

  const references = useResource<References>("/reference-data", retry);

  const canWrite = Boolean(
    api.write &&
    api.roles?.some((role) => ["operator", "admin"].includes(role)),
  );

  function changed() {
    setRevision((current) => current + 1);
  }

  function openCard(id: number, source: ObservationList) {
    onStateChange({
      ...state,
      selectedId: id,
      source,
    });

    setCreating(false);
    setNotice("");
    onSubsectionChange("Карточка");
  }

  function backToList() {
    setCreating(false);
    onSubsectionChange(state.source);
  }

  function saved(row: Row) {
    onStateChange({
      ...state,
      selectedId: row.id,
      source: "Фрагменты",
    });

    setCreating(false);
    setNotice(`Запись сохранена: ${display(row.code ?? row.id)}`);
    changed();
    onSubsectionChange("Карточка");
  }

  if (references.loading) {
    return <p role="status">Загрузка справочников…</p>;
  }

  if (references.error || !references.data) {
    return (
      <section className="ops-panel">
        <p role="alert">{references.error ?? "Справочники недоступны."}</p>

        <button
          type="button"
          onClick={() => setRetry((current) => current + 1)}
        >
          Повторить
        </button>
      </section>
    );
  }

  const refs = references.data;

  function content() {
    if (subsection === "Карточка") {
      if (state.selectedId === null) {
        return (
          <section className="selection-state">
            <h2>Выберите наблюдение</h2>

            <p>
              Откройте список фрагментов или проблем и нажмите на номер нужной
              записи.
            </p>

            <button
              className="selection-state__button"
              type="button"
              onClick={backToList}
            >
              {state.source === "Проблемы"
                ? "К списку проблем"
                : "К списку фрагментов"}
            </button>
          </section>
        );
      }

      return (
        <div className="fields-page">
          <div className="field-selection">
            <span>Выбранное наблюдение · ID {state.selectedId}</span>

            <button
              className="fields-button fields-button--secondary"
              type="button"
              onClick={backToList}
            >
              Выбрать другое наблюдение
            </button>
          </div>

          <ObservationDetail
            key={state.selectedId}
            id={state.selectedId}
            refs={refs}
            revision={revision}
            onChanged={changed}
            onBack={backToList}
          />
        </div>
      );
    }

    if (subsection === "Проблемы") {
      return (
        <ProblemsPage
          refs={refs}
          revision={revision}
          listState={state.problems}
          onListStateChange={(problems) =>
            onStateChange({ ...state, problems })
          }
          onSelect={(id) => openCard(id, "Проблемы")}
        />
      );
    }

    if (creating) {
      return (
        <CreateRecord
          kind="observations"
          refs={refs}
          onSaved={saved}
          onCancel={() => setCreating(false)}
        />
      );
    }

    return (
      <ObservationsPage
        refs={refs}
        revision={revision}
        canWrite={canWrite}
        listState={state.fragments}
        onListStateChange={(fragments) =>
          onStateChange({ ...state, fragments })
        }
        onCreate={() => {
          setNotice("");
          setCreating(true);
        }}
        onSelect={(row) => openCard(row.id, "Фрагменты")}
      />
    );
  }

  return (
    <div className="ops-page">
      {notice && (
        <p className="ops-notice" role="status">
          {notice}
        </p>
      )}

      {content()}
    </div>
  );
}
