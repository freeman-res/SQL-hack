"""Integration tests. Requires a disposable database whose name ends with _test."""
import concurrent.futures
import csv
import json
import os
import secrets
import sys
import tempfile
import threading
import unittest
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from etl.load import FILES,load,counts,ImportFailure
from scripts.migrate import migrate
FIX=ROOT/'tests/fixtures'

class DatabaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dsn=os.environ['TEST_DATABASE_URL']
        with psycopg.connect(cls.dsn,autocommit=True) as c:
            db=c.execute('SELECT current_database()').fetchone()[0]
            if not db.endswith('_test'):
                raise RuntimeError('Refusing to reset a database not ending in _test')
            c.execute('DROP SCHEMA IF EXISTS staging,agro,agro_meta CASCADE')
        migrate(cls.dsn)
        cls.first=load(cls.dsn,FIX,FIX/'mapping.json',FIX/'expected.json')
        cls.role='agro_test_operator_'+secrets.token_hex(4)
        password=secrets.token_urlsafe(20)
        with psycopg.connect(cls.dsn,autocommit=True) as c:
            c.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(cls.role),sql.Literal(password)))
            c.execute(sql.SQL('GRANT agro_operator TO {}').format(sql.Identifier(cls.role)))
        cls.operator_dsn=make_conninfo(cls.dsn,user=cls.role,password=password)

    @classmethod
    def tearDownClass(cls):
        with psycopg.connect(cls.dsn,autocommit=True) as c:
            c.execute(sql.SQL('DROP ROLE {}').format(sql.Identifier(cls.role)))

    def setUp(self):
        self.c=psycopg.connect(self.dsn)
        self.c.execute('SET search_path=agro,pg_catalog')
        self.actor=self.c.execute("INSERT INTO users(login,password_hash,agronomist_id) SELECT 'test_actor','not-a-real-password',id FROM agronomists WHERE full_name='Test agronomist 1' RETURNING id").fetchone()[0]
        self.c.execute("INSERT INTO user_roles SELECT %s,id FROM roles WHERE code='agronomist'",(self.actor,))
        self.field=self.c.execute("SELECT id FROM fields WHERE code='TEST-P1'").fetchone()[0]
        self.other=self.c.execute("SELECT id FROM fields WHERE code='TEST-P2'").fetchone()[0]
        self.issue=self.c.execute('SELECT min(id) FROM observation_issues').fetchone()[0]
        self.task=self.c.execute("SELECT id FROM action_tasks WHERE code='TEST-T1'").fetchone()[0]

    def tearDown(self):
        self.c.rollback(); self.c.close()

    def fails(self,state,query,params=(),conn=None):
        c=conn or self.c
        with self.assertRaises(psycopg.Error) as caught:
            with c.transaction(): c.execute(query,params)
        self.assertEqual(caught.exception.sqlstate,state,str(caught.exception))

    def test_01_counts(self):
        expected=json.loads((FIX/'expected.json').read_text())
        actual=counts(self.c)
        self.assertEqual({k:actual.get(k,0) for k in expected},expected)

    def test_02_view_cardinality_and_fragment_quality(self):
        self.assertEqual(self.c.execute('SELECT count(*) FROM v_observation_context').fetchone()[0],6)
        self.assertEqual(self.c.execute('SELECT count(*) FROM v_task_context').fetchone()[0],4)
        self.assertGreater(self.c.execute('SELECT count(DISTINCT quality) FROM observations WHERE image_id=(SELECT min(id) FROM image_records)').fetchone()[0],1)

    def test_03_ndvi_range(self):
        self.fails('23514','UPDATE observations SET ndvi=1.2 WHERE id=(SELECT min(id) FROM observations)')
        self.c.execute('UPDATE observations SET ndvi=-1 WHERE id=(SELECT min(id) FROM observations)')
        self.c.execute('UPDATE observations SET ndvi=1 WHERE id=(SELECT min(id) FROM observations)')

    def test_04_duplicate_image(self):
        self.fails('23505','INSERT INTO image_records(flight_id,file_path,captured_at) SELECT flight_id,file_path,captured_at FROM image_records LIMIT 1')

    def test_05_duplicate_fragment(self):
        self.fails('23505','INSERT INTO observations(image_id,fragment_code,quality) SELECT image_id,fragment_code,quality FROM observations LIMIT 1')

    def test_06_missing_fk(self):
        self.fails('23503',"INSERT INTO flights(code,field_id,drone_id,pilot_id,started_at,status) SELECT 'bad-fk',-1,min(id),min(id),now(),'cancelled' FROM drones")

    def test_07_flight_time(self):
        self.fails('23514',"UPDATE flights SET ended_at=started_at-interval '1 second' WHERE code='TEST-F1'")

    def test_08_cancelled_images(self):
        self.fails('23514',"INSERT INTO image_records(flight_id,file_path,captured_at) SELECT id,'bad-image',now() FROM flights WHERE code='TEST-F3'")

    def test_09_cancel_flight_with_images(self):
        self.fails('23514',"UPDATE flights SET status='cancelled',ended_at=NULL WHERE code='TEST-F1'")

    def test_10_inspection_moisture(self):
        self.fails('23514','UPDATE ground_inspections SET moisture_pct=101')

    def test_11_inspection_field_insert_update(self):
        self.fails('23514','UPDATE ground_inspections SET field_id=%s WHERE flight_id IS NOT NULL',(self.other,))
        self.fails('23514',"INSERT INTO ground_inspections(code,field_id,flight_id,agronomist_id,inspected_on) SELECT 'bad-inspection',%s,flight_id,agronomist_id,inspected_on FROM ground_inspections WHERE flight_id IS NOT NULL",(self.other,))

    def test_12_task_wrong_field_atomic(self):
        before=self.c.execute('SELECT count(*) FROM action_tasks').fetchone()[0]
        self.fails('23514',"SELECT create_task(%s,%s,ARRAY[%s]::bigint[],'test','normal',CURRENT_DATE+1)",(self.actor,self.other,self.issue))
        self.assertEqual(self.c.execute('SELECT count(*) FROM action_tasks').fetchone()[0],before)

    def test_13_immutable_links(self):
        self.fails('23514',"UPDATE flights SET field_id=%s WHERE code='TEST-F1'",(self.other,))
        self.fails('23514','UPDATE action_tasks SET field_id=%s WHERE id=%s',(self.other,self.task))
        self.fails('23514',"UPDATE image_records SET flight_id=(SELECT id FROM flights WHERE code='TEST-F2') WHERE id=(SELECT min(id) FROM image_records)")
        self.fails('23514','UPDATE observations SET fragment_code=\'changed\' WHERE id=(SELECT min(id) FROM observations)')

    def test_14_invalid_transition(self):
        self.fails('23514',"SELECT set_task_status(%s,%s,'closed','result')",(self.actor,self.task))

    def test_15_close_requires_result(self):
        self.c.execute("SELECT set_task_status(%s,%s,'in_progress')",(self.actor,self.task))
        for result in [None,'','  ']:
            self.fails('23514',"SELECT set_task_status(%s,%s,'closed',%s)",(self.actor,self.task,result))

    def test_16_lifecycle_history_audit(self):
        self.c.execute('SET LOCAL ROLE agro_agronomist')
        t=self.c.execute("SELECT agro.create_task(%s,%s,ARRAY[%s]::bigint[],'Check field','high',CURRENT_DATE+1)",(self.actor,self.field,self.issue)).fetchone()[0]
        self.c.execute("SELECT agro.set_task_status(%s,%s,'in_progress')",(self.actor,t))
        self.c.execute("SELECT agro.set_task_status(%s,%s,'closed','Ground inspection completed')",(self.actor,t))
        history=self.c.execute('SELECT new_status,actor_id,event_kind FROM agro.task_status_history WHERE task_id=%s ORDER BY id',(t,)).fetchall()
        self.assertEqual([h[0] for h in history],['assigned','in_progress','closed'])
        self.assertTrue(all(h[1]==self.actor for h in history))
        self.assertEqual(self.c.execute('SELECT status FROM agro.observation_issues WHERE id=%s',(self.issue,)).fetchone()[0],'open')
        self.c.execute('RESET ROLE')
        self.assertEqual(self.c.execute("SELECT count(*) FROM audit_log WHERE object_table='action_tasks' AND object_id=%s",(t,)).fetchone()[0],3)

    def test_17_terminal_status(self):
        self.c.execute("SELECT set_task_status(%s,%s,'cancelled')",(self.actor,self.task))
        self.fails('23514',"SELECT set_task_status(%s,%s,'in_progress')",(self.actor,self.task))
        self.fails('23514',"UPDATE action_tasks SET action='changed' WHERE id=%s",(self.task,))

    def test_18_no_fake_import_history(self):
        rows=self.c.execute('SELECT old_status,event_kind,actor_id FROM task_status_history').fetchall()
        self.assertEqual(len(rows),4)
        self.assertTrue(all(r==(None,'import_snapshot',None) for r in rows))
        self.assertIsNone(self.c.execute("SELECT result FROM action_tasks WHERE code='TEST-T3'").fetchone()[0])

    def test_19_operator_permissions_real_login(self):
        with psycopg.connect(self.operator_dsn) as op:
            op.execute('SET LOCAL ROLE agro_operator')
            self.assertEqual(op.execute('SELECT count(*) FROM agro.v_task_context').fetchone()[0],4)
            self.fails('42501',"UPDATE agro.action_tasks SET status='closed'",conn=op)
            self.fails('42501',"SELECT agro.set_task_status(1,1,'in_progress')",conn=op)
            self.fails('42501','SET ROLE agro_importer',conn=op)
            self.fails('42501','SELECT password_hash FROM agro.users',conn=op)
            self.fails('42501','DELETE FROM agro.flights',conn=op)
            # Setting a custom import flag does not bypass SQL privileges.
            op.execute("SELECT set_config('agro.batch_id','1',true)")
            self.fails('42501',"INSERT INTO agro.action_tasks(code) VALUES('forged')",conn=op)

    def test_20_operator_valid_write(self):
        with psycopg.connect(self.operator_dsn) as op:
            op.execute('SET LOCAL ROLE agro_operator')
            op.execute("INSERT INTO agro.observations(image_id,fragment_code,quality,ndvi) SELECT min(id),'role-test','usable',0.2 FROM agro.image_records")
            op.rollback()

    def test_21_engineer_permissions(self):
        self.c.execute('SET LOCAL ROLE agro_engineer')
        self.c.execute("INSERT INTO agro.drones(code,name) VALUES('TEST-NEW','New test drone')")
        self.fails('42501','UPDATE agro.observations SET ndvi=0.1')
        self.fails('42501','DELETE FROM agro.drones')

    def test_22_no_direct_history_tampering(self):
        self.c.execute('SET LOCAL ROLE agro_agronomist')
        self.fails('42501','DELETE FROM agro.task_status_history')
        self.fails('42501',"UPDATE agro.action_tasks SET status='closed'")
        self.fails('42501',"SELECT agro.require_actor(%s)",(self.actor,))

    def test_23_repeat_import(self):
        result=load(self.dsn,FIX,FIX/'mapping.json',FIX/'expected.json')
        self.assertEqual(result['status'],'skipped')
        self.assertEqual(result['batch_id'],self.first['batch_id'])

    def changed_fixture(self,kind,change):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        target=Path(temp.name)
        for path in FIX.iterdir():
            if path.is_file(): (target/path.name).write_bytes(path.read_bytes())
        p=target/FILES[kind]
        with p.open(encoding='utf-8-sig',newline='') as f:
            reader=csv.DictReader(f,delimiter=';'); names=reader.fieldnames; rows=list(reader)
        change(rows)
        with p.open('w',encoding='utf-8-sig',newline='') as f:
            w=csv.DictWriter(f,fieldnames=names,delimiter=';'); w.writeheader(); w.writerows(rows)
        return target

    def test_24_failed_import_rolls_back_and_journals(self):
        before=counts(self.c)
        def change(rows):
            rows.append({**rows[0],'code':'TEST-NEW-FLIGHT'})
        target=self.changed_fixture('flights',change)
        with self.assertRaises(ImportFailure):
            load(self.dsn,target,target/'mapping.json',FIX/'expected.json')
        self.assertEqual(counts(self.c),before)
        failed=self.c.execute("SELECT id,error FROM import_batches WHERE status='failed' ORDER BY id DESC LIMIT 1").fetchone()
        self.assertIn('Control counts',failed[1]['message'])
        self.assertEqual(self.c.execute('SELECT count(*) FROM staging.raw_rows WHERE batch_id=%s',(failed[0],)).fetchone()[0],0)

    def test_25_conflicting_data_never_overwrites(self):
        target=self.changed_fixture('observations',lambda rows: rows[0].update(ndvi='0.7'))
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,target,target/'mapping.json')
        self.assertIn('Conflicting observations',str(exc.exception))
        self.assertIn('row',str(exc.exception))

    def test_26_changed_normal_conclusion_rejected(self):
        target=self.changed_fixture('observations',lambda rows: rows[-1].update(issue_name='Test issue 1'))
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,target,target/'mapping.json')
        self.assertIn('conclusion conflicts',str(exc.exception))

    def test_27_unknown_enum_rejected(self):
        target=self.changed_fixture('observations',lambda rows: rows[0].update(quality='unknown'))
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,target,target/'mapping.json')
        self.assertIn('Unknown quality',str(exc.exception))

    def test_28_duplicate_source_rejected(self):
        target=self.changed_fixture('tasks',lambda rows: rows.append(rows[0].copy()))
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,target,target/'mapping.json')
        self.assertIn('Duplicate source key',str(exc.exception))

    def test_29_missing_mapping_rejected(self):
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,FIX,ROOT/'etl/mapping.source.template.json')
        self.assertIn('configure required columns',str(exc.exception))

    def test_30_resolve_separate_from_task(self):
        self.c.execute('SELECT resolve_issue(%s,%s)',(self.actor,self.issue))
        self.assertEqual(self.c.execute('SELECT status FROM observation_issues WHERE id=%s',(self.issue,)).fetchone()[0],'resolved')
        self.assertEqual(self.c.execute('SELECT status FROM action_tasks WHERE id=%s',(self.task,)).fetchone()[0],'assigned')

    def test_31_due_date_utc(self):
        self.fails('23514',"UPDATE action_tasks SET due_date='2026-08-04' WHERE id=%s",(self.task,))

    def test_32_restrict_delete(self):
        # PostgreSQL 19 reports RESTRICT separately; prior versions use FK violation.
        expected='23001' if self.c.info.server_version >= 190000 else '23503'
        self.fails(expected,"DELETE FROM flights WHERE code='TEST-F1'")

    def test_33_no_public_function_execute(self):
        count=self.c.execute("SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace, LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='agro' AND a.grantee=0 AND a.privilege_type='EXECUTE'").fetchone()[0]
        self.assertEqual(count,0)

    def test_34_reapply_migrations(self):
        migrate(self.dsn)

    def test_35_no_issues_duplicates(self):
        self.fails('23505','INSERT INTO observation_issues(observation_id,issue_type_id) SELECT observation_id,issue_type_id FROM observation_issues LIMIT 1')

    def test_36_task_issue_update_validated(self):
        other_issue=self.c.execute('SELECT oi.id FROM observation_issues oi JOIN v_observation_context v ON v.observation_id=oi.observation_id WHERE v.field_id=%s',(self.other,)).fetchone()[0]
        self.fails('23514','UPDATE task_issues SET issue_id=%s WHERE task_id=%s',(other_issue,self.task))

    def test_37_close_date_required(self):
        self.fails('23514',"UPDATE action_tasks SET status='closed',result='test',closed_on=NULL WHERE code='TEST-T2'")

    def test_38_no_forged_import(self):
        self.c.execute("SELECT set_config('agro.batch_id','1',true)")
        self.fails('23514',"INSERT INTO action_tasks(code,field_id,created_by,action,priority,created_at,due_date,status,closed_on,source_batch_id) SELECT 'forged',field_id,created_by,action,priority,created_at,due_date,'closed',due_date,source_batch_id FROM action_tasks LIMIT 1")

    def test_39_concurrent_image_and_cancel(self):
        # Commit only this isolated test flight. Parent references are fixture rows.
        import time
        with psycopg.connect(self.dsn,autocommit=True) as setup:
            flight=setup.execute("INSERT INTO agro.flights(code,field_id,drone_id,pilot_id,started_at,ended_at,status) SELECT 'CONCURRENCY-F',field_id,drone_id,pilot_id,started_at,ended_at,status FROM agro.flights WHERE code='TEST-F1' RETURNING id").fetchone()[0]
        first=psycopg.connect(self.dsn)
        try:
            first.execute("INSERT INTO agro.image_records(flight_id,file_path,captured_at) VALUES(%s,'concurrency-test.tif',now())",(flight,))
            started=threading.Event()
            def cancel():
                with psycopg.connect(self.dsn,autocommit=True,application_name='agro_concurrency_test') as other:
                    other.execute("SET statement_timeout='5s'")
                    started.set()
                    try:
                        other.execute("UPDATE agro.flights SET status='cancelled',ended_at=NULL WHERE id=%s",(flight,))
                        return 'allowed'
                    except psycopg.Error as e: return e.sqlstate
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                future=pool.submit(cancel)
                self.assertTrue(started.wait(2))
                deadline=time.monotonic()+2
                blocked=False
                with psycopg.connect(self.dsn,autocommit=True) as monitor:
                    while time.monotonic()<deadline:
                        blocked=bool(monitor.execute("SELECT 1 FROM pg_stat_activity WHERE application_name='agro_concurrency_test' AND wait_event_type='Lock'").fetchone())
                        if blocked: break
                        time.sleep(0.02)
                first.commit()
                self.assertTrue(blocked,'Concurrent cancellation must wait for image insertion')
                self.assertEqual(future.result(timeout=6),'23514')
        finally:
            first.close()
            with psycopg.connect(self.dsn,autocommit=True) as cleanup:
                cleanup.execute('DELETE FROM agro.image_records WHERE flight_id=%s',(flight,))
                cleanup.execute('DELETE FROM agro.flights WHERE id=%s',(flight,))

    def test_40_ndvi_rounding_does_not_hide_invalid_source(self):
        target=self.changed_fixture('observations',lambda rows: rows[0].update(ndvi='1.0004'))
        with self.assertRaises(ImportFailure) as exc: load(self.dsn,target,target/'mapping.json')
        self.assertIn('NDVI outside',str(exc.exception))

    def test_41_upload_metadata_preserves_legacy_and_rejects_partial_rows(self):
        flight=self.c.execute('SELECT min(id) FROM flights').fetchone()[0]
        self.assertGreater(self.c.execute('SELECT count(*) FROM image_records WHERE original_name IS NULL').fetchone()[0],0)
        digest='a'*64
        values=(flight,f'uploads/{flight}/{digest}.png','photo.png',42,'image/png',digest)
        row=self.c.execute('''INSERT INTO image_records(flight_id,file_path,captured_at,original_name,
             size_bytes,content_type,sha256,uploaded_at) VALUES(%s,%s,now(),%s,%s,%s,%s,now())
             RETURNING original_name,size_bytes,sha256''',values).fetchone()
        self.assertEqual(row,('photo.png',42,digest))
        self.fails('23514','''INSERT INTO image_records(flight_id,file_path,captured_at,original_name)
             VALUES(%s,%s,now(),%s)''',(flight,'partial.png','partial.png'))
        self.fails('23514','''INSERT INTO image_records(flight_id,file_path,captured_at,original_name,
             size_bytes,content_type,sha256,uploaded_at) VALUES(%s,%s,now(),%s,%s,%s,%s,now())''',
             (flight,f'uploads/{flight}/{"b"*64}.png','wrong.png',-1,'image/png','b'*64))
        self.fails('23505','''INSERT INTO image_records(flight_id,file_path,captured_at)
             VALUES(%s,%s,now())''',(flight,f'uploads/{flight}/{digest}.png'))

    def test_42_verification_update_rechecks_evidence(self):
        self.c.execute("SELECT set_task_status(%s,%s,'in_progress')",(self.actor,self.task))
        self.c.execute("SELECT set_task_status(%s,%s,'closed','done')",(self.actor,self.task))
        agr=self.c.execute('SELECT agronomist_id FROM users WHERE id=%s',(self.actor,)).fetchone()[0]
        def inspection(code,field,days):
            return self.c.execute("INSERT INTO ground_inspections(code,field_id,agronomist_id,inspected_on) VALUES(%s,%s,%s,(now() AT TIME ZONE 'UTC')::date+%s) RETURNING id",(code,field,agr,days)).fetchone()[0]
        good=inspection('proof-good',self.field,1)
        other=inspection('proof-other',self.other,1)
        early=inspection('proof-early',self.field,0)
        self.c.execute('SET LOCAL ROLE agro_admin')
        proof=self.c.execute("INSERT INTO agro.task_verifications(task_id,inspection_id,outcome,author_id,evidence_at) VALUES(%s,%s,'improved',%s,now()) RETURNING id",(self.task,good,self.actor)).fetchone()[0]
        original=self.c.execute('SELECT evidence_at FROM agro.task_verifications WHERE id=%s',(proof,)).fetchone()[0]
        for invalid in [other,early]:
            self.fails('23514','UPDATE agro.task_verifications SET inspection_id=%s WHERE id=%s',(invalid,proof))
        self.fails('23514',"UPDATE agro.task_verifications SET task_id=(SELECT id FROM agro.action_tasks WHERE id<>%s AND status<>'closed' LIMIT 1) WHERE id=%s",(self.task,proof))
        self.fails('23514','UPDATE agro.task_verifications SET inspection_id=NULL,observation_id=(SELECT min(id) FROM agro.observations) WHERE id=%s',(proof,))
        self.fails('23514','UPDATE agro.task_verifications SET comparison_id=999999 WHERE id=%s',(proof,))
        self.c.execute("UPDATE agro.task_verifications SET note='checked',evidence_at='2000-01-01' WHERE id=%s",(proof,))
        self.assertEqual(self.c.execute('SELECT evidence_at FROM agro.task_verifications WHERE id=%s',(proof,)).fetchone()[0],original)
        self.assertEqual(self.c.execute("SELECT count(*) FROM agro.audit_log WHERE object_table='task_verifications' AND object_id=%s AND operation='UPDATE'",(proof,)).fetchone()[0],1)


