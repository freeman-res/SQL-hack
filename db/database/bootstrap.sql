-- Run by a database administrator. No passwords or LOGIN accounts are created.
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['agro_owner','agro_admin','agro_importer','agro_agronomist','agro_engineer','agro_operator'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE',r); END IF;
 END LOOP;
END $$;
CREATE SCHEMA IF NOT EXISTS agro AUTHORIZATION agro_owner;
CREATE SCHEMA IF NOT EXISTS staging AUTHORIZATION agro_owner;
CREATE SCHEMA IF NOT EXISTS agro_meta AUTHORIZATION agro_owner;
REVOKE ALL ON SCHEMA agro,staging,agro_meta FROM PUBLIC;
