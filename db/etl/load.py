"""Atomic import, explicit header mappings, no guessed business data."""
import argparse
import csv
import hashlib
import json
import os
import sys
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from zoneinfo import ZoneInfo

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

FILES = {'flights':'01_оперативные_рапорты.csv', 'observations':'02_результаты_дешифровки.csv',
         'tasks':'03_полевые_поручения.csv', 'inspections':'04_акты_наземных_обходов.csv'}
REQUIRED = {
 'flights': ['code','field_name','farm_name','field_code','crop_name','field_area_ha','drone_code','drone_name','pilot_name','started_at','status'],
 'observations':['flight_code','file_path','captured_at','fragment_code','quality','issue_name','control_priority'],
 'tasks':['code','field_name','author_name','action','priority','created_at','due_date','status','flight_code','file_path','fragment_code','issue_name'],
 'inspections':['code','field_name','farm_name','agronomist_name','inspected_on'],
}
FIELDS = {
 'flights': REQUIRED['flights']+['ended_at','route_code','shift','report_code','dispatcher_note','reported_image_count'],
 'observations': REQUIRED['observations']+['archive_folder','area_ha','ndvi','field_name','farm_name','pilot_name'],
 'tasks': REQUIRED['tasks']+['farm_name','closed_on','result'],
 'inspections': REQUIRED['inspections']+['flight_code','growth_stage','moisture_pct','assessment','recommendation'],
}
TABLES = ['farms','fields','crops','drones','pilots','agronomists','flights','image_records','observations','observation_issues','action_tasks','task_issues','ground_inspections','issue_types']

class ImportFailure(ValueError):
    pass

def digest(data):
    return hashlib.sha256(data).hexdigest()

def clean(v):
    if v is None:
        return None
    v = v.strip()
    return None if v in ('', '—') else v

def number(v):
    if v is None:
        return None
    try:
        n = Decimal(v)
    except InvalidOperation as exc:
        raise ImportFailure(f'Invalid decimal: {v!r}') from exc
    if not n.is_finite():
        raise ImportFailure(f'Non-finite decimal: {v!r}')
    return n

def day(v, cfg):
    if v is None:
        return None
    for fmt in cfg.get('date_formats',['%Y-%m-%d']):
        try:
            return datetime.strptime(v,fmt).date()
        except ValueError:
            pass
    raise ImportFailure(f'Invalid date: {v!r}')

def instant(v,cfg):
    if v is None:
        return None
    try:
        dt = datetime.fromisoformat(v.replace('Z','+00:00'))
    except ValueError:
        dt = None
        for fmt in cfg.get('timestamp_formats',[]):
            try:
                dt=datetime.strptime(v,fmt)
                break
            except ValueError:
                pass
    if dt is None:
        raise ImportFailure(f'Invalid timestamp: {v!r}')
    if dt.tzinfo is None:
        if not cfg.get('naive_timestamp_timezone'):
            raise ImportFailure('Timestamp has no timezone; configure naive_timestamp_timezone explicitly')
        dt=dt.replace(tzinfo=ZoneInfo(cfg['naive_timestamp_timezone']))
    return dt.astimezone(timezone.utc)

def enum(cfg,kind,value):
    try:
        return cfg['values'][kind][value]
    except KeyError as exc:
        raise ImportFailure(f'Unknown {kind}: {value!r}') from exc

def counts(conn):
    result = {t:conn.execute(sql.SQL('SELECT count(*) FROM agro.{}').format(sql.Identifier(t))).fetchone()[0] for t in TABLES}
    for table,col,prefix in [('flights','status','flights'),('action_tasks','status','tasks'),('observations','quality','quality')]:
        for v,n in conn.execute(sql.SQL('SELECT {},count(*) FROM agro.{} GROUP BY {}').format(sql.Identifier(col),sql.Identifier(table),sql.Identifier(col))):
            result[f'{prefix}.{v}']=n
    result['inspections.with_flight']=conn.execute('SELECT count(*) FROM agro.ground_inspections WHERE flight_id IS NOT NULL').fetchone()[0]
    result['inspections.without_flight']=result['ground_inspections']-result['inspections.with_flight']
    result['observations.with_issue']=conn.execute('SELECT count(DISTINCT observation_id) FROM agro.observation_issues').fetchone()[0]
    result['tasks.with_issue']=conn.execute('SELECT count(DISTINCT task_id) FROM agro.task_issues').fetchone()[0]
    return result

