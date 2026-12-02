SET search_path = agro, pg_catalog;

-- Q05: динамика NDVI по рейсам; без геометрии это среднее поля, а не одного участка.
WITH means AS (
 SELECT fl.field_id, fl.id AS flight_id, fl.started_at,
        AVG(o.ndvi) FILTER (WHERE o.quality IN ('usable','cloudy')) AS mean_ndvi
 FROM flights fl JOIN image_records im ON im.flight_id=fl.id
 JOIN observations o ON o.image_id=im.id WHERE fl.status='completed'
 GROUP BY fl.field_id, fl.id, fl.started_at)
SELECT *, LAG(mean_ndvi) OVER (PARTITION BY field_id ORDER BY started_at, flight_id) AS previous_mean
FROM means ORDER BY field_id, started_at;

-- Q06: падение среднего более 0.20 между последовательными рейсами.
WITH means AS (
 SELECT fl.field_id, fl.id, fl.started_at, AVG(o.ndvi) FILTER (WHERE o.quality IN ('usable','cloudy')) AS mean_ndvi
 FROM flights fl JOIN image_records im ON im.flight_id=fl.id JOIN observations o ON o.image_id=im.id
 WHERE fl.status='completed' GROUP BY fl.field_id, fl.id, fl.started_at),
history AS (SELECT *, LAG(mean_ndvi) OVER (PARTITION BY field_id ORDER BY started_at, id) AS previous_mean FROM means)
SELECT * FROM history WHERE previous_mean - mean_ndvi > 0.20 ORDER BY previous_mean - mean_ndvi DESC;

-- Q07: открытые проблемы без действующих поручений.
SELECT oi.id AS issue_id, fl.field_id, o.id AS observation_id
FROM observation_issues oi JOIN observations o ON o.id=oi.observation_id
JOIN image_records im ON im.id=o.image_id JOIN flights fl ON fl.id=im.flight_id
WHERE oi.status='open' AND NOT EXISTS (
 SELECT 1 FROM task_issues ti JOIN action_tasks t ON t.id=ti.task_id
 WHERE ti.issue_id=oi.id AND t.status IN ('assigned','in_progress'));

-- Q08: проблемы по культурам.
SELECT c.name, it.name AS issue, COUNT(*) AS count
FROM observation_issues oi JOIN issue_types it ON it.id=oi.issue_type_id
JOIN observations o ON o.id=oi.observation_id JOIN image_records im ON im.id=o.image_id
JOIN flights fl ON fl.id=im.flight_id JOIN fields f ON f.id=fl.field_id
JOIN crops c ON c.id=f.crop_id GROUP BY c.id,c.name,it.id,it.name ORDER BY count DESC;

-- Q09: хозяйства, поля и наблюдения.
SELECT farm.name, COUNT(DISTINCT f.id) AS fields_count, COUNT(DISTINCT o.id) AS observations_count
FROM farms farm LEFT JOIN fields f ON f.farm_id=farm.id LEFT JOIN flights fl ON fl.field_id=f.id
LEFT JOIN image_records im ON im.flight_id=fl.id LEFT JOIN observations o ON o.image_id=im.id
GROUP BY farm.id,farm.name ORDER BY farm.name;

-- Q10: повторные типы проблем на одном поле в разных рейсах.
SELECT fl.field_id, oi.issue_type_id, COUNT(DISTINCT fl.id) AS flights_count
FROM observation_issues oi JOIN observations o ON o.id=oi.observation_id
JOIN image_records im ON im.id=o.image_id JOIN flights fl ON fl.id=im.flight_id
GROUP BY fl.field_id,oi.issue_type_id HAVING COUNT(DISTINCT fl.id)>1;

-- Q11: выполненные и отменённые рейсы.
SELECT f.code, COUNT(*) FILTER (WHERE fl.status='completed') AS completed,
       COUNT(*) FILTER (WHERE fl.status='cancelled') AS cancelled
FROM fields f LEFT JOIN flights fl ON fl.field_id=f.id GROUP BY f.id,f.code ORDER BY f.code;

-- Q12: налёт по дрону (минуты).
SELECT d.code, COUNT(fl.id) AS flights_count,
       ROUND(COALESCE(SUM(EXTRACT(EPOCH FROM fl.ended_at-fl.started_at) / 60)
             FILTER (WHERE fl.status='completed'),0)::numeric,1) AS flight_minutes
