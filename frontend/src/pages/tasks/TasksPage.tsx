import { useState } from "react";
import { useApi } from "../../api/useApi";
import { useResource } from "../../api/useResource";
import type { References, Row } from "../../api/types";
import type { RecordListState } from "../../components/RecordList";
import { display } from "../../utils/formatters";
import CreateRecord from "../operations/CreateRecord";
import TaskListPage from "./TaskListPage";
import TaskDetail from "./TaskDetail";
import "../../components/Operations.css";

interface TasksPageProps {
  subsection: string;
  selectedTaskId: number | null;
  onSelectedTaskChange: (id: number) => void;
  listState: RecordListState;
  onListStateChange: (state: RecordListState) => void;
  onSubsectionChange: (subsection: "Поручения" | "История") => void;
}

export default function TasksPage({
  subsection,
  selectedTaskId,
  onSelectedTaskChange,
  listState,
  onListStateChange,
  onSubsectionChange,
}: TasksPageProps) {
  const api = useApi();

  const [revision, setRevision] = useState(0);
  const [retry, setRetry] = useState(0);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");

  const references = useResource<References>("/reference-data", retry);

  const canWrite = Boolean(
    api.write &&
    api.roles?.some((role) => ["admin", "agronomist"].includes(role)),
  );

  function changed() {
    setRevision((current) => current + 1);
  }

  function openList() {
    setCreating(false);
    onSubsectionChange("Поручения");
  }

  function selectTask(row: Row) {
    onSelectedTaskChange(row.id);
    setCreating(false);
    setNotice("");
    onSubsectionChange("История");
  }

  function saved(row: Row) {
    onSelectedTaskChange(row.id);
    setCreating(false);
    setNotice(`Запись сохранена: ${display(row.code ?? row.id)}`);
    changed();
    onSubsectionChange("История");
  }

  if (!api.roles) {
    return (
      <section className="ops-panel">
        <h2>Раздел работает через API</h2>

        <p>Для работы с поручениями войдите с учётной записью пользователя.</p>
      </section>
    );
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
    if (subsection === "История") {
      if (selectedTaskId === null) {
        return (
          <section className="selection-state">
            <h2>Выберите поручение</h2>

            <p>
              Откройте список поручений и нажмите на код нужной записи, чтобы
              посмотреть карточку и историю изменений.
            </p>

            <button
              className="selection-state__button"
              type="button"
              onClick={openList}
            >
              К списку поручений
            </button>
          </section>
        );
      }

      return (
        <TaskDetail
          key={selectedTaskId}
          id={selectedTaskId}
          refs={refs}
          revision={revision}
          onChanged={changed}
          onBack={openList}
        />
      );
    }

    if (creating) {
      return (
        <CreateRecord
          kind="tasks"
          refs={refs}
          onSaved={saved}
          onCancel={() => setCreating(false)}
        />
      );
    }

    return (
      <TaskListPage
        refs={refs}
        revision={revision}
        subsection="Поручения"
        canWrite={canWrite}
        listState={listState}
        onListStateChange={onListStateChange}
        onCreate={() => {
          setNotice("");
          setCreating(true);
        }}
        onSelect={selectTask}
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
