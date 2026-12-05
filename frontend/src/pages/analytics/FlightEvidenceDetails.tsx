import type { FlightEvidence } from "../../api/types";
import {
  formatAnalyticsNumber,
  formatAnalyticsShare,
} from "../../utils/analytics";
import "./Analytics.css";

interface FlightEvidenceDetailsProps {
  evidence: FlightEvidence | null;
}

export default function FlightEvidenceDetails({
  evidence,
}: FlightEvidenceDetailsProps) {
  if (evidence === null) {
    return <p className="analytics-muted">Доказательства отсутствуют.</p>;
  }

  return (
    <dl className="analytics-evidence">
      <div>
        <dt>Средний NDVI</dt>
        <dd>{formatAnalyticsNumber(evidence.mean_ndvi)}</dd>
      </div>

      <div>
        <dt>Наблюдений в расчёте NDVI</dt>
        <dd>{formatAnalyticsNumber(evidence.valid_observations)}</dd>
      </div>

      <div>
        <dt>Доля проблемных наблюдений</dt>
        <dd>{formatAnalyticsShare(evidence.issue_share)}</dd>
      </div>

      <div>
        <dt>Пригодных наблюдений</dt>
        <dd>{formatAnalyticsNumber(evidence.quality_counts.usable)}</dd>
      </div>

      <div>
        <dt>Облачных наблюдений</dt>
        <dd>{formatAnalyticsNumber(evidence.quality_counts.cloudy)}</dd>
      </div>

      <div>
        <dt>Требуют повторной съёмки</dt>
        <dd>{formatAnalyticsNumber(evidence.quality_counts.retake)}</dd>
      </div>
    </dl>
  );
}
