> Актуальная сверка Word и Markdown ТЗ: [реализация и проверки](docs/TZ_IMPLEMENTATION_2026-12-04.md).

> **Рабочие разделы и формы добавлены:** [что реализовано и как проверить](IMPLEMENTED_RU.md).

> **Проверка итогового архива 02.12.2026:** [исправления, тесты и план улучшений](REVIEW_RU.md).

> **Проверенная связка PostgreSQL 19 + FastAPI:** инструкция обновления, результаты и передача Егору — [docs/POSTGRES_API_HANDOFF.md](docs/POSTGRES_API_HANDOFF.md). Это предыдущая проверка API и БД; актуальные изменения frontend перечислены выше.

# AgroDrone Intelligence — исходные данные и PostgreSQL

## Новые функции PostgreSQL

После загрузки геопривязанного мультиспектрального GeoTIFF оператор может запросить NDVI и подтвердить проблемную зону; агроном задаёт границу поля, сравнивает два обработанных снимка и после закрытия поручения прикрепляет новую проверку. Статусы расчётов, параметры, подтверждения и история находятся в PostgreSQL. [Контракт API с JSON-примерами](docs/API_ANALYSIS_MAP_WORKFLOW.md) описывает права, ограничения и все маршруты. В исходных CSV есть только пути, поэтому расчёт требует отдельно загруженного GeoTIFF с RED/NIR и отражательной способностью; JPG и RGB не выдают вычисленный NDVI.

Для обновления существующей БД из `db/` запустите `python scripts/migrate.py` с административным подключением. Миграции `008_analysis_workflow.sql` и `009_geo_provenance_audit.sql` не меняют уже применённые `001–007`; затем обновите Python-зависимости через `python -m pip install -r backend/requirements.txt` из корня проекта. Для чистого развёртывания используйте [инструкцию PostgreSQL/ETL](db/README.md). Запуск API: `APP_MODE=postgres`, `DATABASE_URL` сервисного несуперпользователя с ролью `agro_admin`, `TOKEN_SECRET`, постоянный `IMAGE_UPLOAD_DIR`. Базовая проверка новых функций на чистой тестовой PostgreSQL: `FEATURE_ADMIN_URL='... dbname=agro_feature_ci_test user=postgres' python -m pytest backend/tests/test_feature_workflow_postgres.py -q` (база должна существовать и её имя должно заканчиваться `_test`).

## Контракт для фронтенда

Маршруты загрузки файлов снимков и фильтры задач/рекомендаций описаны в [контракте для Саши](docs/SASHA_API_2026-12-03.md), подробная проверка части backend — в [инструкции Егора](docs/EGOR_BACKEND_INTEGRATION_2026-12-04.md). Байты загруженных снимков сохраняются в `IMAGE_UPLOAD_DIR` (по умолчанию `runtime/uploads` в корне проекта), этот каталог нужно сохранять при перезапуске или переносе сервера; в Git он не включается. Перед запуском API в режиме PostgreSQL примените миграции до `008_analysis_workflow.sql` и `009_geo_provenance_audit.sql` через `python db/scripts/migrate.py` (администратор БД). Установите зависимости из `backend/requirements.txt`.

По умолчанию API хранит данные в памяти (`APP_MODE=demo`). В `APP_MODE=postgres` чтение и запись идут в PostgreSQL; API проверяет пользователей в `agro.users` и вызывает функции БД для поручений. Сервисная роль `agro_admin` нужна как доверенный маршрутизатор без полномочий суперпользователя. Код Димы в `db/` содержит исходные CSV и карту `db/etl/mapping.source.json`.

## FastAPI с PostgreSQL на Windows

После успешного импорта создай отдельный LOGIN для API из корня проекта (в `DATABASE_URL` пока подключение администратора, например `postgres`):

```powershell
cd db
& ..\.venv\Scripts\python.exe scripts\create_login.py agro_api_service admin
cd ..
```

Скрипт спросит новый пароль сервисной роли дважды. Выбери нового существующего агронома для пользователя API: `& "C:\Program Files\PostgreSQL\19\bin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -d agrodrone_real -c "SELECT full_name FROM agro.agronomists ORDER BY full_name;"`.

Создай хотя бы двух пользователей приложения, например `api_operator` и `api_agronomist`. Пароли их входа спрашиваются отдельно от пароля БД:

