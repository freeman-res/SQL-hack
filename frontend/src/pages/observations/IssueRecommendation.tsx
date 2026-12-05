import { useCallback, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../../api/useApi";
import type { Row } from "../../api/types";
import type { DemoIssue } from "../../api/featureTypes";
import { canEditFeature, getTaskVerificationApi } from "../../api/features";
import { FEATURES_MOCK_MODE } from "../../api/imageAnalysis";
import { ServerIssueRecommendation } from "../ServerFeatures";
import { useFeatureAction, useFeatureData } from "../../api/useFeatureData";
import { useFeatureNavigation } from "../../api/featureNavigation";
import {
  FeatureError,
  FeatureLinks,
  FeatureNotice,
  FeatureUnavailable,
} from "../../components/FeatureControls";
import {
  featureDate,
  featureToday,
  parseFeatureDate,
} from "../../utils/featureHelpers";
import "../../components/Features.css";

function DemoRecommendation({ id }: { id: string }) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);
  const navigation = useFeatureNavigation();
  const canWrite = canEditFeature(api, ["agronomist"]);

  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [due, setDue] = useState(featureDate(featureToday()));
  const [assignee, setAssignee] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [fail, setFail] = useState(false);
  const [validation, setValidation] = useState("");
  const action = useFeatureAction();

  const load = useCallback(
    (signal: AbortSignal) => {
      void revision;
      return service.getRecommendation(id, signal);
    },
    [service, id, revision],
  );

  const resource = useFeatureData(load);
  const data = resource.data;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const date = parseFeatureDate(due);

    if (!date) {
      setValidation("Укажите существующую дату в формате ДД.ММ.ГГГГ.");
      return;
    }

    setValidation("");

    void action.run(
      (signal) =>
        service.createTask(
          {
            issueId: id,
            action: text,
            priority,
            dueOn: date,
            assigneeId: assignee,
            confirmed,
            demoFail: fail,
          },
          signal,
        ),
      (task) => {
        setCreating(false);
        setRevision((value) => value + 1);
        navigation.open({ kind: "task", id: task.id });
      },
    );
  }

  return (
    <section className="features">
      <h3>Рекомендация системы</h3>
      <FeatureNotice />

      {resource.loading && <p role="status">Загружаем предложение…</p>}

      <FeatureError
        text={resource.error}
        retry={() => setRevision((value) => value + 1)}
      />

      <FeatureError text={validation || action.error} />

      {data && (
        <>
          <p>
            Проблема: {data.issue.id} ·{" "}
            {data.issue.status === "resolved" ? "Устранена" : "Открыта"}
          </p>

          <dl className="features-details">
            <div>
              <dt>Предложенное действие</dt>
              <dd>{data.action}</dd>
            </div>
            <div>
              <dt>Причина</dt>
              <dd>{data.reason}</dd>
            </div>
            <div>
              <dt>Приоритет</dt>
              <dd>{data.priority === "high" ? "Высокий" : "Обычный"}</dd>
            </div>
            <div>
              <dt>Доказательства</dt>
              <dd>{data.evidence.join(", ")}</dd>
            </div>
          </dl>

          <FeatureLinks
            links={[
              { kind: "image", id: data.issue.imageId },
              { kind: "observation", id: data.issue.observationId },
              { kind: "field", id: data.issue.fieldId },
            ]}
          />

          {data.activeTask ? (
            <div className="features-notice">
              <p>
                По проблеме уже есть активное поручение: {data.activeTask.code}{" "}
                · Назначено.
              </p>
              <FeatureLinks
                links={[{ kind: "task", id: data.activeTask.id }]}
              />
            </div>
          ) : (
            data.issue.status === "open" &&
            canWrite &&
            !creating && (
              <button
                className="features-button"
                type="button"
                onClick={() => {
                  setCreating(true);
                  setText(data.action);
                  setPriority(data.priority);
                  setAssignee(data.assignees[0]?.id ?? "");
                  setConfirmed(false);
                  setValidation("");
                }}
              >
                Создать поручение
              </button>
            )
          )}

          {creating && canWrite && !data.activeTask && (
            <form className="features-form" onSubmit={submit}>
              <h4>Тестовое поручение из предложения</h4>
              <p>
                Поле: {data.issue.fieldId} · Проблема: {data.issue.id}
              </p>

              <fieldset disabled={action.busy}>
                <label>
                  Текст поручения
                  <textarea
                    required
                    maxLength={2000}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                </label>

                <label>
                  Приоритет
                  <select
                    value={priority}
                    onChange={(event) =>
                      setPriority(event.target.value as "normal" | "high")
                    }
                  >
                    <option value="normal">Обычный</option>
                    <option value="high">Высокий</option>
                  </select>
                </label>

                <label>
                  Срок выполнения
                  <input
                    required
                    placeholder="ДД.ММ.ГГГГ"
                    maxLength={10}
                    value={due}
                    onChange={(event) => setDue(event.target.value)}
                  />
                </label>

                <label>
                  Исполнитель
                  <select
                    required
                    value={assignee}
                    onChange={(event) => setAssignee(event.target.value)}
                  >
                    <option value="">Выберите…</option>
                    {data.assignees.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>

              <label className="features-check">
                <input
                  type="checkbox"
                  checked={fail}
                  disabled={action.busy}
                  onChange={(event) => setFail(event.target.checked)}
                />
                Имитировать ошибку сохранения
              </label>

              <label className="features-check">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  disabled={action.busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                Подтверждаю создание только демонстрационного поручения
              </label>

              <div className="features-actions">
                <button
                  className="features-button"
                  type="submit"
                  disabled={action.busy}
                >
                  {action.busy ? "Сохраняем…" : "Подтвердить создание"}
                </button>
                <button
                  className="features-button"
                  type="button"
                  disabled={action.busy}
                  onClick={() => setCreating(false)}
                >
                  Отмена
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function DemoIssueRecommendation({
  issue,
}: {
  issue: Row | Pick<DemoIssue, "id">;
}) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);
  const navigation = useFeatureNavigation();

  if (!service.available) {
    return (
      <section className="features-panel">
        <h3>Рекомендация системы</h3>
        <FeatureUnavailable />
      </section>
    );
  }

  if (typeof issue.id === "number") {
    return (
      <section className="features-panel">
        <h3>Рекомендация системы</h3>
        <p>
          Серверное предложение для настоящей проблемы ещё не подключено.
          Наличие активного поручения не определялось.
        </p>
        <button
          className="features-button"
          type="button"
          onClick={() =>
            navigation.open({ kind: "issue", id: "demo:problem:free" })
          }
        >
          Открыть отдельный тестовый пример
        </button>
      </section>
    );
  }

  return <DemoRecommendation key={issue.id} id={issue.id} />;
}

export default function IssueRecommendation({ issue }: { issue: Row | Pick<DemoIssue, "id"> }) {
  if (!FEATURES_MOCK_MODE && typeof issue.id === "number") {
    return <ServerIssueRecommendation issueId={issue.id} />;
  }
  return <DemoIssueRecommendation issue={issue} />;
}
