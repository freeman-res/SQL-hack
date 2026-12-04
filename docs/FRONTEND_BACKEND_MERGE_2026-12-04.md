# Интеграция интерфейса и API

Интерфейс из ветки `refactor/frontend-structure` перенесён в рабочий проект с backend из `main` и локальными изменениями Егора. Архив Саши совпадает с этой веткой по frontend. Файлы backend и схемы из архива не перезаписывались: они отстают от миграций `006` и `007` в рабочем проекте.

В `Сопоставлении` поиск по имени или коду поля отправляет `field_query`, выбор типа связи — `match_type`. Обе настройки применяются сервером до пагинации. В карточке рейса загрузка отправляет файл через `POST /api/v1/flights/{id}/images/upload`, просмотр получает `GET /api/v1/images/{id}/file`, удаление вызывает `DELETE /api/v1/images/{id}`. Удаление снимка с наблюдениями возвращает 409 и показывает сообщение в интерфейсе. Исходное имя файла приходит из `original_name`.

## Зависимости и проверка

В PowerShell из корня проекта:

```powershell
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
& .\.venv\Scripts\python.exe -m pytest backend\tests -q
cd frontend
& 'C:\Users\user\AppData\Roaming\fnm\node-versions\v26.13.1\installation\npm.cmd' ci
& 'C:\Users\user\AppData\Roaming\fnm\node-versions\v26.13.1\installation\npm.cmd' run build
& 'C:\Users\user\AppData\Roaming\fnm\node-versions\v26.13.1\installation\npm.cmd' run lint
```

Для PostgreSQL установите миграции из `db/database/upgrade_api.sql` на существующую БД перед проверкой загрузки. `APP_MODE=demo` не требует PostgreSQL; запись данных в этом режиме временная. Подробности миграции и загрузки: `EGOR_BACKEND_INTEGRATION_2026-12-04.md`.
