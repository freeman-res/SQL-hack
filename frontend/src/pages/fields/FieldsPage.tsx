import { useEffect, useState } from "react";
import { getFields } from "../../api/fields";
import { useApi } from "../../api/useApi";
import type { Field, PaginatedResponse } from "../../api/types";
import "./FieldsPage.css";

interface FieldsPageProps {
  onSelectField: (fieldId: number) => void;
}

type FieldsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | {
      status: "success";
      data: PaginatedResponse<Field>;
    };

const PAGE_SIZE = 20;

export default function FieldsPage({ onSelectField }: FieldsPageProps) {
  const api = useApi();

  const [offset, setOffset] = useState(0);
  const [requestNumber, setRequestNumber] = useState(0);

  const [state, setState] = useState<FieldsState>({
    status: "loading",
  });

  useEffect(() => {
    const controller = new AbortController();

    async function loadFields() {
      setState({ status: "loading" });

      try {
        const data = await getFields(
          api,
          {
            limit: PAGE_SIZE,
            offset,
          },
          controller.signal,
        );

        if (controller.signal.aborted) {
          return;
        }

        if (data == null) {
          setState({ status: "empty" });
          return;
        }

        // Если количество записей сократилось,
        // возвращаемся на существующую страницу.
        if (offset > 0 && offset >= data.total) {
          const lastOffset =
            data.total === 0
              ? 0
              : Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE;

          setOffset(lastOffset);
          return;
        }

        if (data.items.length === 0) {
          setState({ status: "empty" });
          return;
        }

        setState({ status: "success", data });
      } catch (error: unknown) {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Не удалось загрузить список полей.",
        });
      }
    }

    void loadFields();

    return () => {
      controller.abort();
    };
  }, [api, offset, requestNumber]);

  function handleRetry() {
    setRequestNumber((current) => current + 1);
  }

  function changePage(nextOffset: number) {
    setState({ status: "loading" });
    setOffset(nextOffset);
  }

  if (state.status === "loading") {
    return (
      <section className="fields-state" aria-busy="true">
        <p role="status">Загружаем поля…</p>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="fields-state">
        <div role="alert">
          <h2>Не удалось загрузить поля</h2>
          <p>{state.message}</p>
        </div>

        <button className="fields-button" type="button" onClick={handleRetry}>
          Повторить попытку
        </button>
      </section>
    );
  }

  if (state.status === "empty") {
    return (
      <section className="fields-state">
        <h2>Полей для отображения нет</h2>
        <p>Источник не вернул записи.</p>

        <button className="fields-button" type="button" onClick={handleRetry}>
          Загрузить повторно
        </button>
      </section>
    );
  }

  const { data } = state;

  const canGoBack = data.offset > 0;
  const canGoForward = data.offset + data.items.length < data.total;

  return (
    <div className="fields-page">
      <div className="fields-page__toolbar">
        <p className="fields-page__count">
          Всего полей: <strong>{data.total.toLocaleString("ru-RU")}</strong>
        </p>

        <button
          className="fields-button fields-button--secondary"
          type="button"
          onClick={handleRetry}
        >
          Обновить
        </button>
      </div>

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
            {data.items.map((field) => (
              <tr key={field.id}>
                <td>
                  <button
                    className="fields-table__link"
                    type="button"
                    onClick={() => onSelectField(field.id)}
                  >
                    {field.name}
                  </button>
                </td>

                <td>{field.code}</td>

                <td>{field.farm_name ?? "Нет данных"}</td>

                <td>{field.crop_name ?? "Нет данных"}</td>

                <td className="fields-table__number">
                  {field.area_ha === null
                    ? "Нет данных"
                    : field.area_ha.toLocaleString("ru-RU")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav className="fields-pagination" aria-label="Страницы списка полей">
        <button
          className="fields-button fields-button--secondary"
          type="button"
          disabled={!canGoBack}
          onClick={() => changePage(Math.max(0, data.offset - PAGE_SIZE))}
        >
          Назад
        </button>

        <span className="fields-pagination__range">
          {data.offset + 1}–{data.offset + data.items.length} из {data.total}
        </span>

        <button
          className="fields-button fields-button--secondary"
          type="button"
          disabled={!canGoForward}
          onClick={() => changePage(data.offset + data.limit)}
        >
          Далее
        </button>
      </nav>
    </div>
  );
}
