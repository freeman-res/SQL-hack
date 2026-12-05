-- Provenance and database-level validation for the optional analysis workflow.
SET search_path=agro,pg_catalog;

ALTER TABLE field_boundaries ADD COLUMN confirmed_by bigint REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE image_footprints
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN created_by bigint REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE image_analysis ADD COLUMN requested_by bigint REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE analysis_zones
 ADD COLUMN source text NOT NULL DEFAULT 'ndvi-v1' CHECK (btrim(source)<>''),
 ADD COLUMN created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN created_by bigint REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE observations ADD COLUMN confirmed_by bigint REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE image_comparisons ADD COLUMN requested_by bigint REFERENCES users(id) ON DELETE RESTRICT;

-- Full topology, coordinate range and CRS are validated by the API/raster reader.
ALTER TABLE field_boundaries ADD CONSTRAINT boundary_geojson_type CHECK (
 COALESCE(geometry->>'type' IN ('Polygon','MultiPolygon') AND jsonb_typeof(geometry->'coordinates')='array',false));
ALTER TABLE image_footprints ADD CONSTRAINT footprint_geojson_type CHECK (
 COALESCE(geometry->>'type' IN ('Polygon','MultiPolygon') AND jsonb_typeof(geometry->'coordinates')='array',false));
ALTER TABLE analysis_zones ADD CONSTRAINT zone_geojson_type CHECK (
 geometry IS NULL OR COALESCE(geometry->>'type' IN ('Polygon','MultiPolygon') AND jsonb_typeof(geometry->'coordinates')='array',false));

CREATE INDEX footprint_field_idx ON image_footprints(field_id);
CREATE INDEX analysis_field_created_idx ON image_analysis(field_id,created_at DESC);
CREATE INDEX zone_field_idx ON analysis_zones(field_id);
CREATE INDEX comparison_created_idx ON image_comparisons(field_id,created_at DESC);
CREATE INDEX verification_evidence_idx ON task_verifications(evidence_at DESC);

CREATE FUNCTION audit_geo_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE prior jsonb; current_row jsonb; identifier bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN prior:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN current_row:=to_jsonb(NEW); END IF;
 identifier:=COALESCE((current_row->>TG_ARGV[0])::bigint,(prior->>TG_ARGV[0])::bigint);
 INSERT INTO agro.audit_log(actor_id,db_user,operation,object_table,object_id,old_data,new_data,batch_id)
 VALUES(agro.actor_id(),session_user,TG_OP,TG_TABLE_NAME,identifier,prior,current_row,
  CASE WHEN agro.import_mode() THEN NULLIF(current_setting('agro.batch_id',true),'')::bigint END);
 RETURN COALESCE(NEW,OLD);
END $$;

CREATE TRIGGER audit_boundaries AFTER INSERT OR UPDATE OR DELETE ON field_boundaries
 FOR EACH ROW EXECUTE FUNCTION audit_geo_change('field_id');
CREATE TRIGGER audit_footprints AFTER INSERT OR UPDATE OR DELETE ON image_footprints
 FOR EACH ROW EXECUTE FUNCTION audit_geo_change('image_id');
CREATE TRIGGER audit_analysis AFTER INSERT OR UPDATE OR DELETE ON image_analysis
 FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_zones AFTER INSERT OR UPDATE OR DELETE ON analysis_zones
 FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_comparisons AFTER INSERT OR UPDATE OR DELETE ON image_comparisons
 FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_verifications AFTER INSERT OR UPDATE OR DELETE ON task_verifications
 FOR EACH ROW EXECUTE FUNCTION audit_change();
