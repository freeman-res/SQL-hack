import { useEffect, useState } from "react";
import type { ReactNode } from "react";

interface FieldResourceProps<T> {
  request: (signal: AbortSignal) => Promise<T | null>;
  loadingText: string;
  emptyText: string;
  children: (data: T) => ReactNode;
}

type ResourceState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "success"; data: T };

export default function FieldResource<T>({
  request,
  loadingText,
  emptyText,
  children,
}: FieldResourceProps<T>) {
  const [state, setState] = useState<ResourceState<T>>({
    status: "loading",
  });

  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setState({ status: "loading" });

      try {
        const data = await request(controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        if (data == null || (Array.isArray(data) && data.length === 0)) {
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
              : "Не удалось загрузить данные.",
        });
      }
    }

    void load();

    return () => {
      controller.abort();
    };
  }, [request, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  if (state.status === "loading") {
    return (
      <section className="fields-state" aria-busy="true">
        <p role="status">{loadingText}</p>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="fields-state">
        <div role="alert">
          <h2>Не удалось загрузить данные</h2>
          <p>{state.message}</p>
        </div>

        <button className="fields-button" type="button" onClick={handleRetry}>
          Повторить попытку
        </button>
      </section>
    );
  }

  if (state.status === "empty") {
    return (
      <section className="fields-state">
        <h2>Нет данных для отображения</h2>
        <p>{emptyText}</p>

        <button className="fields-button" type="button" onClick={handleRetry}>
          Загрузить повторно
        </button>
      </section>
    );
  }

  return <>{children(state.data)}</>;
}
