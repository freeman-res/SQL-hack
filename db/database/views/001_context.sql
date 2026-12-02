CREATE VIEW agro.v_observation_context AS
SELECT o.id AS observation_id,i.id AS image_id,f.id AS flight_id,f.field_id,i.captured_at,
 o.ndvi,o.quality,o.fragment_code,o.area_ha,o.control_priority,i.file_path,f.code AS flight_code,
 f.started_at,fi.code AS field_code,fi.name AS field_name,fa.name AS farm_name,c.name AS crop_name,
 d.code AS drone_code,p.full_name AS pilot_name
FROM agro.observations o JOIN agro.image_records i ON i.id=o.image_id
JOIN agro.flights f ON f.id=i.flight_id JOIN agro.fields fi ON fi.id=f.field_id
JOIN agro.farms fa ON fa.id=fi.farm_id JOIN agro.crops c ON c.id=fi.crop_id
JOIN agro.drones d ON d.id=f.drone_id JOIN agro.pilots p ON p.id=f.pilot_id;
CREATE VIEW agro.v_task_context AS
SELECT t.id AS task_id,t.field_id,t.status,t.due_date,t.created_at,t.code,t.action,t.priority,t.closed_on,t.result,
 t.created_by,t.assignee_id,f.code AS field_code,f.name AS field_name,a.full_name AS author_name,
 COALESCE((SELECT array_agg(ti.issue_id ORDER BY ti.issue_id) FROM agro.task_issues ti WHERE ti.task_id=t.id),'{}'::bigint[]) AS issue_ids
FROM agro.action_tasks t JOIN agro.fields f ON f.id=t.field_id JOIN agro.agronomists a ON a.id=t.created_by;
