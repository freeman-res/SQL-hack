# Запуск в PowerShell с PostgreSQL

Нужны PostgreSQL 19 (либо доступ к серверу PostgreSQL), Python 3.12 и Node.js 22.12+. Команды выполняются из распакованного корня `SQL-hack`. Здесь показана новая база; существующую не пересоздавайте. Если PostgreSQL находится на другом сервере, измените адрес и порт. Docker не обязателен.

## Установка и импорт

```powershell
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
# При необходимости измените версию/путь PostgreSQL:
$env:Path = "C:\Program Files\PostgreSQL\19\bin;" + $env:Path
$env:PGHOST = "127.0.0.1"
$env:PGPORT = "5432"
$env:PGUSER = "postgres"
$env:PGPASSWORD = (Get-Credential -UserName postgres -Message "Пароль администратора PostgreSQL").GetNetworkCredential().Password
createdb agrodrone
$env:PGDATABASE = "agrodrone"
$env:DATABASE_URL = "host=$env:PGHOST port=$env:PGPORT dbname=$env:PGDATABASE user=$env:PGUSER"
& .\.venv\Scripts\python.exe db\scripts\migrate.py
cd db
New-Item -ItemType Directory -Force reports | Out-Null
& ..\.venv\Scripts\python.exe -m etl.load --raw-dir data/raw --mapping etl/mapping.source.json --expected etl/expected.source.json --report reports/source-import.json
cd ..
psql -v ON_ERROR_STOP=1 -f db\database\tests\check_integrity.sql
psql -v ON_ERROR_STOP=1 -f database\analytics\required.sql
psql -v ON_ERROR_STOP=1 -f database\analytics\extended.sql
```

Проверяйте код завершения каждой команды (`$LASTEXITCODE`): ноль означает успех. Не продолжайте после ошибки. Числа после импорта: 252 рейса, 960 снимков, 1920 наблюдений, 410 поручений, 216 обходов. Повтор загрузки того же набора должен дать `skipped`.

## Пользователи

```powershell
& .\.venv\Scripts\python.exe db\scripts\create_login.py agro_api_service admin
psql -c "SELECT full_name FROM agro.agronomists ORDER BY full_name;"
& .\.venv\Scripts\python.exe backend\scripts\create_app_user.py api_operator operator
& .\.venv\Scripts\python.exe backend\scripts\create_app_user.py api_agronomist agronomist --agronomist "ФИО ИЗ ЗАПРОСА"
```

Каждый скрипт спросит новый пароль дважды; ФИО замените действительным. Пароли пользователя приложения и PostgreSQL — разные реквизиты. Команда psql `\password` меняет пароль, она **не является значением пароля**. Повторное создание уже существующих пользователей не требуется.

## API — первый терминал

```powershell
$env:APP_MODE = "postgres"
$env:PGUSER = "agro_api_service"
$env:DATABASE_URL = "host=$env:PGHOST port=$env:PGPORT dbname=$env:PGDATABASE user=$env:PGUSER"
$env:PGPASSWORD = (Get-Credential -UserName agro_api_service -Message "Пароль сервисной роли").GetNetworkCredential().Password
$env:TOKEN_SECRET = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
$env:IMAGE_UPLOAD_DIR = Join-Path (Get-Location) "runtime\uploads"
& .\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

В новом терминале заново задайте также PGHOST/PGPORT/PGDATABASE: переменные не переносятся между окнами. Для постоянной установки сохраняйте один TOKEN_SECRET вне Git и постоянный каталог загрузок.

Проверьте `http://127.0.0.1:8000/health`: `mode: postgres`, `database: connected`, `writes: enabled`.

## Frontend — второй терминал

Из корня проекта:

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev -- --host 127.0.0.1
```

Если `.env` уже настроен, не перезаписывайте его. Откройте `http://127.0.0.1:5173`, войдите созданным `api_operator` или `api_agronomist`. Режим `VITE_FEATURES_MOCK_MODE` должен оставаться `false`. Остановка сервера — Ctrl+C; PostgreSQL сохраняет данные.

Эти PowerShell-команды проверены по используемым скриптам; фактический прогон комплекта перед сдачей выполнен на Linux, не на Windows.
