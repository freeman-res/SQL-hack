REVOKE ALL ON ALL TABLES IN SCHEMA agro,staging FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA agro FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA agro FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agro_owner IN SCHEMA agro REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agro_owner IN SCHEMA agro REVOKE ALL ON TABLES FROM PUBLIC;
GRANT USAGE ON SCHEMA agro TO agro_admin,agro_importer,agro_agronomist,agro_engineer,agro_operator;
GRANT USAGE ON SCHEMA staging TO agro_importer,agro_admin;
GRANT SELECT ON agro.farms,agro.crops,agro.fields,agro.drones,agro.pilots,agro.agronomists,agro.issue_types,
 agro.flights,agro.image_records,agro.observations,agro.observation_issues,agro.action_tasks,agro.task_issues,
 agro.ground_inspections,agro.task_status_history,agro.v_observation_context,agro.v_task_context
 TO agro_agronomist,agro_engineer,agro_operator;
GRANT INSERT,UPDATE ON agro.flights,agro.image_records,agro.observations TO agro_operator;
GRANT INSERT(observation_id,issue_type_id) ON agro.observation_issues TO agro_operator;
GRANT INSERT,UPDATE ON agro.drones TO agro_engineer;
GRANT INSERT,UPDATE ON agro.ground_inspections TO agro_agronomist;
GRANT USAGE ON SEQUENCE agro.flights_id_seq,agro.image_records_id_seq,agro.observations_id_seq,agro.observation_issues_id_seq TO agro_operator;
GRANT USAGE ON SEQUENCE agro.drones_id_seq TO agro_engineer;
GRANT USAGE ON SEQUENCE agro.ground_inspections_id_seq TO agro_agronomist;
GRANT EXECUTE ON FUNCTION agro.create_task(bigint,bigint,bigint[],text,text,date),
 agro.set_task_status(bigint,bigint,text,text,text),agro.resolve_issue(bigint,bigint) TO agro_agronomist,agro_admin;
GRANT SELECT ON ALL TABLES IN SCHEMA agro TO agro_importer;
GRANT INSERT ON agro.farms,agro.crops,agro.fields,agro.drones,agro.pilots,agro.agronomists,agro.issue_types,
 agro.flights,agro.image_records,agro.observations,agro.observation_issues,agro.action_tasks,agro.task_issues,
 agro.ground_inspections,agro.import_batches TO agro_importer;
GRANT UPDATE ON agro.import_batches TO agro_importer;
GRANT INSERT,SELECT ON staging.raw_rows TO agro_importer;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA agro TO agro_importer;
GRANT ALL ON ALL TABLES IN SCHEMA agro,staging TO agro_admin;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA agro TO agro_admin;
-- agro_admin is an application administrator, not the schema owner or a superuser.
