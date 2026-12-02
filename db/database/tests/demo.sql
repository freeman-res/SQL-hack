\set ON_ERROR_STOP on
-- Run on populated DB as administrator. Every demonstration change is rolled back.
BEGIN;
SET LOCAL search_path=agro,pg_catalog;
INSERT INTO agronomists(full_name) VALUES ('SQL demo '||txid_current()) RETURNING id AS agronomist_id \gset
INSERT INTO users(login,password_hash,agronomist_id)
VALUES ('sql_demo_'||txid_current(),'DEMO_ONLY_NO_LOGIN',:agronomist_id)
RETURNING id AS actor_id \gset
INSERT INTO user_roles SELECT :actor_id,id FROM roles WHERE code='agronomist';
SELECT oi.id AS issue_id,v.field_id FROM observation_issues oi
JOIN v_observation_context v ON v.observation_id=oi.observation_id ORDER BY oi.id LIMIT 1 \gset
SELECT create_task(:actor_id,:field_id,ARRAY[:issue_id]::bigint[],'Проверить участок','high',(now() AT TIME ZONE 'UTC')::date+3) AS task_id \gset
SELECT * FROM v_task_context WHERE task_id=:task_id;
SELECT set_task_status(:actor_id,:task_id,'in_progress');
SELECT set_task_status(:actor_id,:task_id,'closed','Наземная проверка выполнена');
SELECT old_status,new_status,event_kind,actor_id,changed_at FROM task_status_history WHERE task_id=:task_id ORDER BY id;
SELECT status FROM observation_issues WHERE id=:issue_id;
-- Demonstrate deletion of a fresh unreferenced record, not business history.
INSERT INTO drones(code,name) VALUES('DEMO_DELETE_'||txid_current(),'Временная тестовая запись') RETURNING id AS drone_id \gset
DELETE FROM drones WHERE id=:drone_id;
ROLLBACK;
