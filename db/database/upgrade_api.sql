-- Additive psql upgrade for an existing database. Migrations are forward-only.
\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(1762026001);
SET LOCAL ROLE agro_owner;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/005_api_integration.sql' AND checksum<>'60fde9e94c39e7b16f459108cf8d78d20ed18f071c4f7e55ad007f51cb5ab7ed') THEN
  RAISE EXCEPTION 'Applied API migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/005_api_integration.sql') AS apply_api \gset
\if :apply_api
\ir schema/005_api_integration.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/005_api_integration.sql','60fde9e94c39e7b16f459108cf8d78d20ed18f071c4f7e55ad007f51cb5ab7ed');
\endif
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/006_image_delete.sql' AND checksum<>'4800a9fb752772a0cd1a641b54da91a29a3185febb3708a48bbeca593ffb9cf4') THEN
  RAISE EXCEPTION 'Applied image deletion migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/006_image_delete.sql') AS apply_image_delete \gset
\if :apply_image_delete
\ir schema/006_image_delete.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/006_image_delete.sql','4800a9fb752772a0cd1a641b54da91a29a3185febb3708a48bbeca593ffb9cf4');
\endif
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/007_image_upload_metadata.sql' AND checksum<>'7a86b06c56286db59d6860dbfbca779a3668f209c287de4b25830048315ff5c4') THEN
  RAISE EXCEPTION 'Applied image upload metadata migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/007_image_upload_metadata.sql') AS apply_image_metadata \gset
\if :apply_image_metadata
\ir schema/007_image_upload_metadata.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/007_image_upload_metadata.sql','7a86b06c56286db59d6860dbfbca779a3668f209c287de4b25830048315ff5c4');
\endif
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/008_analysis_workflow.sql' AND checksum<>'cb696193a84569779b3a8d16608db5663f7403ee944778695f0d538e226a70eb') THEN
  RAISE EXCEPTION 'Applied analysis workflow migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/008_analysis_workflow.sql') AS apply_analysis_workflow \gset
\if :apply_analysis_workflow
\ir schema/008_analysis_workflow.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/008_analysis_workflow.sql','cb696193a84569779b3a8d16608db5663f7403ee944778695f0d538e226a70eb');
\endif
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/009_geo_provenance_audit.sql' AND checksum<>'60baaf2f51ec1dde60a5afaf61a709b25bccc49a005706781d73d0760a3fadf4') THEN
  RAISE EXCEPTION 'Applied geo provenance migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/009_geo_provenance_audit.sql') AS apply_geo_provenance \gset
\if :apply_geo_provenance
\ir schema/009_geo_provenance_audit.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/009_geo_provenance_audit.sql','60baaf2f51ec1dde60a5afaf61a709b25bccc49a005706781d73d0760a3fadf4');
\endif
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/010_sql_actor_and_verification_updates.sql' AND checksum<>'078a8f0cae91a8e937818aa605ae3da30f66b5194306713b0e92244ac3696ba8') THEN
  RAISE EXCEPTION 'Applied SQL security migration has changed';
 END IF;
END $$;
SELECT NOT EXISTS(SELECT 1 FROM agro_meta.migrations WHERE name='schema/010_sql_actor_and_verification_updates.sql') AS apply_sql_security \gset
\if :apply_sql_security
\ir schema/010_sql_actor_and_verification_updates.sql
INSERT INTO agro_meta.migrations(name,checksum) VALUES('schema/010_sql_actor_and_verification_updates.sql','078a8f0cae91a8e937818aa605ae3da30f66b5194306713b0e92244ac3696ba8');
\endif
COMMIT;
