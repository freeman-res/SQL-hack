-- Optional geospatial analysis. Legacy CSV rows and image paths remain valid.
SET search_path=agro,pg_catalog;
ALTER TABLE image_records ADD COLUMN uploaded_by bigint REFERENCES users(id) ON DELETE RESTRICT;
CREATE TRIGGER image_owner_immutable BEFORE UPDATE ON image_records FOR EACH ROW
 EXECUTE FUNCTION immutable_columns('uploaded_by');

CREATE TABLE field_boundaries (
 field_id bigint PRIMARY KEY REFERENCES fields(id) ON DELETE RESTRICT,
 geometry jsonb NOT NULL,
 source text NOT NULL CHECK (btrim(source)<>''),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE image_footprints (
 image_id bigint PRIMARY KEY REFERENCES image_records(id) ON DELETE RESTRICT,
 field_id bigint NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
 geometry jsonb NOT NULL,
 source text NOT NULL CHECK (btrim(source)<>''),
 UNIQUE(image_id,field_id)
);
CREATE TABLE image_analysis (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 image_id bigint NOT NULL REFERENCES image_records(id) ON DELETE RESTRICT,
 field_id bigint NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
 sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 algorithm_version text NOT NULL,
 parameters_hash text NOT NULL CHECK (parameters_hash ~ '^[0-9a-f]{64}$'),
 red_band smallint NOT NULL CHECK (red_band>0),
 nir_band smallint NOT NULL CHECK (nir_band>0 AND nir_band<>red_band),
 threshold numeric(5,3) NOT NULL CHECK (threshold BETWEEN -1 AND 1),
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed','unsupported')),
 error_code text,
 metrics jsonb,
 preview_path text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 started_at timestamptz,
 finished_at timestamptz,
 UNIQUE(image_id,sha256,algorithm_version,parameters_hash),
 UNIQUE(id,field_id),
 CHECK ((status='completed' AND metrics IS NOT NULL AND finished_at IS NOT NULL) OR
        (status<>'completed' AND metrics IS NULL))
);
CREATE TABLE analysis_zones (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 analysis_id bigint NOT NULL REFERENCES image_analysis(id) ON DELETE RESTRICT,
 field_id bigint NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
 zone_code text NOT NULL CHECK (btrim(zone_code)<>''),
 geometry jsonb,
 area_ha numeric(12,4) CHECK (area_ha>0),
 mean_ndvi numeric(6,4) NOT NULL CHECK (mean_ndvi BETWEEN -1 AND 1),
 pixel_count integer NOT NULL CHECK (pixel_count>0),
 UNIQUE(analysis_id,zone_code), UNIQUE(id,analysis_id),
 FOREIGN KEY (analysis_id,field_id) REFERENCES image_analysis(id,field_id)
);
ALTER TABLE observations ADD COLUMN analysis_id bigint,
 ADD COLUMN zone_id bigint,
 ADD CONSTRAINT observation_analysis_zone_pair CHECK ((analysis_id IS NULL)=(zone_id IS NULL)),
 ADD CONSTRAINT observation_analysis_fk FOREIGN KEY (analysis_id) REFERENCES image_analysis(id) ON DELETE RESTRICT,
 ADD CONSTRAINT observation_zone_fk FOREIGN KEY (zone_id,analysis_id) REFERENCES analysis_zones(id,analysis_id) ON DELETE RESTRICT,
 ADD CONSTRAINT observation_zone_unique UNIQUE(zone_id);

CREATE TABLE image_comparisons (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 field_id bigint NOT NULL REFERENCES fields(id) ON DELETE RESTRICT,
 before_analysis_id bigint NOT NULL REFERENCES image_analysis(id) ON DELETE RESTRICT,
 after_analysis_id bigint NOT NULL REFERENCES image_analysis(id) ON DELETE RESTRICT,
 algorithm_version text NOT NULL,
 parameters_hash text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','completed','failed','not_comparable')),
 reason text,
 metrics jsonb,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 UNIQUE(before_analysis_id,after_analysis_id,algorithm_version,parameters_hash),
 CHECK (before_analysis_id<>after_analysis_id),
 CHECK ((status='completed' AND metrics IS NOT NULL AND finished_at IS NOT NULL) OR
        (status<>'completed' AND metrics IS NULL))
);
ALTER TABLE action_tasks ADD COLUMN closed_at timestamptz;
CREATE TABLE task_verifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 task_id bigint NOT NULL REFERENCES action_tasks(id) ON DELETE RESTRICT,
 observation_id bigint REFERENCES observations(id) ON DELETE RESTRICT,
 inspection_id bigint REFERENCES ground_inspections(id) ON DELETE RESTRICT,
 comparison_id bigint REFERENCES image_comparisons(id) ON DELETE RESTRICT,
 outcome text NOT NULL CHECK(outcome IN ('improved','unchanged','worse','inconclusive')),
 author_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 evidence_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 note text,
 CHECK ((observation_id IS NOT NULL)::int+(inspection_id IS NOT NULL)::int=1)
);