FROM drones d LEFT JOIN flights fl ON fl.drone_id=d.id GROUP BY d.id,d.code ORDER BY d.code;

-- Q13: качество фрагментов.
SELECT quality, COUNT(*) AS fragments FROM observations GROUP BY quality ORDER BY quality;

-- Q14: длительность поручений до закрытия (дни).
SELECT code, closed_on-(created_at AT TIME ZONE 'UTC')::date AS days_to_close FROM action_tasks
WHERE status='closed' AND closed_on IS NOT NULL ORDER BY days_to_close DESC;

-- Q15: просрочка открытых поручений на фиксированном срезе.
WITH p AS (SELECT DATE '2026-08-31' AS as_of)
SELECT t.field_id, COUNT(*) FILTER (WHERE t.due_date < p.as_of) AS overdue,
       COUNT(*) AS open_count
FROM action_tasks t CROSS JOIN p WHERE t.status IN ('assigned','in_progress')
GROUP BY t.field_id,p.as_of ORDER BY overdue DESC;

-- Q16: NDVI и наземная влажность по явной ссылке на рейс.
SELECT gi.code, gi.moisture_pct, AVG(o.ndvi) FILTER (WHERE o.quality IN ('usable','cloudy')) AS mean_ndvi
FROM ground_inspections gi JOIN flights fl ON fl.id=gi.flight_id
LEFT JOIN image_records im ON im.flight_id=fl.id LEFT JOIN observations o ON o.image_id=im.id
GROUP BY gi.id,gi.code,gi.moisture_pct ORDER BY gi.code;

-- Q17: дата последнего выполненного рейса.
SELECT f.code, MAX(fl.started_at) FILTER (WHERE fl.status='completed') AS last_flight
FROM fields f LEFT JOIN flights fl ON fl.field_id=f.id GROUP BY f.id,f.code ORDER BY f.code;

-- Q18: нет рейса больше 30 дней на дату среза.
WITH p AS (SELECT DATE '2026-08-31' AS as_of)
SELECT f.code, MAX(fl.started_at::date) AS last_flight
FROM fields f LEFT JOIN flights fl ON fl.field_id=f.id AND fl.status='completed'
 AND fl.started_at::date <= (SELECT as_of FROM p)
GROUP BY f.id,f.code HAVING MAX(fl.started_at::date) IS NULL
 OR (SELECT as_of FROM p)-MAX(fl.started_at::date)>30;

-- Q19: ближайшие рейсы до и после закрытия поручения на том же поле.
SELECT t.code, before_f.code AS before_flight, after_f.code AS after_flight,
       before_f.started_at AS before_at, after_f.started_at AS after_at
FROM action_tasks t
LEFT JOIN LATERAL (SELECT code,started_at FROM flights WHERE field_id=t.field_id
 AND status='completed' AND started_at::date<=t.closed_on ORDER BY started_at DESC,id DESC LIMIT 1) before_f ON true
LEFT JOIN LATERAL (SELECT code,started_at FROM flights WHERE field_id=t.field_id
 AND status='completed' AND started_at::date>t.closed_on ORDER BY started_at,id LIMIT 1) after_f ON true
WHERE t.closed_on IS NOT NULL;

-- Q20: доля фрагментов с открытой проблемой в последнем рейсе поля.
WITH last_flight AS (
 SELECT DISTINCT ON (field_id) id,field_id FROM flights WHERE status='completed'
 ORDER BY field_id,started_at DESC,id DESC)
SELECT lf.field_id, COUNT(DISTINCT o.id) FILTER (WHERE o.quality<>'retake') AS valid_fragments,
       COUNT(DISTINCT o.id) FILTER (WHERE o.quality<>'retake' AND oi.id IS NOT NULL) AS affected_fragments
FROM last_flight lf LEFT JOIN image_records im ON im.flight_id=lf.id
LEFT JOIN observations o ON o.image_id=im.id
LEFT JOIN observation_issues oi ON oi.observation_id=o.id AND oi.status='open'
GROUP BY lf.field_id ORDER BY lf.field_id;
