# API для frontend (рабочая версия 0.1)

В `APP_MODE=postgres` набор путей сохраняется, но логин и пароль относятся к `agro.users`/`agro.user_roles`. DB LOGIN остаётся только у backend. Режим `demo` по-прежнему использует переменные `DEMO_PASSWORD_*`; учебные ID и цифры не применимы к PostgreSQL. Время среза для импортированных CSV — 31.08.2026. Поля `file_path` не означают наличие реальных TIF в архиве.

База `/api/v1`; Swagger: `/docs`, схема: `/openapi.json`. Заголовок `Authorization: Bearer <access_token>` после `POST /auth/login`. Данные в `APP_MODE=demo` учебные и сбрасываются при перезапуске.

Списки возвращают `{items, total, limit, offset}`. Времена ISO 8601 с UTC, даты `YYYY-MM-DD`. Ошибки `{code, message, details}`; 401/403/404/409/422. Предел списка 100 записей. `as_of` по умолчанию `2026-08-31` только в аналитике и dashboard.

| Метод | Путь | Доступ | Ответ |
| --- | --- | --- | --- |
| POST | `/auth/login` | все | access_token, token_type, expires_in |
| GET | `/auth/me` | вход | login, roles |
| GET | `/fields`, `/fields/{id}`, `/fields/{id}/ndvi-history`, `/fields/{id}/timeline` | вход | поля и события |
| GET, POST | `/flights` | вход, operator/admin на POST | список, созданный рейс |
| GET | `/flights/{id}` | вход | рейс и images |
| POST | `/flights/{id}/images` | operator/admin | метаданные снимка |
| GET, POST | `/observations` | вход, operator/admin на POST | наблюдения, issue_ids |
| GET | `/observations/{id}` | вход | контекст снимка |
| GET, POST | `/tasks` | вход, agronomist/admin на POST | поручения |
| GET | `/tasks/{id}`, `/tasks/{id}/history` | вход | детали, история |
| PATCH | `/tasks/{id}/status` | agronomist/admin | изменённое поручение |
| PATCH | `/issues/{id}/resolve` | agronomist/admin | проблема со статусом resolved |
| GET, POST | `/inspections` | вход, agronomist/admin на POST | обходы |
| GET | `/drones`, `/dashboard`, `/analytics/risks`, `/analytics/comparison`, `/recommendations` | вход | парк и аналитика |
| GET | `/health` | все | статус режима |

## Примеры

```json
{"field_id":1,"issue_ids":[1],"action":"Проверить влажность почвы","priority":"high","due_date":"2026-12-02"}
```

`PATCH /tasks/1/status`: `{"status":"in_progress"}`, затем `{"status":"closed","result":"Обход выполнен"}`. Создание и закрытие поручения не закрывает проблему. `issue_ids` должны быть открыты и относиться к тому же полю. При неверном переходе ответ 409. Для UI свежих данных после записи переключить фильтр `as_of` с 31.08.2026 на сегодня.

`GET /analytics/risks` возвращает пять факторов у каждого поля. Отсутствующие значения `null`; `coverage` от 0 до 1, `score` от 0 до 100 либо `null`. Результат `APP_MODE=demo` не получен из исходных CSV. Отсутствие открытых поручений даёт фактор overdue=0; остальные отсутствующие данные не заменяются нулём.

Важно для Саши: учебное поле `ДЕМО-01` и дрон `ДЕМО-БПЛА` существуют только в памяти. Не зашивать цифры из них в компоненты. Фактические строки и ID появятся после ETL Димы.


## Дополнения для рабочих форм (02.12.2026)

Все маршруты требуют Bearer-токен и доступны аутентифицированным ролям для чтения.

- `GET /api/v1/reference-data`: поля, дроны, пилоты, агрономы, типы проблем; без пользователей и паролей.
- `GET /api/v1/images?flight_id=…&limit=…&offset=…`: выбор снимка для наблюдения.
- `GET /api/v1/issues?field_id=…&observation_id=…&status=…&issue_type=…&limit=…&offset=…`: проблемы с фильтрами. `issue_type` — код типа из `/api/v1/reference-data` → `issue_types`, например `water_stress`; фильтрация выполняется до пагинации, `total` отражает выбранный тип.
- `GET /api/v1/tasks/{id}/issues`: все основания конкретного поручения (items/total/limit/offset); 404 при неизвестном поручении.
- `GET /api/v1/drones` теперь соблюдает limit/offset.

Запись использует прежние POST/PATCH. Новых миграций не требуется.
JSON-просмотр без входа не поддерживает новые рабочие разделы и не выполняет запись.

## Изменения аналитики и фильтров (04.12.2026)

Полная таблица параметров и оговорок о срезе находится в [сверке ТЗ](TZ_IMPLEMENTATION_2026-12-04.md).
`GET /analytics/before-after` предоставляет сравнение закрытых поручений до и после следующего рейса.
`GET /analytics/comparison` отдаёт явную связь либо помеченного кандидата ±3 дня, влажность и измерения рейса.
`GET /dashboard`, `/fields` и `/analytics/risks` поддерживают фильтры хозяйства/культуры,
`GET /observations` — NDVI и тип проблемы, `GET /flights` — порядок сортировки.
Файл снимка загружается через `POST /flights/{id}/images/upload`, скачивается по Bearer через
`GET /images/{id}/file`; метаданные содержат `download_url` или `null` для архивных путей.