```powershell
cd backend
& ..\.venv\Scripts\python.exe scripts\create_app_user.py api_operator operator
& ..\.venv\Scripts\python.exe scripts\create_app_user.py api_agronomist agronomist --agronomist "ИМЯ ИЗ ЗАПРОСА"
cd ..
```

В **новом** терминале из корня проекта:

```powershell
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:APP_MODE = "postgres"
$env:DATABASE_URL = "host=127.0.0.1 port=5433 dbname=agrodrone_real user=agro_api_service"
$env:PGPASSWORD = (Get-Credential -UserName agro_api_service -Message "Пароль сервисной роли PostgreSQL").GetNetworkCredential().Password
$env:TOKEN_SECRET = "замени-на-свой-случайный-секрет-длиной-более-32-символов"
cd backend
& ..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`GET /health` возвращает `mode: postgres`, `database: connected`, `writes: enabled`. Для `/api/v1/auth/login` укажи `api_operator` или `api_agronomist` и пароль приложения, затем Bearer-токен для маршрутов API. Пример чтения: `GET /api/v1/dashboard?as_of=2026-08-31`. При записи каждый запрос проверяет роль приложения; DB-функции дополнительно проверяют действующего пользователя-агронома. Пароль PostgreSQL в браузер не передаётся.

Перед запуском сервера можно проверить реальные маршруты без записи данных в базу: `& .\.venv\Scripts\python.exe backend\scripts\check_postgres_api.py` из корня проекта с теми же переменными окружения. Скрипт спросит логин и пароль пользователя API, проверит девять GET-маршрутов и исходные числа на dashboard. Для SQL-аналитики из `db/`: `& "C:\Program Files\PostgreSQL\19\bin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -d agrodrone_real -v ON_ERROR_STOP=1 -f ..\database\analytics\required.sql` и затем аналогично `extended.sql`.

## Проверка оригинальных CSV и импорт в отдельную БД

При локальной установке PostgreSQL на Windows задавай `DATABASE_URL` строкой
подключения **без пароля**: `host=127.0.0.1 port=5433 dbname=agrodrone_real user=postgres`.
Пароль передавай через `PGPASSWORD` в текущем терминале. Пустое присваивание
`$env:DATABASE_URL = ""` в PowerShell удаляет переменную; миграции и загрузчик
теперь также поддерживают подключение по `PGHOST`, `PGPORT`, `PGDATABASE`,
`PGUSER` и `PGPASSWORD` при отсутствующем `DATABASE_URL`.
Загрузчик явно читает карту CSV и контрольные количества как UTF-8: системная
кодировка Windows не должна влиять на импорт.

```powershell
python -m unittest discover -s db/tests -p test_source_csv.py -v
cd db
Copy-Item .env.example .env
# Укажи свой POSTGRES_PASSWORD в db/.env; Docker Desktop должен быть запущен.
docker compose up --build -d db init
docker compose --profile source run --build --rm source
Get-Content reports/source-import.json
```

При успешном импорте отчёт показывает 252 рейса, 1920 наблюдений, 410 поручений и 216 обходов; повтор должен вернуть `skipped`. Профиль `test` использует синтетические данные: не запускай его в БД с оригинальным импортом. SQL-аналитику после импорта запускать с путями из корня: `docker compose -f db/compose.yaml exec -T db psql -U postgres -d agrodrone -v ON_ERROR_STOP=1` с передачей содержимого `database/analytics/*.sql` через stdin, либо через локальный psql с `-f`. В этих скриптах задана схема `agro`.

## Быстрый запуск

Требуется Python 3.12+ или Docker. Создать `.env` по `.env.example`; заполнить `TOKEN_SECRET` случайной строкой длиной от 32 символов и пароли нужных демонстрационных ролей. Не коммитить `.env`.

