# API четырёх функций AgroDrone

Режим: `APP_MODE=postgres`, после применения всех миграций по `010_sql_actor_and_verification_updates.sql`. Все маршруты требуют `Authorization: Bearer <token>`; ошибки имеют форму `{"code":"...","message":"...","details":{}}`. В demo-режиме ответ `409 feature_unavailable`. Данные расчётов, границы и проверки сохраняются в PostgreSQL, прозрачный PNG хранится в защищённом каталоге загрузок.

## Права и основное правило

| Операция | Роль |
|---|---|
| Создать анализ и подтвердить зону | operator или admin; оператор может анализировать только загруженный им файл (`uploaded_by`) |
| Установить границу, создать сравнение, запросить предложение, подтвердить проверку | agronomist или admin |
| Просмотреть карту, статусы, результат, preview и историю проверок | любой авторизованный пользователь |

`POST /tasks` уже создаёт поручение по подтверждённым проблемам; предложение ничего не записывает. `PATCH /issues/{id}/resolve` остаётся отдельным решением агронома. Закрытие поручения не закрывает проблему.

## 1. Анализ

`POST /api/v1/images/55/analysis` с телом `{"red_band":1,"nir_band":2,"threshold":0.35}` возвращает `{"id":7,"image_id":55,"status":"queued","error_code":null}`. Повтор с тем же файлом, версией алгоритма и параметрами возвращает **тот же ID**. `GET /api/v1/images/55/analysis?limit=20&offset=0` возвращает страницу по убыванию ID:

```json
{"items":[{"id":7,"image_id":55,"field_id":2,"status":"completed",
  "metrics":{"valid_pixels":900,"valid_fraction":1,"mean_ndvi":0,
             "low_pixels":900,"threshold":0.35,"pixel_area_ha":0.01,
             "area_method":"projected_crs_affine","algorithm_version":"ndvi-v1"},
  "zones":[{"id":12,"zone_code":"LOW-1","geometry":{"type":"Polygon","coordinates":[[[39,55],[39.01,55],[39.01,55.01],[39,55.01],[39,55]]]},
            "pixel_count":900,"area_ha":9,"mean_ndvi":0}],
  "preview_url":"/api/v1/images/55/analysis/7/preview"}],
 "total":1,"limit":20,"offset":0}
```

Числа в примере условные; координаты в ответе получаются из геопривязки конкретного TIFF. Пока задача `queued/processing`, `metrics` и `zones` отсутствуют. `unsupported` содержит `error_code` (`red_nir_geotiff_required`, `red_nir_metadata_missing`, `reflectance_metadata_missing`, `geotiff_crs_or_bands_missing`, `sha256_mismatch` и др.); `failed` содержит `processing_error`. Для архивного пути без загруженного файла возвращается `{"image_id":55,"status":"unsupported","reason":"managed_upload_missing"}`. `GET /api/v1/images/55/analysis/7/preview` требует токен и отдаёт `image/png`, массив пикселей в JSON не отправляется.

Рассчитывается `(NIR-RED)/(NIR+RED)` для конечных неотрицательных значений отражательной способности с учётом TIFF scale/offset; nodata, маска и нулевой знаменатель исключаются. Требуются описания каналов RED и NIR, тег `radiometry=reflectance`, CRS и ненулевая трансформация. Файл до 25 МиБ, до 4 млн пикселей, до 128 зон; одновременно работает не более одного задания на процесс. Контуры возвращаются в WGS 84 `[долгота,широта]`. Площадь = число пикселей × модуль детерминанта аффинного преобразования × коэффициент единиц CRS² / 10000; только для проекционной CRS. Для географической CRS площадь `null` с явным `area_method`. Порог выделяет зоны и не является диагнозом болезни растений.

`POST /api/v1/observations/from-analysis`:

```json
{"analysis_id":7,"zone_id":12,"fragment_code":"Z-12","issue_types":["water_stress"],"control_priority":"check"}
```

Ответ `201 {"id":99,"analysis_id":7,"zone_id":12,"image_id":55}`. Создание наблюдения и проблем происходит одной транзакцией; одна зона подтверждается один раз, проверяются совпадение снимка и роль загрузившего оператора.

## 2. Карта

`PUT /api/v1/fields/2/boundary` принимает `{"geometry":{"type":"Polygon","coordinates":[[[39,55],[40,55],[40,56],[39,56],[39,55]]]},"source":"survey"}`. Требуются WGS 84, замкнутые кольца, координаты в допустимых диапазонах, без самопересечений, не более 32 колец и 5000 вершин в кольце. `GET /api/v1/fields/2/map?limit=100&offset=0` возвращает `field_id`, `boundary`, `items`, `total`, `limit`, `offset`. Элемент имеет `kind: image|observation`, `id`, `field_id`, `geometry`, `date`, `flight_id`, `image_id`, `observation_id`, `reason`. Для CSV-записи без координат: `"geometry":null,"reason":"coordinates_unavailable"`. Контур снимка выводится из CRS и трансформации загруженного GeoTIFF.

