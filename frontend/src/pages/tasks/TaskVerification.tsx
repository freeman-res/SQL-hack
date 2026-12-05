import { useCallback, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useApi } from "../../api/useApi";
import type { Row } from "../../api/types";
import type { Assessment, DemoTask } from "../../api/featureTypes";
import { canEditFeature, getTaskVerificationApi } from "../../api/features";
import { FEATURES_MOCK_MODE } from "../../api/imageAnalysis";
import { ServerTaskVerification } from "../ServerFeatures";
import { useFeatureAction, useFeatureData } from "../../api/useFeatureData";
import { useFeatureNavigation } from "../../api/featureNavigation";
import {
  FeatureError,
  FeatureLinks,
  FeatureNotice,
  FeatureReset,
  FeatureUnavailable,
} from "../../components/FeatureControls";
import {
  featureDate,
  featureToday,
  parseFeatureDate,
} from "../../utils/featureHelpers";
import {
  formatAnalyticsNumber,
  formatAnalyticsShare,
  formatNdviDifference,
} from "../../utils/analytics";
import "../../components/Features.css";

const assessments: { value: Assessment; label: string }[] = [
  { value: "improved", label: "Улучшение" },
  { value: "unchanged", label: "Без изменений" },
  { value: "worsened", label: "Ухудшение" },
  { value: "insufficient", label: "Данных недостаточно" },
];

