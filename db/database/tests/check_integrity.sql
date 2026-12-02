\set ON_ERROR_STOP on
SET search_path=agro,pg_catalog;
-- Every row below must have violations=0.
SELECT 'duplicate_image_path' AS check_name,count(*) AS violations FROM
 (SELECT file_path FROM image_records GROUP BY file_path HAVING count(*)>1) x
UNION ALL SELECT 'orphan_image',count(*) FROM image_records i LEFT JOIN flights f ON f.id=i.flight_id WHERE f.id IS NULL
UNION ALL SELECT 'orphan_observation',count(*) FROM observations o LEFT JOIN image_records i ON i.id=o.image_id WHERE i.id IS NULL
UNION ALL SELECT 'task_wrong_field',count(*) FROM task_issues ti JOIN action_tasks t ON t.id=ti.task_id JOIN observation_issues oi ON oi.id=ti.issue_id JOIN v_observation_context v ON v.observation_id=oi.observation_id WHERE t.field_id<>v.field_id
UNION ALL SELECT 'inspection_wrong_field',count(*) FROM ground_inspections g JOIN flights f ON f.id=g.flight_id WHERE g.field_id<>f.field_id
UNION ALL SELECT 'cancelled_with_images',count(*) FROM flights f JOIN image_records i ON i.flight_id=f.id WHERE f.status='cancelled';
SELECT 'flights' AS entity,count(*) FROM flights UNION ALL SELECT 'images',count(*) FROM image_records
UNION ALL SELECT 'observations',count(*) FROM observations UNION ALL SELECT 'tasks',count(*) FROM action_tasks
UNION ALL SELECT 'inspections',count(*) FROM ground_inspections;
SELECT status,count(*) FROM flights GROUP BY status ORDER BY status;
SELECT status,count(*) FROM action_tasks GROUP BY status ORDER BY status;
SELECT quality,count(*) FROM observations GROUP BY quality ORDER BY quality;
SELECT min(ndvi),max(ndvi),count(*) FILTER(WHERE ndvi IS NULL) AS missing_ndvi FROM observations;
SELECT count(*) FILTER(WHERE flight_id IS NULL) AS inspections_without_flight FROM ground_inspections;
