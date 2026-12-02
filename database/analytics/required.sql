SET search_path = agro, pg_catalog;

-- Q01: открытые проблемы по полям. Статус задачи не подтверждает устранение проблемы.
SELECT f.id AS field_id, f.code AS field_code, COUNT(oi.id) AS open_issues
FROM fields f
LEFT JOIN flights fl ON fl.field_id = f.id
LEFT JOIN image_records im ON im.flight_id = fl.id
LEFT JOIN observations o ON o.image_id = im.id
LEFT JOIN observation_issues oi ON oi.observation_id = o.id AND oi.status = 'open'
GROUP BY f.id, f.code ORDER BY open_issues DESC, f.code;

-- Q02: фрагменты ниже учебного порога. retake исключён.
WITH params AS (SELECT 0.35::numeric AS threshold)
SELECT f.code AS field_code, fl.code AS flight_code, im.file_path,
       o.id AS observation_id, o.fragment_code, o.ndvi, o.quality
FROM observations o
JOIN image_records im ON im.id = o.image_id
JOIN flights fl ON fl.id = im.flight_id
JOIN fields f ON f.id = fl.field_id
CROSS JOIN params p
WHERE o.ndvi < p.threshold AND o.quality IN ('usable', 'cloudy')
ORDER BY o.ndvi, o.id;

-- Q03: подставить ID наблюдения в params.
WITH params AS (SELECT 1::bigint AS observation_id)
SELECT fl.code AS flight_code, im.file_path, d.code AS drone_code,
       p.full_name AS pilot_name, o.fragment_code, o.ndvi
FROM observations o JOIN image_records im ON im.id = o.image_id
JOIN flights fl ON fl.id = im.flight_id
JOIN drones d ON d.id = fl.drone_id JOIN pilots p ON p.id = fl.pilot_id
JOIN params x ON x.observation_id = o.id;

-- Q04: просрочено более 7 дней на дату среза.
WITH params AS (SELECT DATE '2026-08-31' AS as_of, 7::int AS days)
SELECT t.id, t.code, t.due_date, p.as_of - t.due_date AS days_overdue
FROM action_tasks t CROSS JOIN params p
WHERE t.status IN ('assigned', 'in_progress') AND p.as_of - t.due_date > p.days
ORDER BY days_overdue DESC, t.id;
