# AgroDrone — часть №2: PostgreSQL и ETL

Миграции `schema/008_analysis_workflow.sql` и `schema/009_geo_provenance_audit.sql` добавляют границы полей, геопривязку снимков, версии анализа NDVI, зоны, сравнения и фактические проверки поручений. Миграция `schema/010_sql_actor_and_verification_updates.sql` привязывает автора SQL-операции к прямому подключению агронома и проверяет обновления подтверждений. Исходные CSV и миграции `001–009` остаются прежними. [Словарь данных](docs/data_dictionary.md), [полная ER-схема](docs/er_diagram.dot) и [контракт новых маршрутов](../docs/API_ANALYSIS_MAP_WORKFLOW.md) соответствуют расширенной схеме. Обновление существующей установки: `python scripts/migrate.py` или `psql -v ON_ERROR_STOP=1 -f database/upgrade_api.sql` с административным подключением.

Реализация задания Димы: схема PostgreSQL (Compose/CI — 17.7, проверка сдачи — 19), миграции, ETL, роли, ограничения, история, аудит, представления, ER, тесты и инструкции.

**Статус исходных данных в объединённом проекте:** четыре оригинальных CSV уже скопированы без изменений в `data/raw/`; готовая карта — `etl/mapping.source.json`. Рейсы, фрагменты, поручения и обходы сопоставлены по исходным ссылкам и проверены тестом `tests/test_source_csv.py`. Это проверка файлов, а не результат загрузки в PostgreSQL: импорт необходимо выполнить отдельно. `tests/fixtures/` содержит только синтетические тестовые данные.

После установки Docker из этой папки запусти `docker compose up --build -d db init`, затем `docker compose --profile source run --build --rm source`. Результат импорта будет в `reports/source-import.json`. Повтори последнюю команду: ожидаемый статус `skipped`. Не запускай профиль `test` с синтетическими данными в эту же БД. Для чистого импорта нужна пустая база.

## Быстрый запуск через Docker

В терминале открой эту папку. Нужны Docker и Compose.

```bash
cp .env.example .env
```

Укажи свой `POSTGRES_PASSWORD` в `.env`, затем:

```bash
./scripts/start.sh
docker compose logs init
```

`start.sh` запускает стандартный `docker compose up --build -d`. В комплекте нет привязки к сетевым настройкам компьютера подготовки.

`db` запускает PostgreSQL 17.7 на `127.0.0.1:55432`; `init` применяет схему и завершается с кодом 0. Версия образа PostgreSQL закреплена digest. Это DB-комплект: backend и frontend в него не входят. Успешный `init` означает готовность схемы, а не импорт оригинального архива.

Для демонстрационного наполнения **пустой учебной базы**:

```bash
docker compose --profile test run --rm fixture
```

Результат: 3 рейса, 3 снимка, 6 наблюдений, 5 проблем, 4 поручения, 2 обхода. Повтор той же команды вернёт `status: skipped`.

Для SQL-консоли:

```bash
docker compose exec db psql -U postgres -d agrodrone
```

Бизнес-таблицы находятся в схеме `agro`. Например:

```sql
SELECT * FROM agro.v_task_context;
SELECT * FROM agro.v_observation_context;
```

Остановка без удаления данных: `docker compose down`. Том данных сохраняется.

## Локальный запуск и SQL-only

Нужны Python 3.12+ и доступ к PostgreSQL 17. Рекомендуется виртуальное окружение:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Задай реквизиты через переменные окружения. Пароль вводится скрыто:

```bash
export PGHOST=127.0.0.1 PGPORT=55432 PGDATABASE=agrodrone PGUSER=postgres
read -rsp 'Пароль PostgreSQL: ' PGPASSWORD; echo
export PGPASSWORD
export DATABASE_URL=''
python scripts/migrate.py
```

Пустой `DATABASE_URL` означает стандартные переменные libpq `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`. Вместо них можно задать полноценный DSN в `DATABASE_URL`.

Чисто SQL-установка схемы, без Python:

```bash
psql -v ON_ERROR_STOP=1 -f database/install.sql
```

SQL- и Python-установщики используют один журнал миграций с SHA-256. Повторное применение безопасно. Изменённый уже применённый файл вызывает ошибку: дальнейшие изменения добавляй новой миграцией. После добавления миграции обнови SQL-установщик: `python scripts/build_sql_installer.py`.

Для ETL нужен Python: исходные CSV не соответствуют напрямую нормализованным таблицам. SQL-only означает доступность схемы, запросов и демонстрации через psql без API, а не обещание полноценной загрузки raw CSV одним COPY.

## Демонстрация без backend