## 3. Сравнение двух растров

`GET /api/v1/fields/2/image-pairs?limit=50&offset=0` показывает пары обработанных снимков с разных дат и `reason` для отсутствующей геометрии, несовместимых каналов/калибровок или непересечения. `POST /api/v1/fields/2/changes` с `{"before_image_id":55,"after_image_id":88}` возвращает `{"id":3,"status":"queued"}` либо `{"status":"not_comparable","reason":"analysis_not_completed"}`. `GET /api/v1/fields/2/changes/3` возвращает статус и после вычисления:

```json
{"id":3,"field_id":2,"before_analysis_id":7,"after_analysis_id":9,
 "algorithm_version":"ndvi-v1","status":"completed","reason":null,
 "metrics":{"overlap_fraction":1,"valid_pixels":900,"min_overlap":0.6,
 "min_valid_pixels":20,"mean_before":0,"mean_after":0.5,"delta_ndvi":0.5,
 "change_threshold":0.1,"improved_area_ha":9,"worsened_area_ha":0,
 "zones":[{"zone_code":"IMPROVED-1","geometry":{"type":"Polygon","coordinates":[[[39,55],[39.01,55],[39.01,55.01],[39,55.01],[39,55]]]},"pixel_count":900,"area_ha":9,"mean_ndvi":0}]}}
```

Снимок `after` приводится к CRS/сетке `before` билинейной интерполяцией; сравниваются только пересекающиеся допустимые пиксели. `coverage_before` и `coverage_after` показывают долю пригодной площади каждого снимка, `overlap_fraction` — меньшую из двух долей. Пара с покрытием менее `ANALYSIS_MIN_OVERLAP` (0.6) или числом пригодных пикселей ниже `ANALYSIS_MIN_VALID_PIXELS` (20) получает `not_comparable` с причиной. Порог изменения `ANALYSIS_CHANGE_THRESHOLD` (0.1). Калибровки и номера каналов должны совпадать. Это сравнение конкретных файлов; прежний `/analytics/before-after` продолжает сравнивать записи и вылеты.

## 4. Проблема → действие → результат

`GET /api/v1/issues/14/task-suggestion` возвращает:

```json
{"issue_id":14,"field_id":2,"active_task_id":null,
 "suggestion":{"rule":"water_stress","reason":"Низкий NDVI и признаки водного стресса",
               "action":"Измерить влажность почвы","priority":"high",
               "evidence_ids":[14],"requires_confirmation":true}}
```

При существующем активном поручении: `active_task_id` заполнен, `suggestion:null`. Принятие — обычный `POST /api/v1/tasks` с `issue_ids` и редактируемыми `action`, `priority`, `due_date`.

После закрытия задачи `POST /api/v1/tasks/31/verifications` принимает ровно один источник:

```json
{"observation_id":99,"inspection_id":null,"comparison_id":3,
 "outcome":"improved","note":"Повторный облёт после мероприятия"}
```

Ответ `201` содержит `id`, `task_id`, `author_id`, `evidence_at`, `recorded_at`, `outcome`. `GET /api/v1/tasks/31/verifications?limit=50&offset=0` возвращает страницу всей истории. Источник должен быть с того же поля и позже фактического `closed_at`; для старой задачи без точного времени — после дня `closed_on`. Для наземного обхода принимается дата следующего дня. Неизменные/ухудшившиеся результаты сохраняются, проблема остаётся открытой до явного `/issues/{id}/resolve`.

## Ошибки и запуск

`401 unauthorized` — нет/недействительный токен; `403 forbidden` — чужой файл или роль; `404 not_found` — отсутствует ID; `409 conflict` — повторное подтверждение, несовместимое поле или проверка до закрытия; `422 validation_error` — неверный GeoJSON, каналы, тип проблемы либо тело запроса. Для неверного TIFF/пары обработка завершается типизированным `unsupported/not_comparable`, причина видна через GET.

Миграции: из каталога `db` выполнить `python scripts/migrate.py` с административным `DATABASE_URL`, либо из корня `psql -v ON_ERROR_STOP=1 -f db/database/install.sql`. Мигратор применяет отсутствующие версии по `010` включительно; уже применённые миграции не перезаписываются. Затем запустить backend с `APP_MODE=postgres`, `DATABASE_URL` сервисного несуперпользователя и `TOKEN_SECRET`. При запуске оставшиеся `processing` возвращаются в очередь и повторяются; совпадающие параметры и SHA-256 не создают новую строку. Рабочие файлы хранятся в `IMAGE_UPLOAD_DIR` и не включаются в Git.
