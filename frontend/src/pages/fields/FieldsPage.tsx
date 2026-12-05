import { useState } from "react";
import { useResource } from "../../api/useResource";
import { getFieldsPath } from "../../api/fields";
import type { Field, PaginatedResponse } from "../../api/types";
import FieldSearch from "../../components/FieldSearch";
import FieldScopeFilters from "../../components/FieldScopeFilters";
import "./FieldsPage.css";

export interface FieldsListState {
  offset: number;
  fieldId: number | null;
  farmId?: number | null;
  cropId?: number | null;
}

interface FieldsPageProps {
  onSelectField: (fieldId: number) => void;
  listState?: FieldsListState;
  onListStateChange?: (state: FieldsListState) => void;
}

const PAGE_SIZE = 20;

export default function FieldsPage({
  onSelectField,
  listState,
  onListStateChange,
}: FieldsPageProps) {
  const [localState, setLocalState] = useState<FieldsListState>({
    offset: 0,
    fieldId: null,
    farmId: null,
    cropId: null,
  });

  const [requestNumber, setRequestNumber] = useState(0);
  const [searchResetNumber, setSearchResetNumber] = useState(0);

  const controlled = listState !== undefined && onListStateChange !== undefined;
  const currentState = controlled ? listState : localState;

  const selected = currentState.fieldId !== null;
  const farmId = currentState.farmId ?? null;
  const cropId = currentState.cropId ?? null;

  const path = selected
    ? `/fields/${encodeURIComponent(String(currentState.fieldId))}`
    : getFieldsPath({
        limit: PAGE_SIZE,
        offset: currentState.offset,
        farmId,
        cropId,
      });

  const { data, error, loading } = useResource<
    Field | PaginatedResponse<Field> | null
  >(path, requestNumber);

  const page =
    data && "items" in data && Array.isArray(data.items) ? data : null;

  const field = data && "id" in data ? data : null;

  const responseError =
    !loading && !error && data != null && (selected ? !field : !page)
      ? "Источник вернул неподдерживаемый формат данных поля."
      : null;

  const errorMessage = error ?? responseError;

  const matchesScope =
    field !== null &&
    (farmId === null || field.farm_id === farmId) &&
    (cropId === null || field.crop_id === cropId);

  const items = selected
    ? field && matchesScope
      ? [field]
      : []
    : (page?.items ?? []);

  const total = selected ? items.length : (page?.total ?? 0);

  function changeList(nextState: FieldsListState) {
    if (controlled) {
      onListStateChange(nextState);
    } else {
      setLocalState(nextState);
    }
  }

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function resetFilters() {
    changeList({
      offset: 0,
      fieldId: null,
      farmId: null,
      cropId: null,
    });

    setSearchResetNumber((current) => current + 1);
  }

  return (
    <div className="fields-page">
      {!loading && !errorMessage && (
        <p className="fields-page__count">
          Всего полей: <strong>{total.toLocaleString("ru-RU")}</strong>
        </p>
      )}

      <FieldScopeFilters
        farmId={farmId}
        cropId={cropId}
        onChange={(value) =>
          changeList({ ...currentState, ...value, offset: 0 })
        }
        onReset={resetFilters}
      />

      <div className="fields-page__filters">
        <FieldSearch
          key={searchResetNumber}
          value={currentState.fieldId}
          onChange={(fieldId) =>
            changeList({ ...currentState, fieldId, offset: 0 })
          }
          label="Поиск"
          placeholder="Введите название, код или ID поля"
        />

        <button
          className="fields-button fields-button--secondary"
          type="button"
          onClick={handleRetry}
        >
          Обновить
        </button>
      </div>

      {loading && (
        <section className="fields-state" aria-busy="true">
          <p role="status">Загружаем поля…</p>
        </section>
      )}

      {!loading && errorMessage && (
        <section className="fields-state">
          <div role="alert">
            <h2>Не удалось загрузить поля</h2>
            <p>{errorMessage}</p>
          </div>

          <button className="fields-button" type="button" onClick={handleRetry}>
            Повторить попытку
          </button>
        </section>
      )}

      {!loading && !errorMessage && items.length === 0 && (
        <section className="fields-state fields-state--empty">
          <h2>Полей для отображения нет</h2>
          <p>По выбранным условиям поля не найдены.</p>

          {!selected && currentState.offset > 0 && (
            <button
              className="fields-button"
              type="button"
              onClick={() => changeList({ ...currentState, offset: 0 })}
            >
              К первой странице
            </button>
          )}

          <button className="fields-button" type="button" onClick={handleRetry}>
            Загрузить повторно
          </button>
        </section>
      )}

      {!loading && !errorMessage && items.length > 0 && (
        <div className="fields-table-wrapper">
          <table className="fields-table">
            <caption className="fields-table__caption">
              Выберите поле, чтобы открыть его карточку
            </caption>

            <thead>
              <tr>
                <th scope="col">Поле</th>
                <th scope="col">Код</th>
                <th scope="col">Хозяйство</th>
                <th scope="col">Культура</th>
                <th scope="col">Площадь, га</th>
              </tr>
            </thead>

            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <button
                      className="fields-table__link"
                      type="button"
                      onClick={() => onSelectField(item.id)}
                    >
                      {item.name}
                    </button>
                  </td>

                  <td>{item.code}</td>
                  <td>{item.farm_name ?? "Нет данных"}</td>
                  <td>{item.crop_name ?? "Нет данных"}</td>

                  <td className="fields-table__number">
                    {item.area_ha === null
                      ? "Нет данных"
                      : item.area_ha.toLocaleString("ru-RU")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!selected && !loading && !errorMessage && page && items.length > 0 && (
        <nav className="fields-pagination" aria-label="Страницы списка полей">
          <button
            className="fields-button fields-button--secondary"
            type="button"
            disabled={page.offset === 0}
            onClick={() =>
              changeList({
                ...currentState,
                offset: Math.max(0, page.offset - page.limit),
              })
            }
          >
            Назад
          </button>

          <span className="fields-pagination__range">
            {page.offset + 1}–{page.offset + items.length} из {page.total}
          </span>

          <button
            className="fields-button fields-button--secondary"
            type="button"
            disabled={page.offset + items.length >= page.total}
            onClick={() =>
              changeList({
                ...currentState,
                offset: page.offset + page.limit,
              })
            }
          >
            Далее
          </button>
        </nav>
      )}
    </div>
  );
}
