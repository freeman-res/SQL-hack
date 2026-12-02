SET search_path=agro,pg_catalog;
CREATE INDEX flights_field_time ON flights(field_id,started_at);
CREATE INDEX image_flight ON image_records(flight_id);
-- UNIQUE(image_id, fragment_code) and UNIQUE(observation_id, issue_type_id)
-- already provide their left-prefix indexes.
CREATE INDEX task_issues_issue ON task_issues(issue_id);
CREATE INDEX tasks_field ON action_tasks(field_id);
CREATE INDEX tasks_open_due ON action_tasks(due_date) WHERE status IN ('assigned','in_progress');
CREATE INDEX inspections_field_date ON ground_inspections(field_id,inspected_on);
CREATE INDEX task_history_task_time ON task_status_history(task_id,changed_at,id);
CREATE INDEX audit_object ON audit_log(object_table,object_id,occurred_at);
