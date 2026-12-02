\set ON_ERROR_STOP on
SET search_path=agro,pg_catalog;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM flights WHERE field_id=(SELECT min(id) FROM fields) ORDER BY started_at;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM action_tasks WHERE status IN ('assigned','in_progress') AND due_date<DATE '2026-08-31';
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM v_observation_context WHERE ndvi<0.35 AND quality<>'retake';
