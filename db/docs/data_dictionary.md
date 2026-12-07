# Словарь данных

Сформирован из работающей схемы PostgreSQL. Схемы `agro` — бизнес-данные, `staging` — исходные строки.

Общие правила: суррогатные ID — identity; составные ключи и общие PK/FK указаны отдельно; правила удаления — в определениях ограничений; timestamps — timestamptz, даты — date. Внешние коды и пути не заменяются внутренними ID в источнике.

## agro.action_tasks

Поручения; автор из agronomists. Исполнитель может быть неизвестен.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `('APP-'::text || lpad((nextval('agro.task_code_seq'::regclass))::text, 8, '0'::text))` |
| `field_id` | `bigint` | нет | FK | `—` |
| `created_by` | `bigint` | нет | FK | `—` |
| `assignee_id` | `bigint` | да | FK | `—` |
| `action` | `text` | нет | — | `—` |
| `priority` | `text` | нет | — | `—` |
| `created_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `due_date` | `date` | нет | — | `—` |
| `status` | `text` | нет | — | `'assigned'::text` |
| `closed_on` | `date` | да | — | `—` |
| `result` | `text` | да | — | `—` |
| `source_batch_id` | `bigint` | да | FK | `—` |
| `closed_at` | `timestamp with time zone` | да | — | `—` |

Ограничения:

- `action_tasks_action_check`: `CHECK ((btrim(action) <> ''::text))`.
- `action_tasks_check`: `CHECK ((due_date >= ((created_at AT TIME ZONE 'UTC'::text))::date))`.
- `action_tasks_check1`: `CHECK (((closed_on IS NULL) OR (closed_on >= ((created_at AT TIME ZONE 'UTC'::text))::date)))`.
- `action_tasks_check2`: `CHECK ((((status = 'closed'::text) AND (closed_on IS NOT NULL)) OR ((status <> 'closed'::text) AND (closed_on IS NULL))))`.
- `action_tasks_priority_check`: `CHECK ((priority = ANY (ARRAY['normal'::text, 'high'::text])))`.
- `action_tasks_status_check`: `CHECK ((status = ANY (ARRAY['assigned'::text, 'in_progress'::text, 'closed'::text, 'cancelled'::text])))`.
- `action_tasks_assignee_id_fkey`: `FOREIGN KEY (assignee_id) REFERENCES agro.agronomists(id) ON DELETE RESTRICT`.
- `action_tasks_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES agro.agronomists(id) ON DELETE RESTRICT`.
- `action_tasks_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `action_tasks_source_batch_id_fkey`: `FOREIGN KEY (source_batch_id) REFERENCES agro.import_batches(id) ON DELETE RESTRICT`.
- `action_tasks_action_not_null`: `NOT NULL action`.
- `action_tasks_code_not_null`: `NOT NULL code`.
- `action_tasks_created_at_not_null`: `NOT NULL created_at`.
- `action_tasks_created_by_not_null`: `NOT NULL created_by`.
- `action_tasks_due_date_not_null`: `NOT NULL due_date`.
- `action_tasks_field_id_not_null`: `NOT NULL field_id`.
- `action_tasks_id_not_null`: `NOT NULL id`.
- `action_tasks_priority_not_null`: `NOT NULL priority`.
- `action_tasks_status_not_null`: `NOT NULL status`.
- `action_tasks_pkey`: `PRIMARY KEY (id)`.
- `action_tasks_code_key`: `UNIQUE (code)`.

## agro.agronomists

Агрономы: авторы поручений и участники наземных обходов.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `full_name` | `text` | нет | UQ | `—` |

Ограничения:

- `agronomists_full_name_not_null`: `NOT NULL full_name`.
- `agronomists_id_not_null`: `NOT NULL id`.
- `agronomists_pkey`: `PRIMARY KEY (id)`.
- `agronomists_full_name_key`: `UNIQUE (full_name)`.

## agro.analysis_zones

