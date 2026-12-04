# Backend и интеграция снимков — контракт и проверка

## Хранение и миграция

Файлы для локального демо хранятся в `IMAGE_UPLOAD_DIR` (по умолчанию
`runtime/uploads`). При переносе сервера каталог и резервную копию БД необходимо
сохранять вместе. `file_path` в PostgreSQL содержит относительный управляемый
путь `uploads/<flight_id>/<sha256>.<jpg|png|tif>`. Исходное имя файла никогда
не используется в пути и доступно отдельно как `original_name`.

Миграция `db/database/schema/007_image_upload_metadata.sql` добавляет nullable
`original_name`, `size_bytes`, `content_type`, `sha256`, `uploaded_at`.
Все пять полей обязательны вместе только для новых загрузок. У прежних CSV
и записей JSON поля `NULL`; повторный импорт не нужен. Внешний ключ рейса,
уникальный путь, ограничения типа, размера и хэша сохраняются в БД.

Из корня проекта применить с правами администратора PostgreSQL:

```powershell
$env:DATABASE_URL = 'host=127.0.0.1 port=5433 dbname=agrodrone_real user=postgres'
$env:PGPASSWORD = (Get-Credential -UserName postgres -Message 'Пароль PostgreSQL').GetNetworkCredential().Password
python db/scripts/migrate.py
```

Альтернатива при установленном `psql`:

```powershell
& 'C:\Program Files\PostgreSQL\19\bin\psql.exe' -h 127.0.0.1 -p 5433 -U postgres -d agrodrone_real -v ON_ERROR_STOP=1 -f db/database/upgrade_api.sql
```

Оба установщика фиксируют SHA-256 миграций и повторно их не применяют.
`db/database/install.sql` генерируется для чистой установки. Сервисный LOGIN
API не должен иметь прав владельца схемы или superuser; миграцию запускает
администратор, затем сервис подключается под ограниченной ролью.

## Контракт для Саши

`POST /api/v1/flights/{flight_id}/images/upload`: Bearer operator/admin,
`multipart/form-data` с `file` и `captured_at` (ISO 8601 с часовым поясом).
Допустимы JPG/JPEG, PNG, TIF/TIFF до 25 МиБ; проверяются расширение и
сигнатура файла. Успех — 201 с полями `id`, `flight_id`, `file_path`,
`captured_at`, `archive_folder`, `original_name`, `size_bytes`, `content_type`,
`sha256`, `uploaded_at`, `download_url`, `observation_count`.

Файл записывается по безопасному серверному имени, затем запись БД создаётся
в транзакции. При ошибке вставки файл убирается. Повтор того же содержимого
для одного рейса даёт 409 `duplicate_image`. Ошибки: 401 без входа,
403 чужая роль, 404 неизвестный рейс, 409 отменённый рейс или дубликат,
413 превышение размера, 415 неверное содержимое/формат, 422 неверное время
или имя файла. Ошибки приходят как `{code,message,details}`.

`GET /api/v1/images/{id}/file` требует Bearer и выдаёт байты по ID;
клиент получает их через `fetch` и Blob. JPG/PNG можно показать в браузере,
TIFF предлагается скачать. Записи из CSV и прежний JSON-маршрут
`POST /api/v1/flights/{id}/images` сохраняются: у них поля загрузки `null`,
`download_url: null`. Для списков и остальных параметров см.
[контракт фронтенда](SASHA_API_2026-12-03.md).

## Срез аналитики

`as_of=YYYY-MM-DD` означает конец дня в UTC. Вылеты и наблюдения появляются
после фактического рейса, задача — после создания, её статус восстанавливается
по `task_status_history`; проблема, закрытая после среза, ещё считается
открытой. Это правило применяется к dashboard, рискам и рекомендациям.
Для импортированных задач известен только снимок на 31.08.2026;
статусы до этой даты восстановить невозможно. Текущий статус не заменяет
неизвестную доимпортную историю.

## Проверки на отдельной базе

CI (`.github/workflows/verify.yml`) запускает Python-тесты, синтетические SQL
тесты на PostgreSQL 17, `npm ci`, сборку и lint. Для полноценной приёмки
на **отдельной копии** базы с исходными CSV сначала применить миграции и
завести тестовые operator/agronomist и отдельную сервисную роль по
[инструкции](POSTGRES_API_HANDOFF.md), затем запустить:

```powershell
$env:PG_INTEGRATION_ALLOW_WRITES = '1'
$adminPassword = (Get-Credential -UserName postgres).GetNetworkCredential().Password
$servicePassword = (Get-Credential -UserName agro_api_service).GetNetworkCredential().Password
$env:PG_INTEGRATION_ADMIN_DSN = "host=127.0.0.1 port=5433 dbname=agrodrone_test user=postgres password=$adminPassword"
$env:PG_INTEGRATION_SERVICE_DSN = "host=127.0.0.1 port=5433 dbname=agrodrone_test user=agro_api_service password=$servicePassword"
$env:PG_INTEGRATION_OPERATOR_PASSWORD = (Get-Credential -UserName api_operator).GetNetworkCredential().Password
$env:PG_INTEGRATION_AGRONOMIST_PASSWORD = (Get-Credential -UserName api_agronomist).GetNetworkCredential().Password
$env:TOKEN_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
python -m pytest backend/tests/test_postgres_integration.py -q
```

Интеграционный тест загрузки проверяет байты, метаданные PostgreSQL,
наблюдение, поручение, историю статуса и два среза dashboard. Тесты создают
новые записи и удаляют только сохранённые ими ID. Не запускать их на рабочей
базе. В локальном изолированном PostgreSQL 19 выполнены две SQL-проверки:
чистая установка с повторным обновлением (найдены все пять полей) и
обновление ранее установленной схемы с архивным снимком (количество снимков
до и после `1 → 1`). Скрипт `db/database/tests/image_upload_metadata.sql`
проверил новую запись, отказ на частичные/недопустимые метаданные и дубликат.
Восемь модульных тестов аналитики прошли. Полный прогон FastAPI на копии БД
пока не выполнен: в текущем Python отсутствуют `fastapi` и `psycopg`.
