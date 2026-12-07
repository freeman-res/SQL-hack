# AgroDrone Intelligence

Решение кейса мониторинга сельскохозяйственных полей: PostgreSQL хранит рейсы БПЛА, снимки, наблюдения, проблемы, поручения и наземные проверки; FastAPI предоставляет API, React — рабочее место оператора и агронома.

**Для жюри:** [разбор всех показанных критериев](docs/submission/CRITERIA_RU.md), [порядок демонстрации и сдачи](docs/submission/SUBMISSION_RU.md), [результаты проверок](docs/submission/VERIFICATION_RU.md).

## Модель и архитектура

[Полная ER-диаграмма (SVG)](db/docs/er_diagram.svg) · [редактируемый DOT](db/docs/er_diagram.dot) · [краткая Mermaid-схема](db/docs/er_overview.mmd) · [словарь полей и ограничений](db/docs/data_dictionary.md) · [нормализация и допущения](db/docs/normalization.md).

```mermaid
flowchart LR
    CSV[4 исходных CSV] --> ETL[Python ETL: проверка и транзакционный импорт]
    ETL --> PG[(PostgreSQL: agro / staging / agro_meta)]
    UI[React + Vite] --> API[FastAPI: аутентификация и права]
    API --> PG
    API --> Files[Постоянный каталог загруженных GeoTIFF]
    Files --> NDVI[Расчёт NDVI и сравнение]
    NDVI --> PG
    SQL[SQL-аналитика Q01–Q20] --> PG
```

Оператор регистрирует рейсы, снимки и наблюдения. Агроном назначает поручения, меняет их статус, отдельно закрывает проблему и фиксирует проверку результата. Инженер и администратор имеют дополнительные права; точный контракт — в [документации API](docs/API_ANALYSIS_MAP_WORKFLOW.md) и [контракте БД](db/docs/backend_contract.md).

Закрытие поручения **не означает устранение проблемы**. История переходов и аудит сохраняются. Импортированные состояния помечены `import_snapshot`: неизвестные исторические переходы не выдумываются.

В PostgreSQL также сохраняются границы полей, версии анализа NDVI, зоны, сравнения и доказательства выполнения. Интерфейс позволяет выбирать результат из истории, видеть его параметры, выбирать подходящие доказательства из списков и редактировать границу на координатной карте.

## Состав и исходные данные

| Путь | Содержимое |
|---|---|
| `db/database/` | Миграции 001–009, представления, роли, SQL-установщик, SQL-тесты |
| `db/etl/`, `db/data/raw/` | Загрузчик, карта преобразований, четыре исходных CSV |
| `database/analytics/` | 20 SQL-запросов: фильтры, JOIN, агрегаты, риски |
| `backend/` | FastAPI, PostgreSQL-хранилище, авторизация, обработка растра, тесты |
| `frontend/` | React/TypeScript, формы, карта, истории, браузерные проверки |
| `db/docs/`, `docs/submission/` | ER, словарь, обоснование модели, материалы сдачи |
| `.github/workflows/` | Автоматическая проверка backend, SQL и frontend |

После импорта в пустую БД: **3 хозяйства, 18 полей, 252 рейса, 960 снимков, 1920 наблюдений, 611 проблем, 410 поручений, 216 обходов**. Подробные контрольные числа: [expected.source.json](db/etl/expected.source.json). Повтор того же импорта возвращает `skipped`. Исходные CSV не изменялись.

## Запуск с нуля: PostgreSQL и приложение

Проверяемая конфигурация: Python 3.12, PostgreSQL 19; CI также использует PostgreSQL 17.7. Для frontend используйте Node.js 22.12+ (CI — ветка 22), npm и зависимости из lock-файла. Нужен `psql`; PostgreSQL может находиться на другом сервере. Ниже выбран пример `127.0.0.1:5432`, база `agrodrone`; подставьте свои адрес, порт и имя.

### 1. Зависимости и новая база

Команды ниже выполняются из корня проекта в Bash. Виртуальное окружение должно оставаться активным.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres
read -rsp 'Пароль администратора PostgreSQL: ' PGPASSWORD; echo
export PGPASSWORD
createdb agrodrone
export PGDATABASE=agrodrone
export DATABASE_URL="host=$PGHOST port=$PGPORT dbname=$PGDATABASE user=$PGUSER"
python db/scripts/migrate.py
```

`createdb` нужен только для новой базы. На существующей установке выполните миграции, не пересоздавая БД. Мигратор проверяет SHA-256 применённых файлов; изменения схемы добавляются новой миграцией. Альтернатива установки без Python: `psql -v ON_ERROR_STOP=1 -f db/database/install.sql`.

### 2. Загрузка исходного набора

```bash
cd db
mkdir -p reports
python -m etl.load --raw-dir data/raw --mapping etl/mapping.source.json --expected etl/expected.source.json --report reports/source-import.json
cd ..
psql -v ON_ERROR_STOP=1 -f db/database/tests/check_integrity.sql
psql -v ON_ERROR_STOP=1 -f database/analytics/required.sql
psql -v ON_ERROR_STOP=1 -f database/analytics/extended.sql
```

В проверке целостности все `violations` должны быть равны нулю. Импортируйте оригинальные CSV в пустую бизнес-схему; не смешивайте их с `db/tests/fixtures`. Контрольные количества проверяются до фиксации транзакции. При ошибке бизнес-данные откатываются.

### 3. Отдельные учётные записи

Пока используется административное подключение:

```bash
python db/scripts/create_login.py agro_api_service admin
psql -c 'SELECT full_name FROM agro.agronomists ORDER BY full_name;'
python backend/scripts/create_app_user.py api_operator operator
python backend/scripts/create_app_user.py api_agronomist agronomist --agronomist 'ФИО ИЗ РЕЗУЛЬТАТА ЗАПРОСА'
```

Скрипты интерактивно спрашивают новые пароли. `agro_api_service` — PostgreSQL LOGIN без superuser с ролью `agro_admin`; `api_operator` и `api_agronomist` — отдельные пользователи приложения. Для агронома нужно фактическое ФИО из импортированного справочника. Эти команды создают пользователей один раз; повторное создание существующего логина вызовет ошибку уникальности. Готовых паролей в проекте нет.

### 4. Backend

В том же терминале переключитесь с администратора на сервисный LOGIN:

```bash
export APP_MODE=postgres
export PGUSER=agro_api_service
export DATABASE_URL="host=$PGHOST port=$PGPORT dbname=$PGDATABASE user=$PGUSER"
read -rsp 'Пароль agro_api_service: ' PGPASSWORD; echo
export PGPASSWORD
export TOKEN_SECRET="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
export IMAGE_UPLOAD_DIR="$PWD/runtime/uploads"
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Для постоянной установки сохраняйте один секрет вне Git: его смена аннулирует ранее выданные токены. Сохраняйте БД и `IMAGE_UPLOAD_DIR` при переносе сервера. Прямой запуск `uvicorn` сам не читает `.env`.

