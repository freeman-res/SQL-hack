import { useEffect, useState } from "react";
import { getTasks } from "../../api/tasks";
import { useApi } from "../../api/useApi";
import type { PaginatedResponse, Task } from "../../api/types";
import "./TasksPage.css";

type TasksState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | {
      status: "success";
      data: PaginatedResponse<Task>;
    };

const PAGE_SIZE = 20;

function formatDate(value: string | null): string {
  if (value === null) {
    return "Не указан";
  }

  const date = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) {
    return "Некорректная дата";
  }

  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function getStatusLabel(status: string): string {
  switch (status) {
    case "assigned":
      return "Назначено";
    case "in_progress":
      return "В работе";
    case "closed":
      return "Закрыто";
    case "cancelled":
      return "Отменено";
    default:
      return status;
  }
}

function getPriorityLabel(priority: string): string {
  switch (priority) {
    case "high":
      return "Высокий";
    case "normal":
      return "Обычный";
    case "low":
      return "Низкий";
    default:
      return priority;
  }
}

export default function TasksPage() {
  const api = useApi();

  const [offset, setOffset] = useState(0);
  const [requestNumber, setRequestNumber] = useState(0);

  const [state, setState] = useState<TasksState>({
    status: "loading",
  });

  useEffect(() => {
    const controller = new AbortController();

    async function loadTasks() {
      setState({ status: "loading" });

      try {
        const data = await getTasks(
          api,
          {
            limit: PAGE_SIZE,
            offset,
          },
          controller.signal,
        );

        if (controller.signal.aborted) {
          return;
        }

        if (data == null) {
          setState({ status: "empty" });
          return;
        }

        if (offset > 0 && offset >= data.total) {
          const lastOffset =
            data.total === 0
              ? 0
              : Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE;

          setOffset(lastOffset);
          return;
        }

        if (data.items.length === 0) {
          setState({ status: "empty" });
          return;
        }

        setState({ status: "success", data });
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Не удалось загрузить поручения.",
        });
      }
    }

    void loadTasks();

    return () => {
      controller.abort();
    };
  }, [api, offset, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function changePage(nextOffset: number) {
    setState({ status: "loading" });
    setOffset(nextOffset);
  }

  if (state.status === "loading") {
    return (
      <section className="tasks-state" aria-busy="true">
        <p role="status">Загружаем поручения…</p>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="tasks-state">
        <div role="alert">
          <h2>Не удалось загрузить поручения</h2>
          <p>{state.message}</p>
        </div>

        <button className="tasks-button" type="button" onClick={handleRetry}>
          Повторить попытку
        </button>
      </section>
    );
  }

  if (state.status === "empty") {
    return (
      <section className="tasks-state">
        <h2>Поручений для отображения нет</h2>
        <p>Источник не вернул записи.</p>

        <button className="tasks-button" type="button" onClick={handleRetry}>
          Загрузить повторно
        </button>
      </section>
    );
  }

  const { data } = state;

  const canGoBack = data.offset > 0;
  const canGoForward = data.offset + data.items.length < data.total;

  return (
    <div className="tasks-page">
      <div className="tasks-page__toolbar">
        <p className="tasks-page__count">
          Всего поручений: <strong>{data.total.toLocaleString("ru-RU")}</strong>
        </p>

        <button
          className="tasks-button tasks-button--secondary"
          type="button"
          onClick={handleRetry}
        >
          Обновить
        </button>
      </div>

      <div className="tasks-table-wrapper">
        <table className="tasks-table">
          <caption className="tasks-table__caption">Поручения по полям</caption>

          <thead>
            <tr>
              <th scope="col">Поручение</th>
              <th scope="col">Поле</th>
              <th scope="col">Статус</th>
              <th scope="col">Приоритет</th>
              <th scope="col">Срок выполнения</th>
            </tr>
          </thead>

          <tbody>
            {data.items.map((task) => (
              <tr key={task.id}>
                <td>
                  <span className="tasks-table__code">{task.code}</span>

                  <span className="tasks-table__action">{task.action}</span>
                </td>

                <td className="tasks-table__nowrap">ID {task.field_id}</td>

                <td>
                  <span className="tasks-status" data-status={task.status}>
                    {getStatusLabel(task.status)}
                  </span>
                </td>

                <td>
                  <span
                    className="tasks-priority"
                    data-priority={task.priority}
                  >
                    {getPriorityLabel(task.priority)}
                  </span>
                </td>

                <td className="tasks-table__nowrap">
                  {task.due_date === null ? (
                    "Не указан"
                  ) : (
                    <time dateTime={task.due_date}>
                      {formatDate(task.due_date)}
                    </time>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav className="tasks-pagination" aria-label="Страницы списка поручений">
        <button
          className="tasks-button tasks-button--secondary"
          type="button"
          disabled={!canGoBack}
          onClick={() => changePage(Math.max(0, data.offset - PAGE_SIZE))}
        >
          Назад
        </button>

        <span className="tasks-pagination__range">
          {data.offset + 1}–{data.offset + data.items.length} из {data.total}
        </span>

        <button
          className="tasks-button tasks-button--secondary"
          type="button"
          disabled={!canGoForward}
          onClick={() => changePage(data.offset + data.limit)}
        >
          Далее
        </button>
      </nav>
    </div>
  );
}
