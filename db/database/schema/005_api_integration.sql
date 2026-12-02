-- Forward-only upgrade for the PostgreSQL API. Prior migrations are unchanged.
SET search_path=agro,pg_catalog;
CREATE TRIGGER audit_flights AFTER INSERT OR UPDATE OR DELETE ON flights FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_images AFTER INSERT OR UPDATE OR DELETE ON image_records FOR EACH ROW EXECUTE FUNCTION audit_change();
CREATE TRIGGER audit_observations AFTER INSERT OR UPDATE OR DELETE ON observations FOR EACH ROW EXECUTE FUNCTION audit_change();

CREATE OR REPLACE FUNCTION create_task(p_actor bigint,p_field bigint,p_issues bigint[],p_action text,p_priority text,p_due date)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE a bigint; t bigint; issue bigint; issue_status text;
BEGIN
 a:=agro.require_actor(p_actor);
 IF p_issues IS NULL OR cardinality(p_issues)=0 THEN RAISE EXCEPTION 'at least one issue required' USING ERRCODE='23514'; END IF;
 -- Lock in a deterministic order, so resolution cannot race the API snapshot check.
 FOR issue IN SELECT DISTINCT unnest(p_issues) ORDER BY 1 LOOP
  SELECT status INTO issue_status FROM agro.observation_issues WHERE id=issue FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'issue not found' USING ERRCODE='P0002'; END IF;
  IF issue_status<>'open' THEN RAISE EXCEPTION 'issue already resolved' USING ERRCODE='23514'; END IF;
 END LOOP;
 INSERT INTO agro.action_tasks(field_id,created_by,action,priority,due_date) VALUES(p_field,a,p_action,p_priority,p_due) RETURNING id INTO t;
 FOR issue IN SELECT DISTINCT unnest(p_issues) LOOP
  INSERT INTO agro.task_issues(task_id,issue_id) VALUES(t,issue);
 END LOOP;
 RETURN t;
END $$;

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
 result=CASE WHEN p_status='closed' THEN p_result ELSE result END WHERE id=p_task;
END $$;

CREATE OR REPLACE FUNCTION resolve_issue(p_actor bigint,p_issue bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE previous text;
BEGIN
 PERFORM agro.require_actor(p_actor);
 SELECT status INTO previous FROM agro.observation_issues WHERE id=p_issue FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'issue not found' USING ERRCODE='P0002'; END IF;
 IF previous<>'open' THEN RAISE EXCEPTION 'issue already resolved' USING ERRCODE='23514'; END IF;
 UPDATE agro.observation_issues SET status='resolved',resolved_at=clock_timestamp() WHERE id=p_issue;
END $$;

CREATE FUNCTION api_contract_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 1 $$;
REVOKE ALL ON FUNCTION api_contract_version() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api_contract_version() TO agro_admin;
