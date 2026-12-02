SET search_path = agro, pg_catalog;
-- A client-set flag alone never enables import privileges.
CREATE FUNCTION import_mode() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,agro AS $$
 SELECT current_setting('role',true)='agro_importer'
   AND pg_has_role(session_user,'agro_importer','MEMBER')
   AND EXISTS(SELECT 1 FROM agro.import_batches WHERE id=NULLIF(current_setting('agro.batch_id',true),'')::bigint AND status='running')
$$;
CREATE FUNCTION actor_id() RETURNS bigint LANGUAGE sql STABLE SET search_path=pg_catalog,agro AS $$
 SELECT NULLIF(current_setting('agro.actor_id',true),'')::bigint
$$;
-- Established relationships are immutable: validates UPDATE on both sides by construction.
CREATE FUNCTION immutable_columns() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE col text;
BEGIN
 FOREACH col IN ARRAY TG_ARGV LOOP
  IF to_jsonb(NEW)->col IS DISTINCT FROM to_jsonb(OLD)->col THEN
   RAISE EXCEPTION 'immutable %.%',TG_TABLE_NAME,col USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER flight_links BEFORE UPDATE ON flights FOR EACH ROW EXECUTE FUNCTION immutable_columns('field_id');
CREATE TRIGGER image_links BEFORE UPDATE ON image_records FOR EACH ROW EXECUTE FUNCTION immutable_columns('flight_id','file_path');
CREATE TRIGGER observation_links BEFORE UPDATE ON observations FOR EACH ROW EXECUTE FUNCTION immutable_columns('image_id','fragment_code');
CREATE TRIGGER issue_links BEFORE UPDATE ON observation_issues FOR EACH ROW EXECUTE FUNCTION immutable_columns('observation_id','issue_type_id');
CREATE TRIGGER task_links BEFORE UPDATE ON action_tasks FOR EACH ROW EXECUTE FUNCTION immutable_columns('field_id','created_by','created_at','code','source_batch_id');
CREATE FUNCTION check_image_flight() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE s text;
BEGIN
 SELECT status INTO s FROM agro.flights WHERE id=NEW.flight_id FOR UPDATE;
 IF s='cancelled' THEN RAISE EXCEPTION 'cancelled flight cannot have images' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER image_flight BEFORE INSERT OR UPDATE ON image_records FOR EACH ROW EXECUTE FUNCTION check_image_flight();
CREATE FUNCTION check_flight_cancel() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 IF NEW.status='cancelled' AND EXISTS(SELECT 1 FROM agro.image_records WHERE flight_id=NEW.id) THEN
  RAISE EXCEPTION 'flight with images cannot be cancelled' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flight_cancel BEFORE UPDATE ON flights FOR EACH ROW EXECUTE FUNCTION check_flight_cancel();
CREATE FUNCTION check_task_issue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE tf bigint; ofield bigint;
BEGIN
 SELECT field_id INTO tf FROM agro.action_tasks WHERE id=NEW.task_id;
 SELECT f.field_id INTO ofield FROM agro.observation_issues oi JOIN agro.observations o ON o.id=oi.observation_id
 JOIN agro.image_records i ON i.id=o.image_id JOIN agro.flights f ON f.id=i.flight_id WHERE oi.id=NEW.issue_id;
 IF tf IS DISTINCT FROM ofield AND tf IS NOT NULL AND ofield IS NOT NULL THEN
  RAISE EXCEPTION 'task and issue belong to different fields' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_issue_field BEFORE INSERT OR UPDATE ON task_issues FOR EACH ROW EXECUTE FUNCTION check_task_issue();
CREATE FUNCTION check_inspection_field() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE ff bigint;
BEGIN
 IF NEW.flight_id IS NOT NULL THEN
  SELECT field_id INTO ff FROM agro.flights WHERE id=NEW.flight_id;
  IF ff IS NOT NULL AND ff<>NEW.field_id THEN RAISE EXCEPTION 'inspection and flight belong to different fields' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inspection_field BEFORE INSERT OR UPDATE ON ground_inspections FOR EACH ROW EXECUTE FUNCTION check_inspection_field();
CREATE FUNCTION check_task_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 IF agro.import_mode() AND TG_OP='INSERT' THEN
  IF NEW.source_batch_id IS DISTINCT FROM NULLIF(current_setting('agro.batch_id',true),'')::bigint THEN
   RAISE EXCEPTION 'invalid import provenance' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'assigned' OR NEW.source_batch_id IS NOT NULL THEN
   RAISE EXCEPTION 'new task must be assigned and cannot claim imported provenance' USING ERRCODE='23514';
  END IF;
 ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
  IF NOT ((OLD.status='assigned' AND NEW.status IN ('in_progress','cancelled')) OR
          (OLD.status='in_progress' AND NEW.status IN ('closed','cancelled'))) THEN
   RAISE EXCEPTION 'invalid task transition: % -> %',OLD.status,NEW.status USING ERRCODE='23514';
  END IF;
  IF NEW.status='closed' AND (NEW.result IS NULL OR btrim(NEW.result)='') THEN
   RAISE EXCEPTION 'closing task requires result' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status IN ('closed','cancelled') AND NEW IS DISTINCT FROM OLD THEN
  RAISE EXCEPTION 'terminal task is immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_status BEFORE INSERT OR UPDATE ON action_tasks FOR EACH ROW EXECUTE FUNCTION check_task_status();
CREATE FUNCTION log_task_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO agro.task_status_history(task_id,old_status,new_status,actor_id,event_kind,reason)
  VALUES(NEW.id,NULL,NEW.status,agro.actor_id(),CASE WHEN agro.import_mode() THEN 'import_snapshot' ELSE 'created' END,
   CASE WHEN agro.import_mode() THEN 'Loaded source state; transition times unknown' ELSE NULL END);
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
  INSERT INTO agro.task_status_history(task_id,old_status,new_status,actor_id,event_kind,reason)
  VALUES(NEW.id,OLD.status,NEW.status,agro.actor_id(),'transition',NULLIF(current_setting('agro.reason',true),''));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_history AFTER INSERT OR UPDATE ON action_tasks FOR EACH ROW EXECUTE FUNCTION log_task_status();
CREATE FUNCTION audit_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 INSERT INTO agro.audit_log(actor_id,db_user,operation,object_table,object_id,old_data,new_data,batch_id)
 VALUES(agro.actor_id(),session_user,TG_OP,TG_TABLE_NAME,COALESCE(NEW.id,OLD.id),
 CASE WHEN TG_OP<>'INSERT' THEN to_jsonb(OLD) END,CASE WHEN TG_OP<>'DELETE' THEN to_jsonb(NEW) END,
 CASE WHEN agro.import_mode() THEN NULLIF(current_setting('agro.batch_id',true),'')::bigint END);
 RETURN COALESCE(NEW,OLD);
END $$;
CREATE TRIGGER audit_tasks AFTER INSERT OR UPDATE OR DELETE ON action_tasks FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_issues AFTER INSERT OR UPDATE OR DELETE ON observation_issues FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_inspections AFTER INSERT OR UPDATE OR DELETE ON ground_inspections FOR EACH ROW EXECUTE FUNCTION audit_change();
