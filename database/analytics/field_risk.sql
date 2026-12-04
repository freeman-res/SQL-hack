-- Parameter: as_of (date). Computes all five AgroRisk factors in PostgreSQL.
-- Imported task snapshots describe 2026-08-31; their import timestamp is not a transition.
WITH params AS (SELECT %s::date AS as_of),
ranked_flights AS (
 SELECT fl.id, fl.field_id,
        row_number() OVER (PARTITION BY fl.field_id ORDER BY fl.started_at DESC, fl.id DESC) AS position
 FROM agro.flights fl CROSS JOIN params p
 WHERE fl.status='completed' AND (fl.started_at AT TIME ZONE 'UTC')::date <= p.as_of
),
fragments AS (
 SELECT rf.field_id, rf.position, o.id, o.ndvi, o.quality,
        EXISTS(SELECT 1 FROM agro.observation_issues oi WHERE oi.observation_id=o.id) AS has_issue
 FROM ranked_flights rf JOIN agro.image_records im ON im.flight_id=rf.id
 JOIN agro.observations o ON o.image_id=im.id
 WHERE rf.position <= 2 AND o.quality <> 'retake'
),
flight_factors AS (
 SELECT f.id AS field_id,
        CASE WHEN count(fr.id) FILTER (WHERE fr.position=1 AND fr.ndvi IS NOT NULL)>0
             THEN 100.0*count(fr.id) FILTER (WHERE fr.position=1 AND fr.ndvi<0.35)
                  /count(fr.id) FILTER (WHERE fr.position=1 AND fr.ndvi IS NOT NULL) END AS low_ndvi,
        CASE WHEN avg(fr.ndvi) FILTER (WHERE fr.position=1) IS NOT NULL
                   AND avg(fr.ndvi) FILTER (WHERE fr.position=2) IS NOT NULL
             THEN least(100.0,greatest(0.0,100.0*(avg(fr.ndvi) FILTER (WHERE fr.position=2)
                          -avg(fr.ndvi) FILTER (WHERE fr.position=1))/0.20)) END AS ndvi_drop,
        CASE WHEN count(fr.id) FILTER (WHERE fr.position=1)>0
             THEN 100.0*count(fr.id) FILTER (WHERE fr.position=1 AND fr.has_issue)
                  /count(fr.id) FILTER (WHERE fr.position=1) END AS issue_share
 FROM agro.fields f LEFT JOIN fragments fr ON fr.field_id=f.id GROUP BY f.id
),
task_at AS (
 SELECT t.field_id,t.due_date,
        coalesce((SELECT h.new_status FROM agro.task_status_history h CROSS JOIN params p
                  WHERE h.task_id=t.id AND h.event_kind<>'import_snapshot'
                    AND h.changed_at < ((p.as_of+1)::timestamp AT TIME ZONE 'UTC')
                  ORDER BY h.changed_at DESC,h.id DESC LIMIT 1),
                 (SELECT h.new_status FROM agro.task_status_history h
                  WHERE h.task_id=t.id AND h.event_kind='import_snapshot' ORDER BY h.id LIMIT 1),
                 t.status) AS status
 FROM agro.action_tasks t CROSS JOIN params p
 WHERE (t.source_batch_id IS NOT NULL AND p.as_of >= DATE '2026-08-31')
    OR (t.source_batch_id IS NULL AND (t.created_at AT TIME ZONE 'UTC')::date <= p.as_of)
),
task_factors AS (
 SELECT f.id AS field_id,
        CASE WHEN count(t.field_id) FILTER (WHERE t.status IN ('assigned','in_progress'))=0 THEN 0.0
             ELSE 100.0*count(t.field_id) FILTER (WHERE t.status IN ('assigned','in_progress') AND t.due_date<p.as_of)
                   /count(t.field_id) FILTER (WHERE t.status IN ('assigned','in_progress')) END AS overdue
 FROM agro.fields f CROSS JOIN params p LEFT JOIN task_at t ON t.field_id=f.id
 GROUP BY f.id,p.as_of
),
ground_factors AS (
 SELECT f.id AS field_id,
        CASE WHEN position('стресс' in lower(i.assessment)) > 0 THEN 100.0
             WHEN position('неоднород' in lower(i.assessment)) > 0 THEN 50.0
             WHEN position('норм' in lower(i.assessment)) > 0 OR position('соответствует фазе' in lower(i.assessment)) > 0 THEN 0.0
             ELSE NULL END AS ground
 FROM agro.fields f CROSS JOIN params p
 LEFT JOIN LATERAL (SELECT gi.assessment FROM agro.ground_inspections gi
                    WHERE gi.field_id=f.id AND gi.inspected_on<=p.as_of
                    ORDER BY gi.inspected_on DESC,gi.id DESC LIMIT 1) i ON true
),
factor_values AS (
 SELECT f.id AS field_id,ff.low_ndvi,ff.ndvi_drop,ff.issue_share,tf.overdue,gf.ground
 FROM agro.fields f JOIN flight_factors ff ON ff.field_id=f.id
 JOIN task_factors tf ON tf.field_id=f.id JOIN ground_factors gf ON gf.field_id=f.id
),
weighted AS (
 SELECT v.field_id, sum(x.weight*x.value) AS weighted_sum,
        sum(x.weight) AS available_weight
 FROM factor_values v CROSS JOIN LATERAL
      (VALUES (v.low_ndvi,30),(v.ndvi_drop,25),(v.issue_share,20),(v.overdue,15),(v.ground,10)) x(value,weight)
 WHERE x.value IS NOT NULL GROUP BY v.field_id
)
SELECT v.*, round(w.weighted_sum/nullif(w.available_weight,0))::int AS score,
       coalesce(w.available_weight,0)::numeric/100 AS coverage
FROM factor_values v LEFT JOIN weighted w ON w.field_id=v.field_id ORDER BY v.field_id;