class Loader:
    def __init__(self,conn,cfg,batch):
        self.c,self.cfg,self.batch=conn,cfg,batch
        self.location={}
        self.seen={}

    def stable(self,table,key,values):
        """Existing natural key must have identical significant values. Never overwrite."""
        values={**key,**values}
        where=sql.SQL(' AND ').join(sql.SQL('{} IS NOT DISTINCT FROM %s').format(sql.Identifier(k)) for k in key)
        row=self.c.execute(sql.SQL('SELECT id,{} FROM agro.{} WHERE {}').format(
            sql.SQL(',').join(map(sql.Identifier,values)),sql.Identifier(table),where),list(key.values())).fetchone()
        if row:
            old=dict(zip(values,row[1:]))
            # source_batch_id is provenance of first import, not a business value.
            different=[k for k,v in values.items() if k!='source_batch_id' and old[k]!=v]
            if different:
                raise ImportFailure(f'Conflicting {table} natural key {key}; columns: {different}')
            return row[0]
        q=sql.SQL('INSERT INTO agro.{} ({}) VALUES ({}) RETURNING id').format(sql.Identifier(table),
            sql.SQL(',').join(map(sql.Identifier,values)),sql.SQL(',').join(sql.Placeholder() for _ in values))
        return self.c.execute(q,list(values.values())).fetchone()[0]

    def ref(self,table,name):
        return self.stable(table,{'full_name' if table in ('pilots','agronomists') else 'name':name},{})

    def lookup(self,table,column,value):
        row=self.c.execute(sql.SQL('SELECT id FROM agro.{} WHERE {}=%s').format(sql.Identifier(table),sql.Identifier(column)),(value,)).fetchone()
        if not row:
            raise ImportFailure(f'Not found: {table}.{column}={value!r}')
        return row[0]

    def field(self,r):
        row=self.c.execute('SELECT f.id FROM agro.fields f JOIN agro.farms fa ON fa.id=f.farm_id WHERE f.name=%s AND fa.name=%s',(r['field_name'],r['farm_name'])).fetchone()
        if not row:
            raise ImportFailure(f"Unknown field {r['farm_name']!r}/{r['field_name']!r}")
        return row[0]

    def issue_type(self,name):
        if name in self.cfg.get('normal_labels',[]):
            return None
        code=self.cfg.get('issue_types',{}).get(name)
        if not code:
            raise ImportFailure(f'Unknown issue type: {name!r}; configure issue_types')
        return self.stable('issue_types',{'code':code},{'name':name})

    def flights(self,r):
        farm=self.ref('farms',r['farm_name']); crop=self.ref('crops',r['crop_name'])
        field=self.stable('fields',{'code':r['field_code']},{'name':r['field_name'],'farm_id':farm,'crop_id':crop,'area_ha':number(r['field_area_ha'])})
        drone=self.stable('drones',{'code':r['drone_code']},{'name':r['drone_name']})
        pilot=self.ref('pilots',r['pilot_name'])
        raw_count=r.get('reported_image_count')
        n=int(raw_count) if raw_count is not None else None
        self.stable('flights',{'code':r['code']},{'field_id':field,'drone_id':drone,'pilot_id':pilot,
            'started_at':instant(r['started_at'],self.cfg),'ended_at':instant(r.get('ended_at'),self.cfg),
            'status':enum(self.cfg,'flight_status',r['status']),
            **{k:r.get(k) for k in ('route_code','shift','report_code','dispatcher_note')},'reported_image_count':n})

    def observations(self,r):
        flight=self.lookup('flights','code',r['flight_code'])
        ctx=self.c.execute('SELECT fi.name,fa.name,p.full_name FROM agro.flights f JOIN agro.fields fi ON fi.id=f.field_id JOIN agro.farms fa ON fa.id=fi.farm_id JOIN agro.pilots p ON p.id=f.pilot_id WHERE f.id=%s',(flight,)).fetchone()
        for k,expected in zip(('field_name','farm_name','pilot_name'),ctx):
            if r.get(k) is not None and r[k]!=expected:
                raise ImportFailure(f'Repeated context mismatch: {k}')
        image=self.stable('image_records',{'file_path':r['file_path']},{'flight_id':flight,'captured_at':instant(r['captured_at'],self.cfg),'archive_folder':r.get('archive_folder')})
        if r.get('ndvi') is not None and not Decimal('-1') <= number(r['ndvi']) <= Decimal('1'):
            raise ImportFailure('NDVI outside [-1, 1]')
        already=self.c.execute('SELECT id FROM agro.observations WHERE image_id=%s AND fragment_code=%s',(image,r['fragment_code'])).fetchone()
        obs=self.stable('observations',{'image_id':image,'fragment_code':r['fragment_code']},{'area_ha':number(r.get('area_ha')),
            'ndvi':number(r.get('ndvi')),'quality':enum(self.cfg,'quality',r['quality']),
            'control_priority':enum(self.cfg,'control_priority',r['control_priority'])})
        it=self.issue_type(r['issue_name'])
        # Detect changed source conclusions, including anomalous -> normal.
        existing={x[0] for x in self.c.execute('SELECT issue_type_id FROM agro.observation_issues WHERE observation_id=%s',(obs,))}
        wanted={it} if it is not None else set()
        if already and existing!=wanted:
            raise ImportFailure('Source conclusion conflicts with existing observation issues')
        if it is not None:
            # Preserve operational resolution on subsequent imports; do not reopen it.
            self.stable('observation_issues',{'observation_id':obs,'issue_type_id':it},{})

    def tasks(self,r):
        # The original tasks CSV has no farm column. Its mandatory flight reference
        # identifies the field and farm; verify the repeated field text as well.
        flight=self.lookup('flights','code',r['flight_code'])
        ctx=self.c.execute('SELECT f.field_id,fi.name,fa.name FROM agro.flights f JOIN agro.fields fi ON fi.id=f.field_id JOIN agro.farms fa ON fa.id=fi.farm_id WHERE f.id=%s',(flight,)).fetchone()
        field,field_name,farm_name=ctx
        if r['field_name'] != field_name or (r.get('farm_name') is not None and r['farm_name'] != farm_name):
            raise ImportFailure('Task field/farm does not match its referenced flight')
        author=self.ref('agronomists',r['author_name'])
        it=self.issue_type(r['issue_name'])
        if it is None:
            raise ImportFailure('Task cannot refer to normal observation')
        row=self.c.execute('SELECT oi.id FROM agro.observation_issues oi JOIN agro.observations o ON o.id=oi.observation_id JOIN agro.image_records i ON i.id=o.image_id JOIN agro.flights f ON f.id=i.flight_id WHERE f.code=%s AND i.file_path=%s AND o.fragment_code=%s AND oi.issue_type_id=%s',
            (r['flight_code'],r['file_path'],r['fragment_code'],it)).fetchone()
        if not row:
            raise ImportFailure('Task basis does not match flight, image, fragment and issue type')
        task=self.stable('action_tasks',{'code':r['code']},{'field_id':field,'created_by':author,'action':r['action'],
            'priority':enum(self.cfg,'priority',r['priority']),'created_at':instant(r['created_at'],self.cfg),
            'due_date':day(r['due_date'],self.cfg),'status':enum(self.cfg,'task_status',r['status']),
            'closed_on':day(r.get('closed_on'),self.cfg),'result':r.get('result'),'source_batch_id':self.batch})
        current={v[0] for v in self.c.execute('SELECT issue_id FROM agro.task_issues WHERE task_id=%s',(task,))}
        if current and current!={row[0]}:
            raise ImportFailure('Task basis conflicts with existing links')
        self.c.execute('INSERT INTO agro.task_issues(task_id,issue_id) VALUES(%s,%s) ON CONFLICT DO NOTHING',(task,row[0]))

    def inspections(self,r):
        flight=self.lookup('flights','code',r['flight_code']) if r.get('flight_code') else None
        self.stable('ground_inspections',{'code':r['code']},{'field_id':self.field(r),'flight_id':flight,
            'agronomist_id':self.ref('agronomists',r['agronomist_name']),'inspected_on':day(r['inspected_on'],self.cfg),
            'moisture_pct':number(r.get('moisture_pct')),**{k:r.get(k) for k in ('growth_stage','assessment','recommendation')}})

    def run(self,raw_files):
        source_counts={}
        for kind,path in raw_files.items():
            self.location={'file':path.name}
            mapping=self.cfg['columns'][kind]
            unknown=set(mapping)-set(FIELDS[kind])
            if unknown:
                raise ImportFailure(f'Unknown mapping fields: {sorted(unknown)}')
            with path.open(encoding='utf-8-sig',newline='') as stream:
                reader=csv.DictReader(stream,delimiter=';')
                headers=reader.fieldnames or []
                if len(headers)!=len(set(headers)):
                    raise ImportFailure(f'{path.name}: duplicate CSV headers')
                missing=[k for k in REQUIRED[kind] if not mapping.get(k) and k not in self.cfg.get('derived',{}).get(kind,{})]
                if missing:
                    raise ImportFailure(f'{path.name}: configure required columns: {missing}')
                for canonical,header in mapping.items():
                    if header and header not in headers:
                        raise ImportFailure(f'{path.name}: header {header!r} for {canonical} not found')
                count=0
                for index,raw in enumerate(reader,start=2):
                    self.location={'file':path.name,'row':index}
                    if None in raw or any(v is None for v in raw.values()):
                        raise ImportFailure('CSV row has wrong number of cells')
                    self.c.execute('INSERT INTO staging.raw_rows(batch_id,file_name,row_number,payload) VALUES(%s,%s,%s,%s)',(self.batch,path.name,index,Jsonb(raw)))
                    r={k:clean(raw.get(mapping.get(k))) for k in FIELDS[kind]}
                    # Explicit regex extraction, e.g. combined drone marking. No guessed splitting.
                    for key,rule in self.cfg.get('derived',{}).get(kind,{}).items():
                        import re
                        source=clean(raw.get(rule['column']))
                        match=re.fullmatch(rule['pattern'],source or '')
                        if not match:
                            raise ImportFailure(f'Cannot extract {key} from {source!r}')
                        r[key]=clean(match.group(rule.get('group',1)))
                    if any(r.get(k) is None for k in REQUIRED[kind]):
                        raise ImportFailure(f'Missing required values: {[k for k in REQUIRED[kind] if r.get(k) is None]}')
                    natural=tuple(r[k] for k in (('file_path','fragment_code') if kind=='observations' else ('code',)))
                    if natural in self.seen.setdefault(kind,set()):
                        raise ImportFailure(f'Duplicate source key: {natural}')
                    self.seen[kind].add(natural)
                    getattr(self,kind)(r)
                    count+=1
                source_counts[kind]=count
        return source_counts

