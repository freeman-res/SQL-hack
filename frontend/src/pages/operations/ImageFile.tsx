import { useEffect, useState } from 'react';
import { useApi } from '../../api/useApi';
import type { Row } from './model';

export default function ImageFile({ image }: { image: Row }) {
  const api = useApi();
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const downloadUrl = image.download_url;

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  if (typeof downloadUrl !== 'string' || !api.getBlob) return <p>Файл доступен только в архиве.</p>;

  async function openFile() {
    if (busy || typeof downloadUrl !== 'string' || !api.getBlob) return;
    setError('');
    setBusy(true);
    try {
      const blob = await api.getBlob(downloadUrl);
      const objectUrl = URL.createObjectURL(blob);
      if (blob.type === 'image/png' || blob.type === 'image/jpeg') {
        setPreviewUrl(objectUrl);
      } else {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = String(image.file_path).split('/').pop() || `image-${image.id}.tif`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      }
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Не удалось получить снимок.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={busy} onClick={() => void openFile()}>
      {busy ? 'Получаем файл…' : image.content_type === 'image/tiff' ? 'Скачать TIFF' : 'Показать снимок'}
    </button>
    {previewUrl && <img className="ops-image-preview" src={previewUrl} alt={`Снимок ${image.id}`} />}
    {error && <p role="alert">{error}</p>}
  </>;
}
