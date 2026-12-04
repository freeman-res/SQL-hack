import { useState } from 'react';
import type { FormEvent } from 'react';
import { useApi } from '../../api/useApi';
import type { Row } from './model';

const MAX_FILE_SIZE = 25 * 1024 * 1024;

export default function ImageUpload({ flightId, onSaved }: { flightId: number; onSaved: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get('file');
    const capturedAt = String(values.get('captured_at') ?? '');
    if (!(file instanceof File) || !file.name) return setError('Выберите файл снимка.');
    if (file.size > MAX_FILE_SIZE) return setError('Размер снимка не должен превышать 25 МБ.');
    if (!capturedAt) return setError('Укажите время съёмки.');
    if (!api.write) return setError('Загрузка доступна после входа в систему.');

    const body = new FormData();
    body.set('file', file);
    body.set('captured_at', new Date(capturedAt).toISOString());
    setError('');
    setBusy(true);
    try {
      await api.write<Row>(`/flights/${flightId}/images/upload`, 'POST', body);
      form.reset();
      onSaved();
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить снимок.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="ops-panel" aria-label="Загрузка снимка">
    <h3>Загрузить снимок</h3>
    <form onSubmit={submit} className="ops-form">
      <fieldset disabled={busy}>
        <label>Файл JPG, PNG или TIFF (до 25 МБ)
          <input type="file" name="file" accept=".jpg,.jpeg,.png,.tif,.tiff" required />
        </label>
        <label>Время съёмки
          <input type="datetime-local" name="captured_at" required />
        </label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Загружаем…' : 'Загрузить снимок'}</button>
    </form>
  </section>;
}
