SET search_path=agro,pg_catalog;
CREATE FUNCTION require_actor(p_actor bigint) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE a bigint;
BEGIN
 SELECT u.agronomist_id INTO a FROM agro.users u WHERE u.id=p_actor AND u.active AND EXISTS(
 SELECT 1 FROM agro.user_roles ur JOIN agro.roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code IN ('agronomist','admin'));
 IF NOT FOUND OR a IS NULL THEN RAISE EXCEPTION 'active agronomist user required' USING ERRCODE='42501'; END IF;
 PERFORM set_config('agro.actor_id',p_actor::text,true);
 RETURN a;
END $$;
CREATE FUNCTION create_task(p_actor bigint,p_field bigint,p_issues bigint[],p_action text,p_priority text,p_due date)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE a bigint; t bigint; issue bigint;
BEGIN
 a:=agro.require_actor(p_actor);
 IF p_issues IS NULL OR cardinality(p_issues)=0 THEN RAISE EXCEPTION 'at least one issue required' USING ERRCODE='23514'; END IF;
 INSERT INTO agro.action_tasks(field_id,created_by,action,priority,due_date) VALUES(p_field,a,p_action,p_priority,p_due) RETURNING id INTO t;
 FOR issue IN SELECT DISTINCT unnest(p_issues) LOOP
  INSERT INTO agro.task_issues(task_id,issue_id) VALUES(t,issue);
 END LOOP;
 RETURN t;
END $$;
CREATE FUNCTION set_task_status(p_actor bigint,p_task bigint,p_status text,p_result text DEFAULT NULL,p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 PERFORM agro.require_actor(p_actor);
 PERFORM 1 FROM agro.action_tasks WHERE id=p_task FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'task not found' USING ERRCODE='P0002'; END IF;
 PERFORM set_config('agro.reason',COALESCE(p_reason,''),true);
 UPDATE agro.action_tasks SET status=p_status,
 closed_on=CASE WHEN p_status='closed' THEN (clock_timestamp() AT TIME ZONE 'UTC')::date ELSE NULL END,
 result=CASE WHEN p_status='closed' THEN p_result ELSE result END WHERE id=p_task;
END $$;
CREATE FUNCTION resolve_issue(p_actor bigint,p_issue bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
BEGIN
 PERFORM agro.require_actor(p_actor);
 UPDATE agro.observation_issues SET status='resolved',resolved_at=clock_timestamp() WHERE id=p_issue AND status='open';
 IF NOT FOUND THEN RAISE EXCEPTION 'open issue not found' USING ERRCODE='P0002'; END IF;
END $$;
