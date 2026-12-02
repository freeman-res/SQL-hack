# Словарь данных

Сформирован из работающей схемы PostgreSQL. Схемы `agro` — бизнес-данные, `staging` — исходные строки.

Общие правила: внутренние ID — identity; FK — ON DELETE RESTRICT; timestamps — timestamptz, даты — date. Внешние коды и пути не заменяются внутренними ID в источнике.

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
- `action_tasks_pkey`: `PRIMARY KEY (id)`.
- `action_tasks_code_key`: `UNIQUE (code)`.

## agro.agronomists

Агрономы: авторы поручений и участники наземных обходов.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `full_name` | `text` | нет | UQ | `—` |

Ограничения:

- `agronomists_pkey`: `PRIMARY KEY (id)`.
- `agronomists_full_name_key`: `UNIQUE (full_name)`.

## agro.audit_log

Аудит поручений, проблем и обходов. Пароли в аудит не попадают.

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
- `audit_log_pkey`: `PRIMARY KEY (id)`.

## agro.crops

Культуры. Одна текущая культура на поле в рамках набора.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `name` | `text` | нет | UQ | `—` |

Ограничения:

- `crops_name_check`: `CHECK ((btrim(name) <> ''::text))`.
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
- `farms_pkey`: `PRIMARY KEY (id)`.
- `farms_name_key`: `UNIQUE (name)`.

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
- `ground_inspections_pkey`: `PRIMARY KEY (id)`.
- `ground_inspections_code_key`: `UNIQUE (code)`.

## agro.image_records

Метаданные снимка. Самого TIF в комплекте нет.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `flight_id` | `bigint` | нет | FK | `—` |
| `file_path` | `text` | нет | UQ | `—` |
| `captured_at` | `timestamp with time zone` | нет | — | `—` |
| `archive_folder` | `text` | да | — | `—` |

Ограничения:

- `image_records_file_path_check`: `CHECK ((btrim(file_path) <> ''::text))`.
- `image_records_flight_id_fkey`: `FOREIGN KEY (flight_id) REFERENCES agro.flights(id) ON DELETE RESTRICT`.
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
- `import_batches_pkey`: `PRIMARY KEY (id)`.

## agro.issue_types

Справочник типов аномалий. Норма сюда не входит.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `code` | `text` | нет | UQ | `—` |
| `name` | `text` | нет | UQ | `—` |

Ограничения:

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

Ограничения:

- `observations_area_ha_check`: `CHECK ((area_ha > (0)::numeric))`.
- `observations_control_priority_check`: `CHECK ((control_priority = ANY (ARRAY['none'::text, 'check'::text, 'urgent'::text, 'resurvey'::text])))`.
- `observations_fragment_code_check`: `CHECK ((btrim(fragment_code) <> ''::text))`.
- `observations_ndvi_check`: `CHECK (((ndvi >= ('-1'::integer)::numeric) AND (ndvi <= (1)::numeric)))`.
- `observations_quality_check`: `CHECK ((quality = ANY (ARRAY['usable'::text, 'cloudy'::text, 'retake'::text])))`.
- `observations_image_id_fkey`: `FOREIGN KEY (image_id) REFERENCES agro.image_records(id) ON DELETE RESTRICT`.
- `observations_pkey`: `PRIMARY KEY (id)`.
- `observations_image_id_fragment_code_key`: `UNIQUE (image_id, fragment_code)`.

## agro.pilots

Пилоты. ФИО используется как ключ только в пределах данного набора.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `id` | `bigint` | нет | PK | `IDENTITY ALWAYS` |
| `full_name` | `text` | нет | UQ | `—` |

Ограничения:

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
- `task_status_history_pkey`: `PRIMARY KEY (id)`.

## agro.user_roles

M:N пользователей и ролей приложения.

| Поле | Тип | NULL | Ключи | Default |
|---|---|---|---|---|
| `user_id` | `bigint` | нет | FK, PK | `—` |
| `role_id` | `bigint` | нет | FK, PK | `—` |

Ограничения:

- `user_roles_role_id_fkey`: `FOREIGN KEY (role_id) REFERENCES agro.roles(id) ON DELETE RESTRICT`.
- `user_roles_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES agro.users(id) ON DELETE RESTRICT`.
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
- `raw_rows_pkey`: `PRIMARY KEY (batch_id, file_name, row_number)`.