function DemoVerification({ id }: { id: string }) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);
  const canWrite = canEditFeature(api, ["agronomist"]);

  const [revision, setRevision] = useState(0);
  const [closing, setClosing] = useState(false);
  const [closeDate, setCloseDate] = useState(featureDate(featureToday()));
  const [closeConfirmed, setCloseConfirmed] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [assessment, setAssessment] = useState<Assessment | "">("");
  const [comment, setComment] = useState("");
  const [comparisonId, setComparisonId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [resolveConfirmed, setResolveConfirmed] = useState(false);
  const [fail, setFail] = useState(false);
  const [validation, setValidation] = useState("");

  const action = useFeatureAction();

  const load = useCallback(
    (signal: AbortSignal) => {
      void revision;
      return service.getTask(id, signal);
    },
    [service, id, revision],
  );

  const resource = useFeatureData(load);
  const data = resource.data;
  const refresh = () => setRevision((value) => value + 1);
  const selectedSource = data?.sources.find((item) => item.id === sourceId);
  const comparisons = data?.comparisons ?? [];

  function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const date = parseFeatureDate(closeDate);

    if (!date) {
      setValidation("Введите существующую дату закрытия в формате ДД.ММ.ГГГГ.");
      return;
    }

    setValidation("");

    void action.run(
      (signal) => service.closeTask(id, date, closeConfirmed, fail, signal),
      () => {
        setClosing(false);
        refresh();
      },
    );
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!assessment || !selectedSource?.eligible || !confirmed) {
      setValidation(
        "Выберите подходящий источник, оценку и подтвердите проверку.",
      );
      return;
    }

    setValidation("");

    void action.run(
      (signal) =>
        service.verify(
          {
            taskId: id,
            sourceId,
            assessment,
            comment,
            comparisonId: comparisonId || null,
            confirmed,
            demoFail: fail,
          },
          signal,
        ),
      () => {
        setConfirmed(false);
        setComment("");
        setResolveConfirmed(false);
        refresh();
      },
    );
  }

  return (
    <section className="features">
      <h3>Демонстрационное поручение</h3>
      <FeatureNotice />

      {resource.loading && <p role="status">Загружаем поручение и проверки…</p>}

      <FeatureError text={resource.error} retry={refresh} />
      <FeatureError text={validation || action.error} />

      <button className="features-button" type="button" onClick={refresh}>
        Обновить данные
      </button>

      {data && (
        <>
          <h3>{data.task.code}</h3>

          <dl className="features-details">
            <div>
              <dt>ID</dt>
              <dd>{data.task.id}</dd>
            </div>
            <div>
              <dt>Действие</dt>
              <dd>{data.task.action}</dd>
            </div>
            <div>
              <dt>Статус</dt>
              <dd>{data.task.status === "closed" ? "Закрыто" : "Назначено"}</dd>
            </div>
            <div>
              <dt>Приоритет</dt>
              <dd>{data.task.priority === "high" ? "Высокий" : "Обычный"}</dd>
            </div>
            <div>
              <dt>Срок</dt>
              <dd>{featureDate(data.task.dueOn)}</dd>
            </div>
            <div>
              <dt>Исполнитель</dt>
              <dd>{data.task.assigneeId}</dd>
            </div>
            <div>
              <dt>Дата закрытия</dt>
              <dd>{featureDate(data.task.closedOn)}</dd>
            </div>
            <div>
              <dt>Статус проблемы</dt>
              <dd>
                {data.issue.status === "resolved" ? "Устранена" : "Открыта"}
              </dd>
            </div>
          </dl>

          <FeatureLinks
            links={[
              { kind: "issue", id: data.issue.id },
              { kind: "field", id: data.task.fieldId },
            ]}
          />

          {canWrite && (
            <label className="features-check">
              <input
                type="checkbox"
                checked={fail}
                disabled={action.busy}
                onChange={(event) => setFail(event.target.checked)}
              />
              Имитировать ошибку следующего изменяющего действия
            </label>
          )}

          {data.task.status !== "closed" ? (
            <>
              <p className="features-notice">
                Проверка результата доступна после отдельного закрытия
                поручения. Закрытие не устраняет проблему автоматически.
              </p>

              {canWrite && !closing && (
                <button
                  className="features-button"
                  type="button"
                  onClick={() => {
                    setClosing(true);
                    setCloseConfirmed(false);
                  }}
                >
                  Закрыть демонстрационное поручение
                </button>
              )}

              {closing && canWrite && (
                <form className="features-form" onSubmit={close}>
                  <label>
                    Дата закрытия
                    <input
                      required
                      maxLength={10}
                      placeholder="ДД.ММ.ГГГГ"
                      value={closeDate}
                      disabled={action.busy}
                      onChange={(event) => setCloseDate(event.target.value)}
                    />
                  </label>

                  <label className="features-check">
                    <input
                      type="checkbox"
                      required
                      checked={closeConfirmed}
                      disabled={action.busy}
                      onChange={(event) =>
                        setCloseConfirmed(event.target.checked)
                      }
                    />
                    Подтверждаю закрытие тестового поручения
                  </label>

                  <div className="features-actions">
                    <button
                      className="features-button"
                      type="submit"
                      disabled={action.busy}
                    >
                      Подтвердить закрытие
                    </button>
                    <button
                      className="features-button"
                      type="button"
                      disabled={action.busy}
                      onClick={() => setClosing(false)}
                    >
                      Отмена
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <section className="features-panel">
              <h3>Проверка результата</h3>

              {data.history.length === 0 && (
                <p className="features-notice">Ожидает повторной проверки</p>
              )}

              <p className="features-muted">
                Источники и их даты тестовые, в том числе будущие относительно
                текущих часов браузера. Пригодность определяется относительно
                даты закрытия поручения.
              </p>

              <FeatureLinks
                links={[{ kind: "comparison", id: `demo:pair:task:${id}` }]}
              />

              {comparisons.length === 0 && (
                <p className="features-notice">
                  Сохранённого сопоставимого пиксельного сравнения нет. Это не
                  блокирует проверку по наблюдению или обходу.
                </p>
              )}

              {comparisons.map((result) => (
                <div className="features-panel" key={result.id}>
                  <h4>Сохранённое пиксельное сравнение</h4>
                  <p>
                    NDVI до: {formatAnalyticsNumber(result.beforeNdvi)}
                    {" · "}после: {formatAnalyticsNumber(result.afterNdvi)}
                    {" · "}разница:{" "}
                    {formatNdviDifference(
                      result.beforeNdvi === null || result.afterNdvi === null
                        ? null
                        : Number(
                            (result.afterNdvi - result.beforeNdvi).toFixed(3),
                          ),
                    )}
                  </p>
                  <p>
                    Пригодное пересечение:{" "}
                    {formatAnalyticsShare(result.validOverlapShare)}
                  </p>
                  <FeatureLinks
                    links={[{ kind: "comparison", id: result.id }]}
                  />
                </div>
              ))}

              {canWrite &&
                (data.sources.some((item) => item.eligible) ? (
                  <form className="features-form" onSubmit={verify}>
                    <fieldset disabled={action.busy}>
                      <label>
                        Источник проверки
                        <select
                          required
                          value={sourceId}
                          onChange={(event) => {
                            setSourceId(event.target.value);
                            setConfirmed(false);
                          }}
                        >
                          <option value="">Выберите источник</option>
                          {data.sources.map((source) => (
                            <option
                              key={source.id}
                              value={source.id}
                              disabled={!source.eligible}
                            >
                              {source.label} · {featureDate(source.date)}
                              {source.reason ? ` · ${source.reason}` : ""}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Оценка результата
                        <select
                          required
                          value={assessment}
                          onChange={(event) => {
                            setAssessment(
                              event.target.value as Assessment | "",
                            );
                            setConfirmed(false);
                          }}
                        >
                          <option value="">Выберите оценку</option>
                          {assessments.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        Комментарий специалиста
                        <textarea
                          maxLength={2000}
                          value={comment}
                          onChange={(event) => setComment(event.target.value)}
                        />
                      </label>

                      <label>
                        Используемое сравнение
                        <select
                          value={comparisonId}
                          onChange={(event) => {
                            setComparisonId(event.target.value);
                            setConfirmed(false);
                          }}
                        >
                          <option value="">Без пиксельного сравнения</option>
                          {comparisons.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.id}
                            </option>
                          ))}
                        </select>
                      </label>
                    </fieldset>

                    <label className="features-check">
                      <input
                        type="checkbox"
                        required
                        checked={confirmed}
                        disabled={action.busy}
                        onChange={(event) => setConfirmed(event.target.checked)}
                      />
                      Подтверждаю регистрацию только демонстрационной проверки
                    </label>

                    <button
                      className="features-button"
                      type="submit"
                      disabled={action.busy}
                    >
                      {action.busy ? "Сохраняем…" : "Сохранить проверку"}
                    </button>
                  </form>
                ) : (
                  <p className="features-notice">
                    Подходящих источников после закрытия поручения нет.
                  </p>
                ))}

              <h4>История проверок</h4>

              {data.history.length === 0 ? (
                <p>Проверок пока нет.</p>
              ) : (
                <ol className="features-history">
                  {data.history.map((check) => (
                    <li key={check.id}>
                      <p>
                        {featureDate(check.createdAt)} ·{" "}
                        {assessments.find(
                          (item) => item.value === check.assessment,
                        )?.label ?? check.assessment}
                      </p>
                      <p>
                        {check.source.kind === "inspection"
                          ? "Наземный обход"
                          : "Наблюдение"}
                        {" · "}
                        {check.source.id}
                        {" · "}
                        {featureDate(check.source.date)}
                      </p>
                      <p>{check.comment || "Комментарий отсутствует"}</p>
                      {check.comparisonId && (
                        <FeatureLinks
                          links={[
                            { kind: "comparison", id: check.comparisonId },
                          ]}
                        />
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <h4>Подтверждение устранения</h4>
              <p>{data.resolveReason}</p>

              {canWrite && data.issue.status === "open" && (
                <form
                  className="features-form"
                  onSubmit={(event) => {
                    event.preventDefault();

                    void action.run(
                      (signal) =>
                        service.resolve(id, resolveConfirmed, fail, signal),
                      () => {
                        setResolveConfirmed(false);
                        refresh();
                      },
                    );
                  }}
                >
                  <label className="features-check">
                    <input
                      type="checkbox"
                      required
                      checked={resolveConfirmed}
                      disabled={action.busy || !data.canResolve}
                      onChange={(event) =>
                        setResolveConfirmed(event.target.checked)
                      }
                    />
                    Отдельно подтверждаю устранение тестовой проблемы
                  </label>

                  <button
                    className="features-button"
                    type="submit"
                    disabled={action.busy || !data.canResolve}
                  >
                    Подтвердить устранение проблемы
                  </button>
                </form>
              )}
            </section>
          )}

          {canWrite && (
            <FeatureReset
              disabled={action.busy}
              onReset={() =>
                void action.run((signal) => service.reset(signal), refresh)
              }
            />
          )}
        </>
      )}
    </section>
  );
}

function DemoTaskVerification({
  task,
}: {
  task: Row | Pick<DemoTask, "id">;
}) {
  const api = useApi();
  const service = useMemo(() => getTaskVerificationApi(api), [api]);
  const navigation = useFeatureNavigation();

  if (!service.available) {
    return (
      <section className="features-panel">
        <h3>Проверка результата</h3>
        <FeatureUnavailable />
      </section>
    );
  }

  if (typeof task.id === "number") {
    return (
      <section className="features-panel">
        <h3>Проверка результата</h3>
        <p>
          Ожидает повторной проверки. Серверная регистрация проверки настоящего
          поручения пока не подключена.
        </p>
        <button
          className="features-button"
          type="button"
          onClick={() =>
            navigation.open({ kind: "task", id: "demo:task:closed" })
          }
        >
          Открыть отдельное тестовое поручение
        </button>
      </section>
    );
  }

  return <DemoVerification key={task.id} id={task.id} />;
}

export default function TaskVerification({ task }: { task: Row | Pick<DemoTask, "id"> }) {
  if (!FEATURES_MOCK_MODE && typeof task.id === "number") {
    return <ServerTaskVerification task={task as Row} />;
  }
  return <DemoTaskVerification task={task} />;
}