Вычисленные зоны ниже порога; подтверждение в observations происходит отдельно.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK, UQ | `IDENTITY ALWAYS` |
| `analysis_id` | `bigint` | нет | FK, FK, UQ, UQ | `—` |
| `field_id` | `bigint` | нет | FK, FK | `—` |
| `zone_code` | `text` | нет | UQ | `—` |
| `geometry` | `jsonb` | да | — | `—` |
| `area_ha` | `numeric(12,4)` | да | — | `—` |
| `mean_ndvi` | `numeric(6,4)` | нет | — | `—` |
| `pixel_count` | `integer` | нет | — | `—` |
| `source` | `text` | нет | — | `'ndvi-v1'::text` |
| `created_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `created_by` | `bigint` | да | FK | `—` |

Ограничения:

- `analysis_zones_area_ha_check`: `CHECK ((area_ha > (0)::numeric))`.
- `analysis_zones_mean_ndvi_check`: `CHECK (((mean_ndvi >= ('-1'::integer)::numeric) AND (mean_ndvi <= (1)::numeric)))`.
- `analysis_zones_pixel_count_check`: `CHECK ((pixel_count > 0))`.
- `analysis_zones_source_check`: `CHECK ((btrim(source) <> ''::text))`.
- `analysis_zones_zone_code_check`: `CHECK ((btrim(zone_code) <> ''::text))`.
- `zone_geojson_type`: `CHECK (((geometry IS NULL) OR COALESCE((((geometry ->> 'type'::text) = ANY (ARRAY['Polygon'::text, 'MultiPolygon'::text])) AND (jsonb_typeof((geometry -> 'coordinates'::text)) = 'array'::text)), false)))`.
- `analysis_zones_analysis_id_field_id_fkey`: `FOREIGN KEY (analysis_id, field_id) REFERENCES agro.image_analysis(id, field_id)`.
- `analysis_zones_analysis_id_fkey`: `FOREIGN KEY (analysis_id) REFERENCES agro.image_analysis(id) ON DELETE RESTRICT`.
- `analysis_zones_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `analysis_zones_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `analysis_zones_analysis_id_not_null`: `NOT NULL analysis_id`.
- `analysis_zones_created_at_not_null`: `NOT NULL created_at`.
- `analysis_zones_field_id_not_null`: `NOT NULL field_id`.
- `analysis_zones_id_not_null`: `NOT NULL id`.
- `analysis_zones_mean_ndvi_not_null`: `NOT NULL mean_ndvi`.
- `analysis_zones_pixel_count_not_null`: `NOT NULL pixel_count`.
- `analysis_zones_source_not_null`: `NOT NULL source`.
- `analysis_zones_zone_code_not_null`: `NOT NULL zone_code`.
- `analysis_zones_pkey`: `PRIMARY KEY (id)`.
- `analysis_zones_analysis_id_zone_code_key`: `UNIQUE (analysis_id, zone_code)`.
- `analysis_zones_id_analysis_id_key`: `UNIQUE (id, analysis_id)`.

## agro.audit_log

Аудит изменений заданий, проблем, осмотров, геоданных, анализов, зон, сравнений и подтверждений. Пароли в аудит не попадают.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `actor_id` | `bigint` | да | FK | `—` |
| `occurred_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `db_user` | `text` | нет | — | `—` |
| `operation` | `text` | нет | — | `—` |
| `object_table` | `text` | нет | — | `—` |
| `object_id` | `bigint` | нет | — | `—` |
| `old_data` | `jsonb` | да | — | `—` |
| `new_data` | `jsonb` | да | — | `—` |
| `batch_id` | `bigint` | да | FK | `—` |

Ограничения:

- `audit_log_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `audit_log_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES agro.import_batches(id) ON DELETE RESTRICT`.
- `audit_log_db_user_not_null`: `NOT NULL db_user`.
- `audit_log_id_not_null`: `NOT NULL id`.
- `audit_log_object_id_not_null`: `NOT NULL object_id`.
- `audit_log_object_table_not_null`: `NOT NULL object_table`.
- `audit_log_occurred_at_not_null`: `NOT NULL occurred_at`.
- `audit_log_operation_not_null`: `NOT NULL operation`.
- `audit_log_pkey`: `PRIMARY KEY (id)`.

## agro.crops

Культуры. Одна текущая культура на поле в рамках набора.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `name` | `text` | нет | UQ | `—` |

Ограничения:

- `crops_name_check`: `CHECK ((btrim(name) <> ''::text))`.
- `crops_id_not_null`: `NOT NULL id`.
- `crops_name_not_null`: `NOT NULL name`.
- `crops_pkey`: `PRIMARY KEY (id)`.
- `crops_name_key`: `UNIQUE (name)`.

## agro.drones

БПЛА: бортовой код и название модели.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `name` | `text` | нет | — | `—` |

Ограничения:

- `drones_code_not_null`: `NOT NULL code`.
- `drones_id_not_null`: `NOT NULL id`.
- `drones_name_not_null`: `NOT NULL name`.
- `drones_pkey`: `PRIMARY KEY (id)`.
- `drones_code_key`: `UNIQUE (code)`.

## agro.farms

Хозяйства из источника.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `name` | `text` | нет | UQ | `—` |

Ограничения:

- `farms_name_check`: `CHECK ((btrim(name) <> ''::text))`.
- `farms_id_not_null`: `NOT NULL id`.
- `farms_name_not_null`: `NOT NULL name`.
- `farms_pkey`: `PRIMARY KEY (id)`.
- `farms_name_key`: `UNIQUE (name)`.

## agro.field_boundaries

Подтверждённая граница поля в GeoJSON WGS 84 и источник координат.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `field_id` | `bigint` | нет | FK, PK | `—` |
| `geometry` | `jsonb` | нет | — | `—` |
| `source` | `text` | нет | — | `—` |
| `updated_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `confirmed_by` | `bigint` | да | FK | `—` |

Ограничения:

