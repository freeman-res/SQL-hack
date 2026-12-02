# Запуск AgroDrone: frontend + FastAPI

Фронтенд Саши находится в `frontend/`, backend — в `backend/`. Интерфейс запрашивает данные через `http://127.0.0.1:8000/api/v1`. PostgreSQL используется только backend; браузеру не нужны реквизиты БД.

Команды ниже выполняются в PowerShell. Каждый сервер запускайте в отдельном терминале и оставляйте его открытым.

## 1. Быстрый просмотр интерфейса без backend

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack\frontend"
npm.cmd ci
npm.cmd run dev
```

Откройте адрес Vite (обычно `http://localhost:5173`). На экране входа выберите демонстрационный просмотр. Он показывает примеры из `frontend/src/mocks/api_responses_v1.json` и **не проверяет подключение к API или PostgreSQL**. Если `npm.cmd` не найден, откройте терминал, где установлен Node.js, или выполните `fnm use 26.13.1`.

## 2. Проверка интерфейса вместе с backend без PostgreSQL

Терминал 1, из корня проекта:

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack"
$env:APP_MODE = "demo"
$env:DEMO_SEED = "1"
$env:TOKEN_SECRET = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
$env:DEMO_PASSWORD_OPERATOR = [System.Net.NetworkCredential]::new("", (Read-Host "Придумайте временный пароль для operator" -AsSecureString)).Password
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Терминал 2:

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack\frontend"
npm.cmd ci
npm.cmd run dev
```

Откройте `http://127.0.0.1:8000/health` и убедитесь, что ответ сообщает `mode: demo`. Затем откройте `http://localhost:5173`, введите логин `operator` и придуманный пароль. **Не нажимайте демонстрационный просмотр**: он обходит HTTP API. Проверьте разделы «Обзор», «Поля» (список, карточка, NDVI и события) и «Поручения». Запросы этих экранов должны проходить в Network браузера на `/api/v1` со статусом 200. Обновите страницу: текущая сессия хранится только в памяти, поэтому потребуется войти снова.

## 3. Проверка на исходных CSV в PostgreSQL

База `agrodrone_real` уже должна содержать исходные данные. На своей машине сначала примените миграцию API и создайте сервисный LOGIN и пользователей приложения по [инструкции Димы](POSTGRES_API_HANDOFF.md). Если эти учётные записи уже созданы, повторно создавать их не нужно.

После этого запустите backend в терминале 1:

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack"
$env:APP_MODE = "postgres"
$env:DEMO_SEED = "0"
$env:DATABASE_URL = "host=127.0.0.1 port=5433 dbname=agrodrone_real user=agro_api_service"
$env:PGPASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Пароль agro_api_service" -AsSecureString)).Password
$env:TOKEN_SECRET = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Если PostgreSQL слушает другой порт, измените `port=5433`. Тот же `TOKEN_SECRET` нужно сохранять при перезапуске для действующих токенов. В другом терминале проверьте API:

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack"
& .\.venv\Scripts\python.exe backend\scripts\check_postgres_api.py --base-url http://127.0.0.1:8000 --login api_operator
```

Запустите фронтенд командой из терминала 2 раздела выше. Войдите под `api_operator` и его паролем, **без демонстрационного просмотра**. В `/health` ожидается `mode: postgres`, а в обзоре — данные импортированного набора (18 полей, 252 рейса, 1920 наблюдений). Проверьте список полей, детали и поручения; при обновлении страницы войдите снова. Swagger доступен по `http://127.0.0.1:8000/docs`.

## Проверки исходников

```powershell
cd "$env:USERPROFILE\Desktop\SQL-hack"
& .\.venv\Scripts\python.exe -m pytest --confcutdir=. backend\tests db\tests\test_source_csv.py -q
cd frontend
npm.cmd run build
npm.cmd run lint
```

Интеграционные тесты PostgreSQL намеренно пропускаются без переменных, разрешающих запись в проверочную базу. Инструкция для их отдельного запуска находится в [POSTGRES_API_HANDOFF.md](POSTGRES_API_HANDOFF.md).

Через HTTP подключены все разделы, карточки поручений и рейсов, формы записи и история. Оператор создаёт рейсы, снимки и наблюдения; агроном создаёт поручения и обходы, меняет статусы и отдельно подтверждает устранение проблем. Подробный сценарий — в [IMPLEMENTED_RU.md](../IMPLEMENTED_RU.md). `file_path` в данных — метаданные снимка, а не адрес файла изображения, который API раздаёт браузеру.