class SecurityLoginTests(unittest.TestCase):
    """Use actual LOGIN connections: SET ROLE on a superuser is not sufficient."""
    @classmethod
    def setUpClass(cls):
        cls.dsn=os.environ['TEST_DATABASE_URL']
        if not conninfo_to_dict(cls.dsn)['dbname'].endswith('_test'):
            raise RuntimeError('Refusing non-test database')
        suffix=secrets.token_hex(4)
        cls.names=['direct_'+suffix,'other_'+suffix,'unbound_'+suffix,'service_'+suffix]
        cls.password=secrets.token_urlsafe(24)
        cls.actors=[]
        with psycopg.connect(cls.dsn) as c:
            for i,name in enumerate(cls.names):
                c.execute(sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(sql.Identifier(name),sql.Literal(cls.password)))
                c.execute(sql.SQL('GRANT {} TO {}').format(sql.Identifier('agro_admin' if i==3 else 'agro_agronomist'),sql.Identifier(name)))
                if i<2:
                    agr=c.execute('INSERT INTO agro.agronomists(full_name) VALUES(%s) RETURNING id',(name,)).fetchone()[0]
                    actor=c.execute('INSERT INTO agro.users(login,password_hash,agronomist_id) VALUES(%s,%s,%s) RETURNING id',(name,'test-not-used',agr)).fetchone()[0]
                    c.execute("INSERT INTO agro.user_roles SELECT %s,id FROM agro.roles WHERE code='agronomist'",(actor,))
                    cls.actors.append(actor)
            cls.field,cls.issue=c.execute('SELECT field_id,oi.id FROM agro.observation_issues oi JOIN agro.v_observation_context v ON v.observation_id=oi.observation_id ORDER BY oi.id LIMIT 1').fetchone()

    @classmethod
    def tearDownClass(cls):
        with psycopg.connect(cls.dsn) as c:
            for name in cls.names:
                c.execute(sql.SQL('DROP ROLE {}').format(sql.Identifier(name)))

    def connect(self,index):
        return psycopg.connect(make_conninfo(self.dsn,user=self.names[index],password=self.password))

    def denied(self,c,query,args):
        with self.assertRaises(psycopg.Error) as caught:
            with c.transaction(): c.execute(query,args)
        self.assertEqual(caught.exception.sqlstate,'42501')

    def test_direct_login_cannot_impersonate(self):
        with self.connect(0) as c:
            own,other=self.actors
            c.execute('SET LOCAL ROLE agro_agronomist')
            c.execute("SELECT set_config('agro.actor_id',%s,true)",(str(other),))
            create="SELECT agro.create_task(%s,%s,ARRAY[%s]::bigint[],'SQL check','normal',CURRENT_DATE+1)"
            self.denied(c,create,(other,self.field,self.issue))
            task=c.execute(create,(own,self.field,self.issue)).fetchone()[0]
            self.denied(c,"SELECT agro.set_task_status(%s,%s,'in_progress')",(other,task))
            self.denied(c,'SELECT agro.resolve_issue(%s,%s)',(other,self.issue))
            c.execute("SELECT agro.set_task_status(%s,%s,'in_progress')",(own,task))
            self.assertEqual(c.execute('SELECT DISTINCT actor_id FROM agro.task_status_history WHERE task_id=%s',(task,)).fetchall(),[(own,)])
            c.rollback()

    def test_unbound_login_fails_closed(self):
        with self.connect(2) as c:
            self.denied(c,"SELECT agro.create_task(%s,%s,ARRAY[%s]::bigint[],'SQL check','normal',CURRENT_DATE+1)",(self.actors[0],self.field,self.issue))

    def test_trusted_service_can_route_active_actor(self):
        with self.connect(3) as c:
            actor=self.actors[1]
            task=c.execute("SELECT agro.create_task(%s,%s,ARRAY[%s]::bigint[],'API check','normal',CURRENT_DATE+1)",(actor,self.field,self.issue)).fetchone()[0]
            self.assertEqual(c.execute('SELECT actor_id FROM agro.task_status_history WHERE task_id=%s',(task,)).fetchone()[0],actor)
            c.execute('UPDATE agro.users SET active=false WHERE id=%s',(actor,))
            self.denied(c,"SELECT agro.set_task_status(%s,%s,'in_progress')",(actor,task))
            c.rollback()

if __name__=='__main__': unittest.main(verbosity=2)
