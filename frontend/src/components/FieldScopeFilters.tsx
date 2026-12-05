import { useEffect, useState } from "react";
import { useApi } from "../api/useApi";
import type { ProtectedApi } from "../api/ApiContext";
import { getFieldFilterOptions } from "../api/fields";
import type { FieldFilterOptions } from "../api/fields";
import "./ListFilters.css";

interface ScopeValue {
  farmId: number | null;
  cropId: number | null;
}

interface FieldScopeFiltersProps extends ScopeValue {
  onChange: (value: ScopeValue) => void;
  onReset?: () => void;
}

interface SourceState {
  api: ProtectedApi;
  revision: number;
  data?: FieldFilterOptions;
  error?: string;
}

export default function FieldScopeFilters({
  farmId,
  cropId,
  onChange,
  onReset,
}: FieldScopeFiltersProps) {
  const api = useApi();

  const [revision, setRevision] = useState(0);
  const [source, setSource] = useState<SourceState | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getFieldFilterOptions(api, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setSource({ api, revision, data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSource({
            api,
            revision,
            error:
              error instanceof Error
                ? error.message
                : "Не удалось загрузить хозяйства и культуры.",
          });
        }
      });

    return () => controller.abort();
  }, [api, revision]);

  const current =
    source?.api === api && source.revision === revision ? source : null;

  const loading = current === null;
  const farms = current?.data?.farms ?? [];
  const crops = current?.data?.crops ?? [];

  return (
    <div className="list-filters">
      <label className="list-filters__medium">
        Хозяйство
        <select
          value={farmId === null ? "" : String(farmId)}
          disabled={loading || Boolean(current?.error)}
          onChange={(event) =>
            onChange({
              farmId:
                event.target.value === "" ? null : Number(event.target.value),
              cropId,
            })
          }
        >
          <option value="">Все хозяйства</option>

          {farms.map((farm) => (
            <option key={farm.id} value={farm.id}>
              {farm.name}
            </option>
          ))}
        </select>
      </label>

      <label className="list-filters__medium">
        Культура
        <select
          value={cropId === null ? "" : String(cropId)}
          disabled={loading || Boolean(current?.error)}
          onChange={(event) =>
            onChange({
              farmId,
              cropId:
                event.target.value === "" ? null : Number(event.target.value),
            })
          }
        >
          <option value="">Все культуры</option>

          {crops.map((crop) => (
            <option key={crop.id} value={crop.id}>
              {crop.name}
            </option>
          ))}
        </select>
      </label>

      {onReset && (
        <button className="list-filters__apply" type="button" onClick={onReset}>
          Сбросить фильтры
        </button>
      )}

      {loading && <span role="status">Загрузка справочников…</span>}

      {current?.error && (
        <div className="list-filters__error" role="alert">
          {current.error}{" "}
          <button
            className="list-filters__apply"
            type="button"
            onClick={() => setRevision((value) => value + 1)}
          >
            Повторить
          </button>
        </div>
      )}
    </div>
  );
}