Откройте `http://127.0.0.1:8000/health`: ожидается `mode: postgres`, `database: connected`, `writes: enabled`. Swagger: `http://127.0.0.1:8000/docs`. При ошибке подключения приложение не подменяет PostgreSQL demo-данными.

### 5. Frontend

Во втором терминале:

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev -- --host 127.0.0.1
```

Откройте `http://127.0.0.1:5173`, войдите созданным пользователем приложения. В `frontend/.env` оставьте `VITE_FEATURES_MOCK_MODE=false`; `VITE_API_BASE_URL` должен указывать на ваш API с суффиксом `/api/v1`. Для исходного набора используйте дату среза **2026-08-31**. Для размещения на другом сервере настройте адрес API и разрешённые origins, а frontend соберите `npm run build`.

### Windows и Docker

[Пошаговые эквиваленты PowerShell](docs/submission/WINDOWS_RU.md). Запуск БД через Docker описан в [db/README.md](db/README.md): этот Compose содержит PostgreSQL 17.7 и ETL, но не полный frontend+backend. Корневой Compose запускает API и сам по себе не разворачивает весь комплект. Выберите один способ установки БД, затем создайте пользователей и запустите приложение по шагам выше.

## Проверки

```bash
python -m pytest backend/tests db/tests/test_source_csv.py -q
cd frontend
npm ci
npm run build
npm run lint
npx playwright install chromium
npm run test:features
```

Тесты с реальной БД запускаются отдельно. **Следующие три базы должны быть отдельными тестовыми базами с именами, заканчивающимися `_test`: тесты пересоздают схемы.** Используется администратор, пароль через `PGPASSWORD`.

```bash
export TEST_DATABASE_URL='host=127.0.0.1 port=5432 dbname=agrodrone_test user=postgres'
python db/database/tests/test_database.py
export FEATURE_ADMIN_URL='host=127.0.0.1 port=5432 dbname=agro_feature_ci_test user=postgres'
export UPGRADE_ADMIN_URL='host=127.0.0.1 port=5432 dbname=agro_upgrade_ci_test user=postgres'
python -m pytest backend/tests/test_feature_workflow_postgres.py -q
```

Вернитесь в корень проекта перед Python-командами и заранее создайте эти базы через `createdb`. Полный порядок также зафиксирован в [.github/workflows/verify.yml](.github/workflows/verify.yml). Браузерные тесты проверяют настоящие компоненты с контролируемыми API-ответами; интеграционные тесты отдельно проверяют реальную PostgreSQL, права, миграции, запись и аудит. Это разные уровни проверки, а не утверждение о полном сквозном тестировании браузера с БД.

SQL-демонстрация INSERT/UPDATE/DELETE: `psql -v ON_ERROR_STOP=1 -f db/database/tests/demo.sql`. Она выполняется на заполненной БД и завершается `ROLLBACK`. Связанные бизнес-записи защищены FK; поручения отменяются сменой статуса.

## Ограничения и честная демонстрация

- Исходные CSV содержат метаданные и пути, **но не GeoTIFF, координаты и границы**. Реальный расчёт требует загруженного геопривязанного растра с RED/NIR и корректной калибровкой. RGB/JPG не превращаются в NDVI. Интеграционные тесты создают синтетический GeoTIFF, что не подтверждает агрономическую точность на реальных снимках.
- Карта — координатный редактор WGS 84 с контурами, без спутниковой подложки. Пустое поле требует ввода центра или достоверной исходной геометрии.
- Рекомендации и пороги учебные; решение принимает специалист. Сравнение средних NDVI без пространственной привязки не доказывает изменения одного участка.
- CSV не позволяют восстановить точную историю до импорта. Один текущий вид культуры на поле и идентификация сотрудников по ФИО — допущения этого набора.
- `APP_MODE=demo` — отдельное непостоянное хранилище для знакомства с UI. Для сдачи и проверки сохранения используйте `postgres`.
- Технически упавший расчёт `failed` можно повторить с теми же параметрами: ID сохраняется. Завершённый результат переиспользуется; `unsupported`/`not_comparable` требуют исправления входных данных.

Исторические отчёты в `docs/` описывают предыдущие этапы; актуальная точка входа для сдачи — этот README и `docs/submission/`.