```bash
python -m etl.load --raw-dir tests/fixtures --mapping tests/fixtures/mapping.json --expected tests/fixtures/expected.json --report reports/synthetic-import.json
psql -v ON_ERROR_STOP=1 -f database/tests/check_integrity.sql
psql -v ON_ERROR_STOP=1 -f database/tests/demo.sql
```

`demo.sql` создаёт поручение, начинает и закрывает его, показывает историю и отдельно состояние проблемы, демонстрирует удаление новой несвязанной тестовой записи. В конце выполняется ROLLBACK, демонстрационные изменения не сохраняются.

## Настоящий архив в объединённом проекте

1. Четыре оригинальных CSV уже лежат без редактирования в `data/raw/`.
2. Выполни `python scripts/profile_csv.py data/raw > reports/source-profile.json` (сначала создай `reports/`).
3. Карта реальных заголовков, статусов и пяти аномалий уже заполнена в `etl/mapping.source.json`. Шаблон сохранён как справочный файл.
4. Сверь поля с `docs/etl.md`. Шаблон специально неполный и не позволяет незаметно импортировать guessed-значения.
5. Используй отдельную пустую БД для оригинальных данных, без синтетических записей. Примени схему.
6. Запусти:

```bash
python -m etl.load --raw-dir data/raw --mapping etl/mapping.source.json --expected etl/expected.source.json --report reports/source-import.json
```

Проверка ожидаемых количеств выполняется внутри транзакции. При несовпадении бизнес-данные откатываются; причина сохраняется в `agro.import_batches` и JSON-отчёте.

В состав ключа импорта входят SHA-256 всех четырёх файлов и карты преобразований. Повтор успешного набора ничего не перезаписывает. Несовпадение существующих значимых данных — ошибка с файлом и строкой.

## Автоматические тесты

**Тесты пересоздают схемы в выбранной тестовой БД.** Для защиты её имя должно заканчиваться на `_test`. Не указывай рабочую БД.

```bash
createdb agrodrone_test
export TEST_DATABASE_URL='host=127.0.0.1 port=55432 dbname=agrodrone_test user=postgres'
python database/tests/test_database.py
```

Пароль подхватывается из `PGPASSWORD`. Указанная административная учётная запись нужна только для установки и проверки ролей. Тесты проверяют SQLSTATE, положительные сценарии, реальное подключение ограниченного оператора, повторный импорт, сохранность данных после ошибки и конкурентное добавление снимка/отмену рейса.

Результаты проверки итоговой версии: [протокол испытаний](../docs/submission/VERIFICATION_RU.md). Старый файл `docs/test-results.txt` относится к ранней стадии разработки.

## Отдельные роли подключения

Администратор может создать четыре DB LOGIN без сохранения паролей в файлы:

```bash
python scripts/create_login.py agro_demo_admin admin
python scripts/create_login.py agro_demo_agronomist agronomist
python scripts/create_login.py agro_demo_engineer engineer
python scripts/create_login.py agro_demo_operator operator
```

Скрипт каждый раз запрашивает пароль скрыто. Это учётные записи PostgreSQL; учётные записи интерфейса в `agro.users` создаёт backend. Отдельный importer создаётся аналогично с ролью `importer`, API эта роль не выдаётся.

## Что передать Егору

- `database/` и `etl/`; рабочие примеры в `database/tests/demo.sql`.
- `docs/backend_contract.md`: сигнатуры функций, семантика представлений, роли, ошибки и UTC.
- `docs/data_dictionary.md` и `docs/er_diagram.dot`.
- Администратор применяет миграции отдельно; API подключается без superuser, без `agro_owner` и без `agro_importer`.
- При подключении к общему Compose сервис API должен ждать успешного импорта оригинальных данных; одного успешного `init` недостаточно.

Q01–Q20 и риск-рейтинг остаются частью Егора (`database/analytics/`). Здесь предоставлены представления и индексы для этих запросов.

## Состав

| Путь | Назначение |
|---|---|
| `database/schema/` | Таблицы, триггеры, функции, индексы |
| `database/views/` | Контекст наблюдения и поручения |
| `database/roles/` | GRANT/REVOKE |
| `database/install.sql` | Установка через psql |
| `database/tests/` | Интеграционные тесты, SQL-демонстрация, EXPLAIN |
| `etl/` | Импорт, шаблон сопоставления, ожидаемые количества |
| `tests/fixtures/` | Только синтетические данные для тестов |
| `scripts/` | Миграции, профилирование CSV, экспорт модели, создание login-роли |
| `docs/` | ER, словарь, правила, нормализация, интеграция, отчёт |
| `docs/source/` | Копии исходной архитектуры и ТЗ №2 |

Пароли, `.env`, виртуальное окружение и локальные подключения в комплект не включены.

[Происхождение геоданных, ограничения и проверки миграции 009](docs/analysis_009.md).