-- Protect links even if a client bypasses FastAPI.
CREATE FUNCTION check_analysis_links() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE actual_field bigint; actual_image bigint;
BEGIN
 IF TG_TABLE_NAME='image_footprints' THEN
  SELECT f.field_id INTO actual_field FROM agro.image_records i JOIN agro.flights f ON f.id=i.flight_id WHERE i.id=NEW.image_id;
 ELSIF TG_TABLE_NAME='image_analysis' THEN
  SELECT f.field_id INTO actual_field FROM agro.image_records i JOIN agro.flights f ON f.id=i.flight_id WHERE i.id=NEW.image_id;
 ELSIF TG_TABLE_NAME='analysis_zones' THEN
  SELECT field_id INTO actual_field FROM agro.image_analysis WHERE id=NEW.analysis_id;
 ELSIF TG_TABLE_NAME='image_comparisons' THEN
  SELECT a.field_id INTO actual_field FROM agro.image_analysis a WHERE a.id=NEW.before_analysis_id AND a.status='completed';
  IF NOT EXISTS (SELECT 1 FROM agro.image_analysis a WHERE a.id=NEW.after_analysis_id AND a.field_id=actual_field AND a.status='completed') THEN
   RAISE EXCEPTION 'incompatible image comparison' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='observations' AND NEW.zone_id IS NOT NULL THEN
  SELECT a.field_id,a.image_id INTO actual_field,actual_image FROM agro.analysis_zones z
   JOIN agro.image_analysis a ON a.id=z.analysis_id WHERE z.id=NEW.zone_id AND z.analysis_id=NEW.analysis_id;
  IF actual_image IS DISTINCT FROM NEW.image_id THEN RAISE EXCEPTION 'zone/image mismatch' USING ERRCODE='23514'; END IF;
  SELECT f.field_id INTO actual_field FROM agro.image_records i JOIN agro.flights f ON f.id=i.flight_id WHERE i.id=NEW.image_id AND f.field_id=actual_field;
 END IF;
 IF TG_TABLE_NAME='observations' THEN
  IF actual_field IS NULL THEN RAISE EXCEPTION 'zone belongs to another field' USING ERRCODE='23514'; END IF;
 ELSIF actual_field IS NULL OR actual_field IS DISTINCT FROM NEW.field_id THEN
  RAISE EXCEPTION 'field mismatch' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER footprint_field BEFORE INSERT OR UPDATE ON image_footprints FOR EACH ROW EXECUTE FUNCTION check_analysis_links();
CREATE TRIGGER analysis_field BEFORE INSERT OR UPDATE ON image_analysis FOR EACH ROW EXECUTE FUNCTION check_analysis_links();
CREATE TRIGGER zone_field BEFORE INSERT OR UPDATE ON analysis_zones FOR EACH ROW EXECUTE FUNCTION check_analysis_links();
CREATE TRIGGER comparison_field BEFORE INSERT OR UPDATE ON image_comparisons FOR EACH ROW EXECUTE FUNCTION check_analysis_links();
CREATE TRIGGER observation_zone_field BEFORE INSERT OR UPDATE ON observations FOR EACH ROW WHEN (NEW.zone_id IS NOT NULL) EXECUTE FUNCTION check_analysis_links();

