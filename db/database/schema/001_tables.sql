SET search_path = agro, pg_catalog;
CREATE TABLE farms (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL UNIQUE CHECK (btrim(name) <> ''));
CREATE TABLE crops (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL UNIQUE CHECK (btrim(name) <> ''));
CREATE TABLE drones (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL);
CREATE TABLE pilots (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, full_name text NOT NULL UNIQUE);
CREATE TABLE agronomists (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, full_name text NOT NULL UNIQUE);
CREATE TABLE fields (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL,
 farm_id bigint NOT NULL REFERENCES farms ON DELETE RESTRICT, crop_id bigint NOT NULL REFERENCES crops ON DELETE RESTRICT,
 area_ha numeric(10,2) NOT NULL CHECK (area_ha > 0), UNIQUE(farm_id, name)
);
CREATE TABLE issue_types (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL UNIQUE);
CREATE TABLE users (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, login text NOT NULL UNIQUE CHECK (btrim(login) <> ''),
 password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
 agronomist_id bigint UNIQUE REFERENCES agronomists ON DELETE RESTRICT
);
CREATE TABLE roles (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE CHECK (code IN ('admin','agronomist','engineer','operator')));
INSERT INTO roles(code) VALUES ('admin'),('agronomist'),('engineer'),('operator');
CREATE TABLE user_roles (user_id bigint REFERENCES users ON DELETE RESTRICT, role_id bigint REFERENCES roles ON DELETE RESTRICT, PRIMARY KEY(user_id,role_id));
CREATE TABLE import_batches (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, checksum text NOT NULL CHECK (length(checksum)=64),
 status text NOT NULL CHECK(status IN ('running','success','failed')), started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz, files jsonb NOT NULL, counts jsonb, error jsonb,
 CHECK ((status='running' AND finished_at IS NULL) OR (status<>'running' AND finished_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_successful_batch ON import_batches(checksum) WHERE status='success';
CREATE TABLE flights (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE,
 field_id bigint NOT NULL REFERENCES fields ON DELETE RESTRICT,
 drone_id bigint NOT NULL REFERENCES drones ON DELETE RESTRICT, pilot_id bigint NOT NULL REFERENCES pilots ON DELETE RESTRICT,
 started_at timestamptz NOT NULL, ended_at timestamptz, status text NOT NULL CHECK(status IN ('completed','cancelled')),
 route_code text, shift text, report_code text, dispatcher_note text,
 reported_image_count integer CHECK(reported_image_count >= 0),
 CHECK ((status='completed' AND ended_at IS NOT NULL AND ended_at > started_at) OR (status='cancelled' AND ended_at IS NULL))
);
CREATE TABLE image_records (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, flight_id bigint NOT NULL REFERENCES flights ON DELETE RESTRICT,
 file_path text NOT NULL UNIQUE CHECK(btrim(file_path)<>''), captured_at timestamptz NOT NULL, archive_folder text
);
CREATE TABLE observations (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, image_id bigint NOT NULL REFERENCES image_records ON DELETE RESTRICT,
 fragment_code text NOT NULL CHECK(btrim(fragment_code)<>''), area_ha numeric(10,2) CHECK(area_ha>0),
 ndvi numeric(5,3) CHECK(ndvi BETWEEN -1 AND 1),
 quality text NOT NULL CHECK(quality IN ('usable','cloudy','retake')),
 control_priority text NOT NULL DEFAULT 'none' CHECK(control_priority IN ('none','check','urgent','resurvey')),
 UNIQUE(image_id,fragment_code)
);
CREATE TABLE observation_issues (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id bigint NOT NULL REFERENCES observations ON DELETE RESTRICT,
 issue_type_id bigint NOT NULL REFERENCES issue_types ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')), resolved_at timestamptz,
 UNIQUE(observation_id,issue_type_id), CHECK((status='open' AND resolved_at IS NULL) OR (status='resolved' AND resolved_at IS NOT NULL))
);
CREATE SEQUENCE task_code_seq;
CREATE TABLE action_tasks (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 code text NOT NULL UNIQUE DEFAULT ('APP-' || lpad(nextval('task_code_seq')::text,8,'0')),
 field_id bigint NOT NULL REFERENCES fields ON DELETE RESTRICT,
 created_by bigint NOT NULL REFERENCES agronomists ON DELETE RESTRICT,
 assignee_id bigint REFERENCES agronomists ON DELETE RESTRICT,
 action text NOT NULL CHECK(btrim(action)<>''), priority text NOT NULL CHECK(priority IN ('normal','high')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), due_date date NOT NULL,
 status text NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_progress','closed','cancelled')),
 closed_on date, result text, source_batch_id bigint REFERENCES import_batches ON DELETE RESTRICT,
 CHECK(due_date >= (created_at AT TIME ZONE 'UTC')::date),
 CHECK(closed_on IS NULL OR closed_on >= (created_at AT TIME ZONE 'UTC')::date),
 CHECK((status='closed' AND closed_on IS NOT NULL) OR (status<>'closed' AND closed_on IS NULL))
);
CREATE TABLE task_issues (
 task_id bigint REFERENCES action_tasks ON DELETE RESTRICT, issue_id bigint REFERENCES observation_issues ON DELETE RESTRICT,
 PRIMARY KEY(task_id,issue_id)
);
CREATE TABLE ground_inspections (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, code text NOT NULL UNIQUE,
 field_id bigint NOT NULL REFERENCES fields ON DELETE RESTRICT, flight_id bigint REFERENCES flights ON DELETE RESTRICT,
 agronomist_id bigint NOT NULL REFERENCES agronomists ON DELETE RESTRICT, inspected_on date NOT NULL,
 growth_stage text, moisture_pct numeric(5,2) CHECK(moisture_pct BETWEEN 0 AND 100), assessment text, recommendation text
);
CREATE TABLE task_status_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, task_id bigint NOT NULL REFERENCES action_tasks ON DELETE RESTRICT,
 old_status text CHECK(old_status IN ('assigned','in_progress','closed','cancelled')),
 new_status text NOT NULL CHECK(new_status IN ('assigned','in_progress','closed','cancelled')),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(), actor_id bigint REFERENCES users ON DELETE RESTRICT,
 event_kind text NOT NULL CHECK(event_kind IN ('created','transition','import_snapshot')), reason text
);
CREATE TABLE audit_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id bigint REFERENCES users ON DELETE RESTRICT,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(), db_user text NOT NULL,
 operation text NOT NULL, object_table text NOT NULL, object_id bigint NOT NULL,
 old_data jsonb, new_data jsonb, batch_id bigint REFERENCES import_batches ON DELETE RESTRICT
);
CREATE TABLE staging.raw_rows (
 batch_id bigint NOT NULL REFERENCES agro.import_batches ON DELETE RESTRICT, file_name text NOT NULL,
 row_number integer NOT NULL CHECK(row_number>=2), payload jsonb NOT NULL, PRIMARY KEY(batch_id,file_name,row_number)
);
