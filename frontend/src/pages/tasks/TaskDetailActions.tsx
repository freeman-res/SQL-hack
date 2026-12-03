import EntryForm from "../../components/EntryForm";
import type { Row } from "../../api/types";
import { display } from "../../utils/formatters";

interface TaskDetailActionsProps {
  data: Row;
  id: number;
  canAgronomist: boolean;
  nextStatus: string;
  setNextStatus: (value: string) => void;
  onChanged: () => void;
}

export default function TaskDetailActions({
  data,
  id,
  canAgronomist,
  nextStatus,
  setNextStatus,
  onChanged,
}: TaskDetailActionsProps) {
  const status = String(data.status);

  const canChangeStatus =
    canAgronomist && ["assigned", "in_progress"].includes(status);

  const canConfirmTransition =
    canAgronomist &&
    ((status === "assigned" &&
      ["in_progress", "cancelled"].includes(nextStatus)) ||
      (status === "in_progress" &&
        ["closed", "cancelled"].includes(nextStatus)));

  return (
    <>
      <h3>Изменение статуса</h3>

      <p>
        Закрытие поручения не означает устранение проблемы. Устранение
        подтверждается отдельно.
      </p>

      {canChangeStatus ? (
        <div className="ops-toolbar">
          {status === "assigned" && (
            <button type="button" onClick={() => setNextStatus("in_progress")}>
              В работу
            </button>
          )}

          {status === "in_progress" && (
            <button type="button" onClick={() => setNextStatus("closed")}>
              Закрыть поручение
            </button>
          )}

          <button type="button" onClick={() => setNextStatus("cancelled")}>
            Отменить поручение
          </button>
        </div>
      ) : (
        <p>
          {canAgronomist
            ? "Поручение завершено; дальнейшие переходы недоступны."
            : "Изменять статус может агроном."}
        </p>
      )}

      {nextStatus && canConfirmTransition && (
        <EntryForm
          key={nextStatus}
          title={`Подтвердить статус: ${display(nextStatus)}`}
          path={`/tasks/${id}/status`}
          method="PATCH"
          fields={[
            {
              name: "result",
              label: "Результат выполнения",
              type: "textarea",
              required: nextStatus === "closed",
            },
            {
              name: "reason",
              label: "Комментарий к переходу",
              type: "textarea",
            },
          ]}
          transform={(values) => ({
            ...values,
            status: nextStatus,
          })}
          onCancel={() => setNextStatus("")}
          onSaved={() => {
            setNextStatus("");
            onChanged();
          }}
        />
      )}
    </>
  );
}
