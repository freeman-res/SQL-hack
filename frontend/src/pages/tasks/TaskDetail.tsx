import { useState } from "react";
import RecordDetail from "../../components/RecordDetail";
import { useApi } from "../../api/useApi";
import type { References } from "../../api/types";
import TaskDetailActions from "./TaskDetailActions";
import TaskHistory from "./TaskHistory";

interface TaskDetailProps {
  id: number;
  refs: References;
  revision: number;
  onChanged: () => void;
  onBack: () => void;

  // Совместимость с существующим вызовом в OperationsPage.
  onObservation?: (id: number) => void;
}

export default function TaskDetail({
  id,
  refs,
  revision,
  onChanged,
  onBack,
}: TaskDetailProps) {
  const api = useApi();
  const [nextStatus, setNextStatus] = useState("");

  const canAgronomist = Boolean(
    api.write &&
    api.roles?.some((role) => ["admin", "agronomist"].includes(role)),
  );

  return (
    <RecordDetail
      kind="tasks"
      id={id}
      refs={refs}
      revision={revision}
      onChanged={onChanged}
      onBack={onBack}
      title="Карточка"
      backLabel="К списку поручений"
      refreshLabel="Обновить карточку"
    >
      {(data) => (
        <>
          <TaskDetailActions
            data={data}
            id={id}
            canAgronomist={canAgronomist}
            nextStatus={nextStatus}
            setNextStatus={setNextStatus}
            onChanged={onChanged}
          />

          <TaskHistory id={id} revision={revision} />
        </>
      )}
    </RecordDetail>
  );
}