```powershell
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:TOKEN_SECRET = "задайте-свой-секрет-длиной-не-меньше-32-символов"
$env:DEMO_PASSWORD_OPERATOR = "задайте-пароль-локально"
$env:DEMO_PASSWORD_AGRONOMIST = "задайте-другой-пароль-локально"
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

При запуске через Docker заполнить `.env`, затем `docker compose up --build`. Swagger: http://127.0.0.1:8000/docs, состояние: http://127.0.0.1:8000/health. Логин — название роли (`operator`, `agronomist`, `engineer`, `admin`), пароль из соответствующей переменной `DEMO_PASSWORD_*`. Это отдельные демонстрационные учётные записи, не PostgreSQL-пользователи.

Для показа заполненного dashboard перед запуском установите `DEMO_SEED=1` в окружении или `.env` при запуске через Docker. Появятся два учебных поля, три рейса, четыре наблюдения, поручение и два обхода на дату среза `2026-08-31`. Без этой настройки хранилище остаётся пустым, кроме одного поля и дрона. Данные сбрасываются при перезапуске; пути `demo/*.tif` служат метаданными и не указывают на настоящие снимки. При запуске `uvicorn` напрямую файл `.env` сам не загружается: в PowerShell задайте `$env:DEMO_SEED = "1"` перед командой запуска.

## Frontend Саши и FastAPI

В папке frontend/ подключена новая версия интерфейса Саши. Основные разделы обращаются к backend через /api/v1. Подключены карточки, история поручений, формы создания рейсов, снимков, наблюдений, поручений и обходов, смена статуса и отдельное устранение проблемы. Фильтр типа проблемы на странице «Проблемы» использует `GET /issues?issue_type=...`. Новые экраны анализа NDVI, карты поля, сравнения снимков и проверки мероприятий работают с реальными маршрутами при `APP_MODE=postgres` после миграции `009`; отдельный тестовый режим включается только через `VITE_FEATURES_MOCK_MODE=true`.

Полная инструкция для двух терминалов, проверки реального входа и переключения на PostgreSQL: [Запуск frontend + FastAPI](docs/RUN_FULL_STACK.md). Для frontend нужны Node.js и npm: из папки frontend/ выполните npm.cmd ci и npm.cmd run dev. Backend разрешает запросы из локального Vite на http://localhost:5173 и http://127.0.0.1:5173.

## Проверка

```powershell
python -m unittest discover -s backend/tests -p test_analytics.py
python -m pytest backend/tests -q
```

Вторая команда требует установленных зависимостей. SQL в `database/analytics/required.sql` и `extended.sql` рассчитан на согласованную схему Димы, **проверен на PostgreSQL 19 в воспроизведённой среде Димы**. После подключения БД запускать `psql -v ON_ERROR_STOP=1 -f database/analytics/required.sql` и аналогично `extended.sql`, проверить результаты на исходных данных. `Q04`, `Q15`, `Q18` используют демонстрационную дату, её нужно заменить на нужную.

## Передача команде

- Саше: [контракт](docs/api_contract.md), Swagger, роли и учебное поле для UI. Внешние файлы TIF отсутствуют: `file_path` является метаданными.
- Диме: [стыковка](docs/integration.md). API не пишет DDL и не меняет таблицы.
- Для защиты: [сценарий](docs/demo.md), показать SQL-проверку после интеграции.

## Ограничения текущей версии

Режим `demo` остаётся в памяти и сбрасывается при перезапуске. В режиме `postgres` данные сохраняются в БД; приложение не реконструирует историю статусов до импорта, если её не было в CSV. SQL-запросы `database/analytics/` надо выполнить на PostgreSQL 19 отдельно. Рекомендации требуют подтверждения специалистом; реальные снимки TIF отсутствуют в исходном архиве.
## Быстрый запуск на подготовленной Windows-машине

Нужны PostgreSQL 19 с базой `agrodrone_real` на порту 5433, Python и Node.js 26. Исходные CSV должны быть импортированы, миграции — применены. Первоначальная настройка БД описана ниже и в `docs/POSTGRES_API_HANDOFF.md`.

Учётные записи локальной демонстрации:

| Назначение | Логин | Пароль |
|---|---|---|
| Подключение backend к PostgreSQL | `agro_api_service` | `\password agro_api_service` |
| Интерфейс: оператор | `api_operator` | `\password agro_api_service` |
| Интерфейс: агроном | `api_agronomist` | `\password agro_api_service` |

Пароль администратора PostgreSQL `postgres` задаётся владельцем компьютера и в проект не включён. Эти демонстрационные пароли необходимо заменить перед размещением приложения на доступном другим людям сервере.

Из корня проекта один раз установите зависимости Python:

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
~~~

Если база уже подготовлена, откройте **первый PowerShell** в корне проекта и запустите backend:

~~~powershell
$env:APP_MODE = "postgres"
$env:DATABASE_URL = "host=127.0.0.1 port=5433 dbname=agrodrone_real user=agro_api_service"
$env:PGPASSWORD = '\password agro_api_service'
$env:TOKEN_SECRET = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
~~~

Откройте **второй PowerShell** в `frontend/`:

~~~powershell
fnm exec --using=v26.13.1 npm.cmd ci
fnm exec --using=v26.13.1 npm.cmd run dev -- --host 127.0.0.1
~~~

Откройте http://127.0.0.1:5173/ и войдите оператором или агрономом из таблицы выше. Проверка backend: http://127.0.0.1:8000/health — ответ должен содержать `"mode":"postgres"` и `"database":"connected"`.

Если Vite сообщает `Found another Vite dev process`, закройте прежний терминал Vite и повторите запуск. Если прежний процесс уже завершён, а блокировка осталась, добавьте к команде запуска `--bypass-lock`.

Для новой базы сначала выполните миграции и импорт четырёх CSV по `docs/POSTGRES_API_HANDOFF.md`, затем создайте сервисную роль и пользователей приложения по инструкции в этом README. Указанные логины не появляются автоматически после одного только `git clone`.

### История результатов, доказательства и редактор границы

В окне NDVI доступна постраничная **История анализов**. Кнопка «Открыть» выбирает
конкретный сохранённый расчёт: отображаются его каналы RED/NIR, порог, версия
алгоритма, дата, автор, зоны или причина ошибки. Повторный запуск тех же параметров
открывает сохранённый результат. В разделе сравнения снимков **История сравнений**
показывает также неудачные задания. Карточка содержит параметры обоих исходных
анализов и фактические пороги сравнения из сохранённых метрик.

В закрытом поручении агроном выбирает **подходящее доказательство** из списка.
API фильтрует записи по полю и времени закрытия: наблюдения должны быть сняты после
закрытия; обходы и доказательства для импортированных поручений без точного времени
закрытия — со следующего дня UTC. Затем можно выбрать совместимое завершённое
сравнение. Смена источника сбрасывает предыдущий выбор сравнения. Проверки БД
действуют и при прямом обращении к API.

На карте поля нажмите **Редактировать границу на карте**. Щелчок добавляет вершину,
перетаскивание или стрелки меняют её положение; доступны удаление вершины,
отмена правки и отмена всего редактирования. Внутренние контуры существующего
полигона сохраняются и могут редактироваться отдельно. Сохранение замыкает контур
и отправляет его на серверную проверку геометрии. При ошибке черновик остаётся.
Это координатная карта WGS 84 с контурами снимков, без спутниковой подложки и
внешних картографических сервисов. Если координат ещё нет, укажите долготу и
широту центра участка. Оператор может просматривать карту; изменять границу
могут агроном и администратор.

Схема БД для этих функций не меняется, достаточно ранее применённых миграций
001–009. Обновляйте frontend и backend вместе. Новые GET-методы:

- `/api/v1/fields/{field_id}/changes` — постраничная история сравнений;
- `/api/v1/tasks/{task_id}/verification-sources?kind=observation|inspection` — доказательства;
- `/api/v1/tasks/{task_id}/verification-comparisons?kind=...&source_id=...` — совместимые сравнения.

Все списки принимают `limit` (1–100) и `offset`.

`cd frontend && npm run test:features` запускает Chromium и временный Vite на
порту 5187. Перед первым запуском нужны `npm ci` и `npx playwright install chromium`.
Тот же сценарий запускается в GitHub Actions: повторное открытие результатов,
пагинация истории, смена доказательства, повторное сохранение, права интерфейса,
рисование/перемещение/отмена границы и повторная попытка после ошибки.
Браузерные проверки используют настоящие компоненты с контролируемыми ответами API;
реальная фильтрация, права, сохранение и миграции отдельно проверяются
`backend/tests/test_feature_workflow_postgres.py` на изолированном PostgreSQL.

Если анализ или сравнение завершились технической ошибкой (`failed`), повторите
запуск с теми же параметрами после устранения причины. Сервер возвращает существующее
задание в очередь, очищает ошибку и время завершения; ID сохраняется. Параллельные
запросы сериализуются блокировкой записи, а обработчик атомарно забирает queued-задание.
Готовые результаты (`completed`) используются повторно без пересчёта; `unsupported`
и `not_comparable` требуют исправления исходных данных или параметров, а не
автоматического повторения. Схема БД не меняется.

API границ проверяет тип каждого кольца и точки до обработки геометрии: `null`,
числа вместо массивов, логические значения вместо координат и некорректная
сложность возвращают 422. Пустой источник границы также отклоняется валидацией.
