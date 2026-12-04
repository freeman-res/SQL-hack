import RecordDetail from "../../components/RecordDetail";
import { IssueList } from "../../components/IssueList";
import { useApi } from "../../api/useApi";
import type { References } from "../../api/types";

interface ObservationDetailProps {
  id: number;
  refs: References;
  revision: number;
  onChanged: () => void;
  onBack: () => void;
}

export default function ObservationDetail({
  id,
  refs,
  revision,
  onChanged,
  onBack,
}: ObservationDetailProps) {
  const api = useApi();

  const canAgronomist =
    api.roles?.some((role) => ["admin", "agronomist"].includes(role)) ?? false;

  return (
    <RecordDetail
      kind="observations"
      id={id}
      refs={refs}
      revision={revision}
      onChanged={onChanged}
      onBack={onBack}
      variant="card"
      backLabel="Назад"
      refreshLabel="Обновить карточку"
    >
      {() => (
        <IssueList
          path={`/issues?observation_id=${id}`}
          refs={refs}
          revision={revision}
          canResolve={canAgronomist}
          onChanged={onChanged}
        />
      )}
    </RecordDetail>
  );
}
