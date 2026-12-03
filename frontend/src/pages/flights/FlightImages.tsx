import EntryForm from '../../components/EntryForm';
import type { Row } from '../../api/types';
import { display } from '../../utils/formatters';

export default function FlightImages({ data, id, canOperator, onImage, onBack, onChanged }: {
  data: Row; id: number; canOperator: boolean; onImage?: (id: number) => void;
  onBack: () => void; onChanged: () => void;
}) {
  return <>
    <h3>Снимки рейса</h3>
    <p>Регистрируются метаданные снимка. Загрузка файлов TIF на сервер не выполняется.</p>
    {(data.images as Row[]).length === 0 && <p>Снимков пока нет.</p>}
    {(data.images as Row[]).map(image => <article className="ops-issue" key={image.id}>
      <p>Снимок №{image.id} · {display(image.file_path)}</p><p>{display(image.captured_at)}</p>
      {canOperator && <button onClick={() => onImage?.(image.id)}>Добавить наблюдение к снимку {image.id}</button>}
    </article>)}
    {canOperator && data.status === 'completed' && <EntryForm title="Добавить снимок" path={`/flights/${id}/images`}
      fields={[{ name: 'file_path', label: 'Путь файла снимка', required: true },
        { name: 'captured_at', label: 'Время съёмки', type: 'datetime-local', required: true },
        { name: 'archive_folder', label: 'Папка архива' }]}
      onCancel={onBack} onSaved={onChanged} />}
  </>;
}
