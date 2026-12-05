import { useEffect, useRef, useState } from "react";
import { featureMessage } from "../utils/featureHelpers";

export function useFeatureData<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{
    load: typeof load;
    data?: T;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ load, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ load, error: featureMessage(error) });
        }
      });

    return () => controller.abort();
  }, [load]);

  const current = state?.load === load ? state : null;

  return {
    data: current?.data,
    error: current?.error,
    loading: current === null,
  };
}

export function useFeatureAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function run<T>(
    action: (signal: AbortSignal) => Promise<T>,
    done?: (data: T) => void,
  ) {
    if (request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");

    try {
      const data = await action(controller.signal);

      if (!controller.signal.aborted) done?.(data);
    } catch (error: unknown) {
      if (!controller.signal.aborted) setError(featureMessage(error));
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return { busy, error, run };
}

// Общий механизм опроса для NDVI и пиксельного сравнения.
export function pollFeatureJob<J extends { status: string }, R>(options: {
  getStatus: (signal: AbortSignal) => Promise<J>;
  getResult: (signal: AbortSignal) => Promise<R>;
  onUpdate: (job: J, result: R | null) => void;
  onError: (error: unknown) => void;
}) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function poll() {
    try {
      const job = await options.getStatus(controller.signal);
      const result =
        job.status === "completed"
          ? await options.getResult(controller.signal)
          : null;

      if (controller.signal.aborted) return;

      options.onUpdate(job, result);

      if (job.status === "queued" || job.status === "processing") {
        timer = setTimeout(poll, 600);
      }
    } catch (error: unknown) {
      if (!controller.signal.aborted) options.onError(error);
    }
  }

  timer = setTimeout(poll, 600);

  return () => {
    controller.abort();
    if (timer !== undefined) clearTimeout(timer);
  };
}