CREATE FUNCTION check_verification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE task_field bigint; closing timestamptz; legacy_date date; proof_field bigint; proof_time timestamptz;
BEGIN
 SELECT field_id,closed_at,closed_on INTO task_field,closing,legacy_date FROM agro.action_tasks WHERE id=NEW.task_id AND status='closed' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'task must be closed' USING ERRCODE='23514'; END IF;
 IF NEW.observation_id IS NOT NULL THEN
  SELECT f.field_id,i.captured_at INTO proof_field,proof_time FROM agro.observations o
   JOIN agro.image_records i ON i.id=o.image_id JOIN agro.flights f ON f.id=i.flight_id WHERE o.id=NEW.observation_id;
 ELSE
  SELECT field_id,inspected_on::timestamp AT TIME ZONE 'UTC' INTO proof_field,proof_time FROM agro.ground_inspections WHERE id=NEW.inspection_id;
 END IF;
 IF proof_field IS DISTINCT FROM task_field THEN RAISE EXCEPTION 'evidence belongs to another field' USING ERRCODE='23514'; END IF;
 IF closing IS NOT NULL THEN
  IF NEW.inspection_id IS NOT NULL THEN
   IF (proof_time AT TIME ZONE 'UTC')::date <= (closing AT TIME ZONE 'UTC')::date THEN RAISE EXCEPTION 'inspection must follow closure day' USING ERRCODE='23514'; END IF;
  ELSIF proof_time <= closing THEN RAISE EXCEPTION 'observation predates closure' USING ERRCODE='23514'; END IF;
 ELSIF (proof_time AT TIME ZONE 'UTC')::date <= legacy_date THEN
  RAISE EXCEPTION 'legacy task needs next-day evidence' USING ERRCODE='23514';
 END IF;
 IF NEW.comparison_id IS NOT NULL THEN
  IF NOT EXISTS (
   SELECT 1 FROM agro.image_comparisons cmp
    JOIN agro.image_analysis a ON a.id=cmp.after_analysis_id
    JOIN agro.image_records i ON i.id=a.image_id
   WHERE cmp.id=NEW.comparison_id AND cmp.field_id=task_field AND cmp.status='completed'
    AND ((NEW.observation_id IS NOT NULL AND i.id=(SELECT image_id FROM agro.observations WHERE id=NEW.observation_id))
         OR (NEW.inspection_id IS NOT NULL AND (i.captured_at AT TIME ZONE 'UTC')::date
             <= (SELECT inspected_on FROM agro.ground_inspections WHERE id=NEW.inspection_id)))) THEN
   RAISE EXCEPTION 'comparison not applicable to evidence' USING ERRCODE='23514';
  END IF;
 END IF;
 NEW.evidence_at:=proof_time;
 RETURN NEW;
END $$;
CREATE TRIGGER verification_proof BEFORE INSERT ON task_verifications FOR EACH ROW EXECUTE FUNCTION check_verification();

CREATE OR REPLACE FUNCTION set_task_status(p_actor bigint,p_task bigint,p_status text,p_result text DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE previous text;
BEGIN
 PERFORM agro.require_actor(p_actor);
 SELECT status INTO previous FROM agro.action_tasks WHERE id=p_task FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'task not found' USING ERRCODE='P0002'; END IF;
 IF previous=p_status THEN RAISE EXCEPTION 'task already has requested status' USING ERRCODE='23514'; END IF;
 PERFORM set_config('agro.reason',COALESCE(p_reason,''),true);
 UPDATE agro.action_tasks SET status=p_status,
 closed_on=CASE WHEN p_status='closed' THEN (clock_timestamp() AT TIME ZONE 'UTC')::date ELSE NULL END,
 closed_at=CASE WHEN p_status='closed' THEN clock_timestamp() ELSE NULL END,
 result=CASE WHEN p_status='closed' THEN p_result ELSE result END WHERE id=p_task;
END $$;

CREATE INDEX analysis_image_status ON image_analysis(image_id,status);
CREATE INDEX analysis_zone_analysis ON analysis_zones(analysis_id);
CREATE INDEX comparisons_field ON image_comparisons(field_id,status);
CREATE INDEX verifications_task ON task_verifications(task_id,recorded_at);
GRANT SELECT ON field_boundaries,image_footprints,image_analysis,analysis_zones,image_comparisons,task_verifications
 TO agro_admin,agro_agronomist,agro_operator,agro_engineer;
GRANT INSERT,UPDATE ON field_boundaries TO agro_admin,agro_agronomist;
GRANT INSERT,UPDATE ON image_footprints,image_analysis,analysis_zones,image_comparisons TO agro_admin;
GRANT INSERT ON task_verifications TO agro_admin;
GRANT USAGE ON SEQUENCE image_analysis_id_seq,analysis_zones_id_seq,image_comparisons_id_seq,task_verifications_id_seq TO agro_admin;