- `boundary_geojson_type`: `CHECK (COALESCE((((geometry ->> 'type'::text) = ANY (ARRAY['Polygon'::text, 'MultiPolygon'::text])) AND (jsonb_typeof((geometry -> 'coordinates'::text)) = 'array'::text)), false))`.
- `field_boundaries_source_check`: `CHECK ((btrim(source) <> ''::text))`.
- `field_boundaries_confirmed_by_fkey`: `FOREIGN KEY (confirmed_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `field_boundaries_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `field_boundaries_field_id_not_null`: `NOT NULL field_id`.
- `field_boundaries_geometry_not_null`: `NOT NULL geometry`.
- `field_boundaries_source_not_null`: `NOT NULL source`.
- `field_boundaries_updated_at_not_null`: `NOT NULL updated_at`.
- `field_boundaries_pkey`: `PRIMARY KEY (field_id)`.

## agro.fields

Поля с кодом, площадью, хозяйством и культурой.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `name` | `text` | нет | UQ | `—` |
| `farm_id` | `bigint` | нет | FK, UQ | `—` |
| `crop_id` | `bigint` | нет | FK | `—` |
| `area_ha` | `numeric(10,2)` | нет | — | `—` |

Ограничения:

- `fields_area_ha_check`: `CHECK ((area_ha > (0)::numeric))`.
- `fields_crop_id_fkey`: `FOREIGN KEY (crop_id) REFERENCES agro.crops(id) ON DELETE RESTRICT`.
- `fields_farm_id_fkey`: `FOREIGN KEY (farm_id) REFERENCES agro.farms(id) ON DELETE RESTRICT`.
- `fields_area_ha_not_null`: `NOT NULL area_ha`.
- `fields_code_not_null`: `NOT NULL code`.
- `fields_crop_id_not_null`: `NOT NULL crop_id`.
- `fields_farm_id_not_null`: `NOT NULL farm_id`.
- `fields_id_not_null`: `NOT NULL id`.
- `fields_name_not_null`: `NOT NULL name`.
- `fields_pkey`: `PRIMARY KEY (id)`.
- `fields_code_key`: `UNIQUE (code)`.
- `fields_farm_id_name_key`: `UNIQUE (farm_id, name)`.

## agro.flights

Рейсы, включая отменённые. Исходное заявленное количество снимков хранится отдельно от фактического.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `field_id` | `bigint` | нет | FK | `—` |
| `drone_id` | `bigint` | нет | FK | `—` |
| `pilot_id` | `bigint` | нет | FK | `—` |
| `started_at` | `timestamp with time zone` | нет | — | `—` |
| `ended_at` | `timestamp with time zone` | да | — | `—` |
| `status` | `text` | нет | — | `—` |
| `route_code` | `text` | да | — | `—` |
| `shift` | `text` | да | — | `—` |
| `report_code` | `text` | да | — | `—` |
| `dispatcher_note` | `text` | да | — | `—` |
| `reported_image_count` | `integer` | да | — | `—` |

Ограничения:

- `flights_check`: `CHECK ((((status = 'completed'::text) AND (ended_at IS NOT NULL) AND (ended_at > started_at)) OR ((status = 'cancelled'::text) AND (ended_at IS NULL))))`.
- `flights_reported_image_count_check`: `CHECK ((reported_image_count >= 0))`.
- `flights_status_check`: `CHECK ((status = ANY (ARRAY['completed'::text, 'cancelled'::text])))`.
- `flights_drone_id_fkey`: `FOREIGN KEY (drone_id) REFERENCES agro.drones(id) ON DELETE RESTRICT`.
- `flights_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `flights_pilot_id_fkey`: `FOREIGN KEY (pilot_id) REFERENCES agro.pilots(id) ON DELETE RESTRICT`.
- `flights_code_not_null`: `NOT NULL code`.
- `flights_drone_id_not_null`: `NOT NULL drone_id`.
- `flights_field_id_not_null`: `NOT NULL field_id`.
- `flights_id_not_null`: `NOT NULL id`.
- `flights_pilot_id_not_null`: `NOT NULL pilot_id`.
- `flights_started_at_not_null`: `NOT NULL started_at`.
- `flights_status_not_null`: `NOT NULL status`.
- `flights_pkey`: `PRIMARY KEY (id)`.
- `flights_code_key`: `UNIQUE (code)`.

## agro.ground_inspections

Акты наземных обходов. Ссылка на рейс необязательна.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `field_id` | `bigint` | нет | FK | `—` |
| `flight_id` | `bigint` | да | FK | `—` |
| `agronomist_id` | `bigint` | нет | FK | `—` |
| `inspected_on` | `date` | нет | — | `—` |
| `growth_stage` | `text` | да | — | `—` |
| `moisture_pct` | `numeric(5,2)` | да | — | `—` |
| `assessment` | `text` | да | — | `—` |
| `recommendation` | `text` | да | — | `—` |

Ограничения:

- `ground_inspections_moisture_pct_check`: `CHECK (((moisture_pct >= (0)::numeric) AND (moisture_pct <= (100)::numeric)))`.
- `ground_inspections_agronomist_id_fkey`: `FOREIGN KEY (agronomist_id) REFERENCES agro.agronomists(id) ON DELETE RESTRICT`.
- `ground_inspections_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `ground_inspections_flight_id_fkey`: `FOREIGN KEY (flight_id) REFERENCES agro.flights(id) ON DELETE RESTRICT`.
- `ground_inspections_agronomist_id_not_null`: `NOT NULL agronomist_id`.
- `ground_inspections_code_not_null`: `NOT NULL code`.
- `ground_inspections_field_id_not_null`: `NOT NULL field_id`.
- `ground_inspections_id_not_null`: `NOT NULL id`.
- `ground_inspections_inspected_on_not_null`: `NOT NULL inspected_on`.
- `ground_inspections_pkey`: `PRIMARY KEY (id)`.
- `ground_inspections_code_key`: `UNIQUE (code)`.

