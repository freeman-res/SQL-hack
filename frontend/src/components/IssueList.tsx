import { useState } from "react";
import type { PaginatedResponse, References, Row } from "../api/types";
import { useResource } from "../api/useResource";
import { display, fieldName } from "../utils/formatters";
import EntryForm from "./EntryForm";
import IssueRecommendation from "../pages/observations/IssueRecommendation";

export function IssueList({
  path,
  refs,
  revision,
  canResolve,
  onChanged,
  onObservation,
}: {
  path: string;
  refs: References;
  revision: number;
  canResolve: boolean;
  onChanged: () => void;
  onObservation?: (id: number) => void;
}) {
  const { data, error, loading } = useResource<PaginatedResponse<Row>>(
    path,
    revision,
  );

  const [confirm, setConfirm] = useState<number | null>(null);

  return (
    <section className="ops-panel">
      <h3>Проблемы и основания</h3>

      {loading && <p role="status">Загрузка проблем…</p>}
      {error && <p role="alert">{error}</p>}
      {data?.items.length === 0 && <p>Проблем нет.</p>}

      {data?.items.map((issue) => (
        <article className="ops-issue" key={issue.id}>
          <p>
            Проблема №{issue.id} ·{" "}
            {display(
              refs.issue_types.find((type) => type.code === issue.type)?.name ??
                issue.type,
            )}
            {" · "}
            {display(issue.status)}
          </p>

          <p>
            {fieldName(refs, issue.field_id)} · наблюдение №
            {display(issue.observation_id)}
          </p>

          {onObservation && (
            <button
              type="button"
              onClick={() => onObservation(Number(issue.observation_id))}
            >
              Открыть наблюдение {display(issue.observation_id)}
            </button>
          )}

          {issue.status === "open" && <IssueRecommendation issue={issue} />}

          {canResolve && issue.status === "open" && (
            <button type="button" onClick={() => setConfirm(issue.id)}>
              Подтвердить устранение №{issue.id}
            </button>
          )}

          {confirm === issue.id && (
            <EntryForm
              title={`Подтверждение устранения проблемы №${issue.id}`}
              path={`/issues/${issue.id}/resolve`}
              method="PATCH"
              fields={[]}
              onCancel={() => setConfirm(null)}
              onSaved={() => {
                setConfirm(null);
                onChanged();
              }}
            />
          )}
        </article>
      ))}
    </section>
  );
}
