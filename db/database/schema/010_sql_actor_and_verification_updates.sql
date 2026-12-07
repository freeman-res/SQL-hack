-- Direct agronomist LOGINs must have the same name as their agro.users login.
-- Only trusted agro_admin sessions (including the API service) may route actors.
-- session_user survives SET ROLE and SECURITY DEFINER; current_user does not.
SET search_path=agro,pg_catalog;
CREATE OR REPLACE FUNCTION require_actor(p_actor bigint) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agro AS $$
DECLARE a bigint;
BEGIN
 SELECT u.agronomist_id INTO a FROM agro.users u
 WHERE u.id=p_actor AND u.active
   AND (u.login=session_user::text OR pg_has_role(session_user,'agro_admin','MEMBER'))
   AND EXISTS(SELECT 1 FROM agro.user_roles ur JOIN agro.roles r ON r.id=ur.role_id
              WHERE ur.user_id=u.id AND r.code IN ('agronomist','admin'));
 IF NOT FOUND OR a IS NULL THEN
  RAISE EXCEPTION 'active agronomist bound to database login required' USING ERRCODE='42501';
 END IF;
 PERFORM set_config('agro.actor_id',p_actor::text,true);
 RETURN a;
END $$;

-- Recheck field, closure time and optional comparison on every mutation.
-- check_verification also derives evidence_at instead of trusting caller input.
DROP TRIGGER verification_proof ON task_verifications;
CREATE TRIGGER verification_proof BEFORE INSERT OR UPDATE ON task_verifications
 FOR EACH ROW EXECUTE FUNCTION check_verification();
