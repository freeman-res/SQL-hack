export default function FlightStatusSelect({ value, onChange }: {
  value: string; onChange: (value: string) => void;
}) {
  return <label>Состояние рейса<select aria-label="Состояние рейса" value={value} onChange={e => onChange(e.target.value)}>
    <option value="completed">Завершён</option><option value="cancelled">Отменён</option></select></label>;
}
