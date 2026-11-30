interface MetricCardProps {
  label: string;
  value: number;
}

export default function MetricCard({ label, value }: MetricCardProps) {
  return (
    <div className="dashboard__metric">
      <dt className="dashboard__metric-label">{label}</dt>
      <dd className="dashboard__metric-value">
        {value.toLocaleString("ru-RU")}
      </dd>
    </div>
  );
}