## agro.image_analysis

Версионированный расчёт NDVI с параметрами, статусом и итоговыми метриками.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK, UQ | `IDENTITY ALWAYS` |
| `image_id` | `bigint` | нет | FK, UQ | `—` |
| `field_id` | `bigint` | нет | FK, UQ | `—` |
| `sha256` | `text` | нет | UQ | `—` |
| `algorithm_version` | `text` | нет | UQ | `—` |
| `parameters_hash` | `text` | нет | UQ | `—` |
| `red_band` | `smallint` | нет | — | `—` |
| `nir_band` | `smallint` | нет | — | `—` |
| `threshold` | `numeric(5,3)` | нет | — | `—` |
| `status` | `text` | нет | — | `'queued'::text` |
| `error_code` | `text` | да | — | `—` |
| `metrics` | `jsonb` | да | — | `—` |
| `preview_path` | `text` | да | — | `—` |
| `created_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `started_at` | `timestamp with time zone` | да | — | `—` |
| `finished_at` | `timestamp with time zone` | да | — | `—` |
| `requested_by` | `bigint` | да | FK | `—` |

Ограничения:

- `image_analysis_check`: `CHECK (((nir_band > 0) AND (nir_band <> red_band)))`.
- `image_analysis_check1`: `CHECK ((((status = 'completed'::text) AND (metrics IS NOT NULL) AND (finished_at IS NOT NULL)) OR ((status <> 'completed'::text) AND (metrics IS NULL))))`.
- `image_analysis_parameters_hash_check`: `CHECK ((parameters_hash ~ '^[0-9a-f]{64}$'::text))`.
- `image_analysis_red_band_check`: `CHECK ((red_band > 0))`.
- `image_analysis_sha256_check`: `CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))`.
- `image_analysis_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'processing'::text, 'completed'::text, 'failed'::text, 'unsupported'::text])))`.
- `image_analysis_threshold_check`: `CHECK (((threshold >= ('-1'::integer)::numeric) AND (threshold <= (1)::numeric)))`.
- `image_analysis_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `image_analysis_image_id_fkey`: `FOREIGN KEY (image_id) REFERENCES agro.image_records(id) ON DELETE RESTRICT`.
- `image_analysis_requested_by_fkey`: `FOREIGN KEY (requested_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `image_analysis_algorithm_version_not_null`: `NOT NULL algorithm_version`.
- `image_analysis_created_at_not_null`: `NOT NULL created_at`.
- `image_analysis_field_id_not_null`: `NOT NULL field_id`.
- `image_analysis_id_not_null`: `NOT NULL id`.
- `image_analysis_image_id_not_null`: `NOT NULL image_id`.
- `image_analysis_nir_band_not_null`: `NOT NULL nir_band`.
- `image_analysis_parameters_hash_not_null`: `NOT NULL parameters_hash`.
- `image_analysis_red_band_not_null`: `NOT NULL red_band`.
- `image_analysis_sha256_not_null`: `NOT NULL sha256`.
- `image_analysis_status_not_null`: `NOT NULL status`.
- `image_analysis_threshold_not_null`: `NOT NULL threshold`.
- `image_analysis_pkey`: `PRIMARY KEY (id)`.
- `image_analysis_id_field_id_key`: `UNIQUE (id, field_id)`.
- `image_analysis_image_id_sha256_algorithm_version_parameters_key`: `UNIQUE (image_id, sha256, algorithm_version, parameters_hash)`.

## agro.image_comparisons

Повторяемое сравнение двух обработанных снимков одного поля.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `field_id` | `bigint` | нет | FK | `—` |
| `before_analysis_id` | `bigint` | нет | FK, UQ | `—` |
| `after_analysis_id` | `bigint` | нет | FK, UQ | `—` |
| `algorithm_version` | `text` | нет | UQ | `—` |
| `parameters_hash` | `text` | нет | UQ | `—` |
| `status` | `text` | нет | — | `'queued'::text` |
| `reason` | `text` | да | — | `—` |
| `metrics` | `jsonb` | да | — | `—` |
| `created_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `finished_at` | `timestamp with time zone` | да | — | `—` |
| `requested_by` | `bigint` | да | FK | `—` |

Ограничения:

