# Сверка ТЗ и реализации — 04.12.2026

Источник: `02_ТЗ_Дима_PostgreSQL.docx`, `03_ТЗ_Егор_Backend_Analytics.docx`, `04_ТЗ_Саша_Frontend.docx`, `docs/api_contract.md`, `docs/integration.md`, `docs/SASHA_API_2026-12-03.md` и документы в `db/docs/`.

| Блок | Реализация | Где проверять |
| --- | --- | --- |
| PostgreSQL, ETL, роли, миграции, Q01–Q20 | Схема, импорт и запросы уже находятся в `db/` и `database/analytics/required.sql`, `extended.sql`. | Итоги проверки — `docs/submission/VERIFICATION_RU.md`; на целевой базе повторить после настройки доступа. |
| API и транзакционные записи | Сохранены маршруты полей, рейсов, снимков, наблюдений, проблем, поручений и обходов; чтение PostgreSQL через ограниченный пул, изменение через транзакции. | `backend/app/main.py`, `backend/app/pg_store.py`, `backend/app/db.py`. |
| AgroRisk | Пять весов 30/25/20/15/10, пропуски и покрытие; PostgreSQL считает факторы в параметризованном SQL с датой среза. Статус поручения берётся из истории, импортное состояние действует с 31.08.2026. | `database/analytics/field_risk.sql`, `backend/app/analytics.py`, `/api/v1/analytics/risks`. |
| Рекомендации и доказательства | Семь правил: высокий риск, старый рейс, пересъёмка, просрочка, проблема без активного поручения, водный стресс, повреждение листьев. Рекомендация требует подтверждения специалиста и не создаёт запись автоматически. | `backend/app/recommendations.py`, `/api/v1/recommendations`. |
| Сопоставление и «до/после» | Явная связь обхода с рейсом или кандидат в пределах трёх дней с пометкой; NDVI, доля проблем, качество наблюдений; ближайшие рейсы до и после закрытия поручения. Отсутствие повторного рейса явно показывается. | `/api/v1/analytics/comparison`, `/api/v1/analytics/before-after`, экран аналитики. |
| Работа Саши со снимками | Загрузка JPG/PNG/TIFF до 25 МБ через multipart, тип по сигнатуре, SHA-256, защищённое получение файла; просмотр JPG/PNG и скачивание TIFF в карточке рейса. | `backend/app/main.py`, `frontend/src/pages/operations/ImageUpload.tsx`, `ImageFile.tsx`. |
| Интерфейс | Фильтры хозяйства/культуры на сводке, карточки полей, история NDVI и событий, списки и карточки записей, фильтры NDVI/качества/типа проблемы и рекомендаций, сортировка рейсов, прямые ссылки и возврат назад, сравнение и «до/после». | `frontend/src/`; фильтры списков сохраняются в адресной строке. |

## Расширение API

- `GET /fields?farm_id=&crop_id=`; `GET /dashboard?as_of=&farm_id=&crop_id=`; `GET /analytics/risks?as_of=&field_id=&farm_id=&crop_id=`.
- `GET /flights?field_id=&status=&sort_by=started_at|code|id&sort_order=asc|desc` включает `image_count`.
- `GET /observations?field_id=&quality=&ndvi_min=&ndvi_max=`. Диапазон NDVI: от −1 до 1; минимум не больше максимума. Фильтр по типу проблемы расположен на вкладке «Проблемы» и передаётся в `GET /issues?issue_type=`. Старый параметр `issue_type` у `/observations` сохранён для совместимости.
- `GET /recommendations?as_of=&field_id=&rule=`. У каждой записи есть `evidence_ids`, `reason`, `action`, `requires_confirmation`.
- `GET /analytics/comparison?as_of=` возвращает `match_type=explicit|candidate|unmatched`, `days_apart`, `moisture_pct`, `assessment`, `flight_evidence`. Кандидат не выдаётся за явную связь.
- `GET /analytics/before-after?as_of=&field_id=` возвращает ID рейсов, временные интервалы и измерения до/после; отсутствие рейса представлено `null`.
- `POST /flights/{id}/images/upload`: `multipart/form-data` с полями `file`, `captured_at` (ISO 8601 с часовым поясом); `GET /images/{id}/file` требует Bearer. Для снимков, зарегистрированных только путём из прежнего архива, `download_url=null`.

## Проверки и ограничения

- Семь модульных проверок аналитики прошли; отдельно проверены компиляция Python и типы 49 файлов TypeScript. Новый SQL выполнился на изолированной PostgreSQL 19: пустая схема и транзакционный набор данных со всеми пятью факторами, результат 100 и покрытие 1.0, после чего изменения откатились.
- Полный `pytest`, сборка Vite и браузерные сценарии требуют установки зависимостей репозитория и запуска целевой базы с импортированными CSV. В текущей среде этих зависимостей нет; результаты таких прогонов пока не заявляются.
- Текущий интерфейс использует собственные загрузчики данных и навигацию через History API; отдельное внедрение TanStack Query, React Router и Recharts из ТЗ не подтверждено и должно проверяться при приёмке, если требуются именно эти библиотеки.
- SQL среза и экспортные запросы нужно повторить на целевой базе после ETL. Изолированная проверка не заменяет проверку настоящих 252 рейсов и 1920 наблюдений.

## Запуск проверки после установки зависимостей

```powershell
python -m pip install -r backend/requirements.txt
python -m pytest backend/tests -q
cd frontend
npm ci
npm run build
npm run lint
```

Данные и секреты остаются в `.env`; настоящие файлы снимков сохраняются в `runtime/uploads`. В `compose.yaml` каталог подключён как том, чтобы загрузки сохранялись между перезапусками контейнера.