def load(dsn,raw_dir,mapping,expected=None):
    cfg=json.loads(Path(mapping).read_text(encoding='utf-8'))
    paths={k:Path(raw_dir)/cfg.get('files',{}).get(k,v) for k,v in FILES.items()}
    manifest={k:{'name':p.name,'sha256':digest(p.read_bytes())} for k,p in paths.items()}
    manifest['mapping_sha256']=digest(json.dumps(cfg,sort_keys=True,ensure_ascii=False).encode())
    checksum=digest(json.dumps(manifest,sort_keys=True,ensure_ascii=False).encode())
    expected_data=json.loads(Path(expected).read_text(encoding='utf-8')) if expected else None
    batch=None; loader=None
    # Session lock covers journal commits as well as the business transaction.
    with psycopg.connect(dsn,autocommit=True) as c:
        c.execute('SET ROLE agro_importer')
        c.execute('SELECT pg_advisory_lock(1762026002)')
        try:
            prior=c.execute("SELECT id FROM agro.import_batches WHERE checksum=%s AND status='success'",(checksum,)).fetchone()
            if prior:
                actual=counts(c)
                check_expected(actual,expected_data)
                return {'status':'skipped','batch_id':prior[0],'counts':actual,'reason':'Same files and mapping already imported'}
            batch=c.execute("INSERT INTO agro.import_batches(checksum,status,files) VALUES(%s,'running',%s) RETURNING id",(checksum,Jsonb(manifest))).fetchone()[0]
            with c.transaction():
                c.execute("SELECT set_config('agro.batch_id',%s,true)",(str(batch),))
                c.execute("SELECT set_config('agro.actor_id','',true)")
                loader=Loader(c,cfg,batch)
                source_counts=loader.run(paths)
                loader.location={'phase':'control_counts'}
                for kind,path in paths.items():
                    if digest(path.read_bytes()) != manifest[kind]['sha256']:
                        raise ImportFailure(f'Source file changed during import: {path.name}')
                actual=counts(c)
                check_expected(actual,expected_data)
                report={'status':'success','batch_id':batch,'source_counts':source_counts,'counts':actual,'source_label':cfg.get('source_label','unverified')}
                c.execute("UPDATE agro.import_batches SET status='success',finished_at=clock_timestamp(),counts=%s WHERE id=%s",(Jsonb(report),batch))
            return report
        except Exception as exc:
            error={**(loader.location if loader else {}),'type':type(exc).__name__,'message':str(exc),'sqlstate':getattr(exc,'sqlstate',None)}
            if batch is not None:
                c.execute("UPDATE agro.import_batches SET status='failed',finished_at=clock_timestamp(),error=%s WHERE id=%s",(Jsonb(error),batch))
            raise ImportFailure(json.dumps(error,ensure_ascii=False)) from exc
        finally:
            c.execute('SELECT pg_advisory_unlock(1762026002)')

def check_expected(actual,expected):
    if expected is None:
        return
    mismatch={k:{'expected':v,'actual':actual.get(k,0)} for k,v in expected.items() if actual.get(k,0)!=v}
    if mismatch:
        raise ImportFailure(f'Control counts mismatch: {mismatch}')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--raw-dir',required=True); p.add_argument('--mapping',required=True)
    p.add_argument('--expected'); p.add_argument('--report',required=True)
    args=p.parse_args()
    try:
        report=load(os.environ.get('DATABASE_URL', ''),args.raw_dir,args.mapping,args.expected)
    except Exception as exc:
        report={'status':'failed','message':str(exc)}
    out=Path(args.report); out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report,ensure_ascii=False,indent=2))
    return 0 if report['status'] in ('success','skipped') else 1

if __name__=='__main__':
    sys.exit(main())