- `image_comparisons_check`: `CHECK ((before_analysis_id <> after_analysis_id))`.
- `image_comparisons_check1`: `CHECK ((((status = 'completed'::text) AND (metrics IS NOT NULL) AND (finished_at IS NOT NULL)) OR ((status <> 'completed'::text) AND (metrics IS NULL))))`.
- `image_comparisons_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'processing'::text, 'completed'::text, 'failed'::text, 'not_comparable'::text])))`.
- `image_comparisons_after_analysis_id_fkey`: `FOREIGN KEY (after_analysis_id) REFERENCES agro.image_analysis(id) ON DELETE RESTRICT`.
- `image_comparisons_before_analysis_id_fkey`: `FOREIGN KEY (before_analysis_id) REFERENCES agro.image_analysis(id) ON DELETE RESTRICT`.
- `image_comparisons_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `image_comparisons_requested_by_fkey`: `FOREIGN KEY (requested_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `image_comparisons_after_analysis_id_not_null`: `NOT NULL after_analysis_id`.
- `image_comparisons_algorithm_version_not_null`: `NOT NULL algorithm_version`.
- `image_comparisons_before_analysis_id_not_null`: `NOT NULL before_analysis_id`.
- `image_comparisons_created_at_not_null`: `NOT NULL created_at`.
- `image_comparisons_field_id_not_null`: `NOT NULL field_id`.
- `image_comparisons_id_not_null`: `NOT NULL id`.
- `image_comparisons_parameters_hash_not_null`: `NOT NULL parameters_hash`.
- `image_comparisons_status_not_null`: `NOT NULL status`.
- `image_comparisons_pkey`: `PRIMARY KEY (id)`.
- `image_comparisons_before_analysis_id_after_analysis_id_algo_key`: `UNIQUE (before_analysis_id, after_analysis_id, algorithm_version, parameters_hash)`.

## agro.image_footprints

Геометрия охвата конкретного снимка, полученная из CRS и трансформации растра.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `image_id` | `bigint` | нет | FK, PK, UQ | `—` |
| `field_id` | `bigint` | нет | FK, UQ | `—` |
| `geometry` | `jsonb` | нет | — | `—` |
| `source` | `text` | нет | — | `—` |
| `updated_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `created_by` | `bigint` | да | FK | `—` |

Ограничения:

- `footprint_geojson_type`: `CHECK (COALESCE((((geometry ->> 'type'::text) = ANY (ARRAY['Polygon'::text, 'MultiPolygon'::text])) AND (jsonb_typeof((geometry -> 'coordinates'::text)) = 'array'::text)), false))`.
- `image_footprints_source_check`: `CHECK ((btrim(source) <> ''::text))`.
- `image_footprints_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `image_footprints_field_id_fkey`: `FOREIGN KEY (field_id) REFERENCES agro.fields(id) ON DELETE RESTRICT`.
- `image_footprints_image_id_fkey`: `FOREIGN KEY (image_id) REFERENCES agro.image_records(id) ON DELETE RESTRICT`.
- `image_footprints_field_id_not_null`: `NOT NULL field_id`.
- `image_footprints_geometry_not_null`: `NOT NULL geometry`.
- `image_footprints_image_id_not_null`: `NOT NULL image_id`.
- `image_footprints_source_not_null`: `NOT NULL source`.
- `image_footprints_updated_at_not_null`: `NOT NULL updated_at`.
- `image_footprints_pkey`: `PRIMARY KEY (image_id)`.
- `image_footprints_image_id_field_id_key`: `UNIQUE (image_id, field_id)`.

## agro.image_records

Метаданные снимка. Самого TIF в комплекте нет.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `flight_id` | `bigint` | нет | FK | `—` |
| `file_path` | `text` | нет | UQ | `—` |
| `captured_at` | `timestamp with time zone` | нет | — | `—` |
| `archive_folder` | `text` | да | — | `—` |
| `original_name` | `text` | да | — | `—` |
| `size_bytes` | `bigint` | да | — | `—` |
| `content_type` | `text` | да | — | `—` |
| `sha256` | `text` | да | — | `—` |
| `uploaded_at` | `timestamp with time zone` | да | — | `—` |
| `uploaded_by` | `bigint` | да | FK | `—` |

Ограничения:

- `image_records_file_path_check`: `CHECK ((btrim(file_path) <> ''::text))`.
- `image_upload_metadata_complete`: `CHECK ((((original_name IS NULL) AND (size_bytes IS NULL) AND (content_type IS NULL) AND (sha256 IS NULL) AND (uploaded_at IS NULL)) OR ((original_name IS NOT NULL) AND (size_bytes IS NOT NULL) AND (content_type IS NOT NULL) AND (sha256 IS NOT NULL) AND (uploaded_at IS NOT NULL) AND ((length(original_name) >= 1) AND (length(original_name) <= 255)) AND (original_name !~ '[\\/]'::text) AND ((size_bytes >= 1) AND (size_bytes <= 26214400)) AND (content_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/tiff'::text])) AND (sha256 ~ '^[0-9a-f]{64}$'::text) AND (file_path ~ '^uploads/[0-9]+/[0-9a-f]{64}\.(jpg|png|tif)$'::text))))`.
- `image_records_flight_id_fkey`: `FOREIGN KEY (flight_id) REFERENCES agro.flights(id) ON DELETE RESTRICT`.
- `image_records_uploaded_by_fkey`: `FOREIGN KEY (uploaded_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `image_records_captured_at_not_null`: `NOT NULL captured_at`.
- `image_records_file_path_not_null`: `NOT NULL file_path`.
- `image_records_flight_id_not_null`: `NOT NULL flight_id`.
- `image_records_id_not_null`: `NOT NULL id`.
- `image_records_pkey`: `PRIMARY KEY (id)`.
- `image_records_file_path_key`: `UNIQUE (file_path)`.

## agro.import_batches

Журнал попыток импорта; ошибка сохраняется после отката бизнес-данных.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `checksum` | `text` | нет | — | `—` |
| `status` | `text` | нет | — | `—` |
| `started_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `finished_at` | `timestamp with time zone` | да | — | `—` |
| `files` | `jsonb` | нет | — | `—` |
| `counts` | `jsonb` | да | — | `—` |
| `error` | `jsonb` | да | — | `—` |

Ограничения:

- `import_batches_check`: `CHECK ((((status = 'running'::text) AND (finished_at IS NULL)) OR ((status <> 'running'::text) AND (finished_at IS NOT NULL))))`.
- `import_batches_checksum_check`: `CHECK ((length(checksum) = 64))`.
- `import_batches_status_check`: `CHECK ((status = ANY (ARRAY['running'::text, 'success'::text, 'failed'::text])))`.
- `import_batches_checksum_not_null`: `NOT NULL checksum`.
- `import_batches_files_not_null`: `NOT NULL files`.
- `import_batches_id_not_null`: `NOT NULL id`.
- `import_batches_started_at_not_null`: `NOT NULL started_at`.
- `import_batches_status_not_null`: `NOT NULL status`.
- `import_batches_pkey`: `PRIMARY KEY (id)`.

## agro.issue_types

Справочник типов аномалий. Норма сюда не входит.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `name` | `text` | нет | UQ | `—` |

Ограничения:

- `issue_types_code_not_null`: `NOT NULL code`.
- `issue_types_id_not_null`: `NOT NULL id`.
- `issue_types_name_not_null`: `NOT NULL name`.
- `issue_types_pkey`: `PRIMARY KEY (id)`.
- `issue_types_code_key`: `UNIQUE (code)`.
- `issue_types_name_key`: `UNIQUE (name)`.

## agro.observation_issues

Признаки проблемы у наблюдения. Разрешено несколько типов на одно наблюдение.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `observation_id` | `bigint` | нет | FK, UQ | `—` |
| `issue_type_id` | `bigint` | нет | FK, UQ | `—` |
| `status` | `text` | нет | — | `'open'::text` |
| `resolved_at` | `timestamp with time zone` | да | — | `—` |

Ограничения:

- `observation_issues_check`: `CHECK ((((status = 'open'::text) AND (resolved_at IS NULL)) OR ((status = 'resolved'::text) AND (resolved_at IS NOT NULL))))`.
- `observation_issues_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'resolved'::text])))`.
- `observation_issues_issue_type_id_fkey`: `FOREIGN KEY (issue_type_id) REFERENCES agro.issue_types(id) ON DELETE RESTRICT`.
- `observation_issues_observation_id_fkey`: `FOREIGN KEY (observation_id) REFERENCES agro.observations(id) ON DELETE RESTRICT`.
- `observation_issues_id_not_null`: `NOT NULL id`.
- `observation_issues_issue_type_id_not_null`: `NOT NULL issue_type_id`.
- `observation_issues_observation_id_not_null`: `NOT NULL observation_id`.
- `observation_issues_status_not_null`: `NOT NULL status`.
- `observation_issues_pkey`: `PRIMARY KEY (id)`.
- `observation_issues_observation_id_issue_type_id_key`: `UNIQUE (observation_id, issue_type_id)`.

## agro.observations

Фрагмент снимка, NDVI и качество именно этого фрагмента.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `image_id` | `bigint` | нет | FK, UQ | `—` |
| `fragment_code` | `text` | нет | UQ | `—` |
| `area_ha` | `numeric(10,2)` | да | — | `—` |
| `ndvi` | `numeric(5,3)` | да | — | `—` |
| `quality` | `text` | нет | — | `—` |
| `control_priority` | `text` | нет | — | `'none'::text` |
| `analysis_id` | `bigint` | да | FK, FK | `—` |
| `zone_id` | `bigint` | да | FK, UQ | `—` |
| `confirmed_by` | `bigint` | да | FK | `—` |

Ограничения:

- `observation_analysis_zone_pair`: `CHECK (((analysis_id IS NULL) = (zone_id IS NULL)))`.
- `observations_area_ha_check`: `CHECK ((area_ha > (0)::numeric))`.
- `observations_control_priority_check`: `CHECK ((control_priority = ANY (ARRAY['none'::text, 'check'::text, 'urgent'::text, 'resurvey'::text])))`.
- `observations_fragment_code_check`: `CHECK ((btrim(fragment_code) <> ''::text))`.
- `observations_ndvi_check`: `CHECK (((ndvi >= ('-1'::integer)::numeric) AND (ndvi <= (1)::numeric)))`.
- `observations_quality_check`: `CHECK ((quality = ANY (ARRAY['usable'::text, 'cloudy'::text, 'retake'::text])))`.
- `observation_analysis_fk`: `FOREIGN KEY (analysis_id) REFERENCES agro.image_analysis(id) ON DELETE RESTRICT`.
- `observation_zone_fk`: `FOREIGN KEY (zone_id, analysis_id) REFERENCES agro.analysis_zones(id, analysis_id) ON DELETE RESTRICT`.
- `observations_confirmed_by_fkey`: `FOREIGN KEY (confirmed_by) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `observations_image_id_fkey`: `FOREIGN KEY (image_id) REFERENCES agro.image_records(id) ON DELETE RESTRICT`.
- `observations_control_priority_not_null`: `NOT NULL control_priority`.
- `observations_fragment_code_not_null`: `NOT NULL fragment_code`.
- `observations_id_not_null`: `NOT NULL id`.
- `observations_image_id_not_null`: `NOT NULL image_id`.
- `observations_quality_not_null`: `NOT NULL quality`.
- `observations_pkey`: `PRIMARY KEY (id)`.
- `observation_zone_unique`: `UNIQUE (zone_id)`.
- `observations_image_id_fragment_code_key`: `UNIQUE (image_id, fragment_code)`.

## agro.pilots

Пилоты. ФИО используется как ключ только в пределах данного набора.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `full_name` | `text` | нет | UQ | `—` |

Ограничения:

- `pilots_full_name_not_null`: `NOT NULL full_name`.
- `pilots_id_not_null`: `NOT NULL id`.
- `pilots_pkey`: `PRIMARY KEY (id)`.
- `pilots_full_name_key`: `UNIQUE (full_name)`.

## agro.roles

Роли приложения, не роли PostgreSQL.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |

Ограничения:

- `roles_code_check`: `CHECK ((code = ANY (ARRAY['admin'::text, 'agronomist'::text, 'engineer'::text, 'operator'::text])))`.
- `roles_code_not_null`: `NOT NULL code`.
- `roles_id_not_null`: `NOT NULL id`.
- `roles_pkey`: `PRIMARY KEY (id)`.
- `roles_code_key`: `UNIQUE (code)`.

## agro.task_issues

M:N между поручениями и основаниями-проблемами.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `task_id` | `bigint` | нет | FK, PK | `—` |
| `issue_id` | `bigint` | нет | FK, PK | `—` |

Ограничения:

- `task_issues_issue_id_fkey`: `FOREIGN KEY (issue_id) REFERENCES agro.observation_issues(id) ON DELETE RESTRICT`.
- `task_issues_task_id_fkey`: `FOREIGN KEY (task_id) REFERENCES agro.action_tasks(id) ON DELETE RESTRICT`.
- `task_issues_issue_id_not_null`: `NOT NULL issue_id`.
- `task_issues_task_id_not_null`: `NOT NULL task_id`.
- `task_issues_pkey`: `PRIMARY KEY (task_id, issue_id)`.

## agro.task_status_history

История новых переходов; импортированные состояния явно отмечены import_snapshot.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `task_id` | `bigint` | нет | FK | `—` |
| `old_status` | `text` | да | — | `—` |
| `new_status` | `text` | нет | — | `—` |
| `changed_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `actor_id` | `bigint` | да | FK | `—` |
| `event_kind` | `text` | нет | — | `—` |
| `reason` | `text` | да | — | `—` |

Ограничения:

- `task_status_history_event_kind_check`: `CHECK ((event_kind = ANY (ARRAY['created'::text, 'transition'::text, 'import_snapshot'::text])))`.
- `task_status_history_new_status_check`: `CHECK ((new_status = ANY (ARRAY['assigned'::text, 'in_progress'::text, 'closed'::text, 'cancelled'::text])))`.
- `task_status_history_old_status_check`: `CHECK ((old_status = ANY (ARRAY['assigned'::text, 'in_progress'::text, 'closed'::text, 'cancelled'::text])))`.
- `task_status_history_actor_id_fkey`: `FOREIGN KEY (actor_id) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `task_status_history_task_id_fkey`: `FOREIGN KEY (task_id) REFERENCES agro.action_tasks(id) ON DELETE RESTRICT`.
- `task_status_history_changed_at_not_null`: `NOT NULL changed_at`.
- `task_status_history_event_kind_not_null`: `NOT NULL event_kind`.
- `task_status_history_id_not_null`: `NOT NULL id`.
- `task_status_history_new_status_not_null`: `NOT NULL new_status`.
- `task_status_history_task_id_not_null`: `NOT NULL task_id`.
- `task_status_history_pkey`: `PRIMARY KEY (id)`.

## agro.task_verifications

Фактические проверки результата поручения после закрытия, с источником и автором.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `task_id` | `bigint` | нет | FK | `—` |
| `observation_id` | `bigint` | да | FK | `—` |
| `inspection_id` | `bigint` | да | FK | `—` |
| `comparison_id` | `bigint` | да | FK | `—` |
| `outcome` | `text` | нет | — | `—` |
| `author_id` | `bigint` | нет | FK | `—` |
| `evidence_at` | `timestamp with time zone` | нет | — | `—` |
| `recorded_at` | `timestamp with time zone` | нет | — | `clock_timestamp()` |
| `note` | `text` | да | — | `—` |

Ограничения:

- `task_verifications_check`: `CHECK (((((observation_id IS NOT NULL))::integer + ((inspection_id IS NOT NULL))::integer) = 1))`.
- `task_verifications_outcome_check`: `CHECK ((outcome = ANY (ARRAY['improved'::text, 'unchanged'::text, 'worse'::text, 'inconclusive'::text])))`.
- `task_verifications_author_id_fkey`: `FOREIGN KEY (author_id) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `task_verifications_comparison_id_fkey`: `FOREIGN KEY (comparison_id) REFERENCES agro.image_comparisons(id) ON DELETE RESTRICT`.
- `task_verifications_inspection_id_fkey`: `FOREIGN KEY (inspection_id) REFERENCES agro.ground_inspections(id) ON DELETE RESTRICT`.
- `task_verifications_observation_id_fkey`: `FOREIGN KEY (observation_id) REFERENCES agro.observations(id) ON DELETE RESTRICT`.
- `task_verifications_task_id_fkey`: `FOREIGN KEY (task_id) REFERENCES agro.action_tasks(id) ON DELETE RESTRICT`.
- `task_verifications_author_id_not_null`: `NOT NULL author_id`.
- `task_verifications_evidence_at_not_null`: `NOT NULL evidence_at`.
- `task_verifications_id_not_null`: `NOT NULL id`.
- `task_verifications_outcome_not_null`: `NOT NULL outcome`.
- `task_verifications_recorded_at_not_null`: `NOT NULL recorded_at`.
- `task_verifications_task_id_not_null`: `NOT NULL task_id`.
- `task_verifications_pkey`: `PRIMARY KEY (id)`.

## agro.user_roles

M:N пользователей и ролей приложения.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `user_id` | `bigint` | нет | FK, PK | `—` |
| `role_id` | `bigint` | нет | FK, PK | `—` |

Ограничения:

- `user_roles_role_id_fkey`: `FOREIGN KEY (role_id) REFERENCES agro.roles(id) ON DELETE RESTRICT`.
- `user_roles_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES agro.users(id) ON DELETE RESTRICT`.
- `user_roles_role_id_not_null`: `NOT NULL role_id`.
- `user_roles_user_id_not_null`: `NOT NULL user_id`.
- `user_roles_pkey`: `PRIMARY KEY (user_id, role_id)`.

## agro.users

Учётные записи приложения; хеширование и проверку паролей реализует backend.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `login` | `text` | нет | UQ | `—` |
| `password_hash` | `text` | нет | — | `—` |
| `active` | `boolean` | нет | — | `true` |
| `agronomist_id` | `bigint` | да | FK, UQ | `—` |

Ограничения:

- `users_login_check`: `CHECK ((btrim(login) <> ''::text))`.
- `users_agronomist_id_fkey`: `FOREIGN KEY (agronomist_id) REFERENCES agro.agronomists(id) ON DELETE RESTRICT`.
- `users_active_not_null`: `NOT NULL active`.
- `users_id_not_null`: `NOT NULL id`.
- `users_login_not_null`: `NOT NULL login`.
- `users_password_hash_not_null`: `NOT NULL password_hash`.
- `users_pkey`: `PRIMARY KEY (id)`.
- `users_agronomist_id_key`: `UNIQUE (agronomist_id)`.
- `users_login_key`: `UNIQUE (login)`.

## staging.raw_rows

Исходная строка CSV в JSONB с номером строки и принадлежностью к импорту.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `batch_id` | `bigint` | нет | FK, PK | `—` |
| `file_name` | `text` | нет | PK | `—` |
| `row_number` | `integer` | нет | PK | `—` |
| `payload` | `jsonb` | нет | — | `—` |

Ограничения:

- `raw_rows_row_number_check`: `CHECK ((row_number >= 2))`.
- `raw_rows_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES agro.import_batches(id) ON DELETE RESTRICT`.
- `raw_rows_batch_id_not_null`: `NOT NULL batch_id`.
- `raw_rows_file_name_not_null`: `NOT NULL file_name`.
- `raw_rows_payload_not_null`: `NOT NULL payload`.
- `raw_rows_row_number_not_null`: `NOT NULL row_number`.
- `raw_rows_pkey`: `PRIMARY KEY (batch_id, file_name, row_number)`.

