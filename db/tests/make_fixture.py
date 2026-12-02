"""Generate SMALL SYNTHETIC fixtures; never substitutes the missing competition CSV."""
import csv
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from etl.load import FILES,FIELDS

def make(target):
    target=Path(target); target.mkdir(parents=True,exist_ok=True)
    flights=[]
    for n,status in [(1,'completed'),(2,'completed'),(3,'cancelled')]:
        f=1 if n!=2 else 2
        flights.append(dict(code=f'TEST-F{n}',field_name=f'Test field {f}',farm_name=f'Test farm {f}',field_code=f'TEST-P{f}',crop_name=f'Test crop {f}',field_area_ha='10.00',drone_code=f'TEST-D{f}',drone_name=f'Test drone {f}',pilot_name=f'Test pilot {f}',started_at=f'2026-08-0{n}T10:00:00Z',ended_at=f'2026-08-0{n}T11:00:00Z' if status=='completed' else '',status=status,reported_image_count='2' if n==1 else '1' if n==2 else '0'))
    obs=[]
    for n in range(1,7):
        flight=1 if n<=4 else 2
        image=(n+1)//2
        obs.append(dict(flight_code=f'TEST-F{flight}',file_path=f'synthetic/image{image}.tif',captured_at=f'2026-08-0{flight}T10:30:00Z',fragment_code=f'fragment-{(n-1)%2+1}',area_ha='1.00',ndvi='-0.064' if n==1 else '0.500',quality=['usable','cloudy','retake'][n%3],control_priority='check' if n<=5 else 'none',issue_name=f'Test issue {n}' if n<=5 else 'Normal',field_name=f'Test field {flight}',farm_name=f'Test farm {flight}',pilot_name=f'Test pilot {flight}',archive_folder='synthetic'))
    tasks=[]
    for n,status in enumerate(['assigned','in_progress','closed','cancelled'],1):
        o=obs[n-1]
        tasks.append(dict(code=f'TEST-T{n}',field_name='Test field 1',farm_name='Test farm 1',author_name='Test agronomist 1',action=f'Synthetic task {n}',priority='normal',created_at='2026-08-05T10:00:00Z',due_date='2026-08-10',status=status,closed_on='2026-08-09' if status=='closed' else '',result='',**{k:o[k] for k in ('flight_code','file_path','fragment_code','issue_name')}))
    inspections=[dict(code=f'TEST-I{n}',field_name=f'Test field {n}',farm_name=f'Test farm {n}',agronomist_name=f'Test agronomist {n}',inspected_on='2026-08-10',flight_code='TEST-F1' if n==1 else '—',growth_stage='Synthetic stage',moisture_pct='42.50',assessment='Synthetic assessment',recommendation='Synthetic recommendation') for n in (1,2)]
    for kind,rows in [('flights',flights),('observations',obs),('tasks',tasks),('inspections',inspections)]:
        with (target/FILES[kind]).open('w',encoding='utf-8-sig',newline='') as f:
            w=csv.DictWriter(f,fieldnames=FIELDS[kind],delimiter=';'); w.writeheader(); w.writerows(rows)
    mapping={'source_label':'SYNTHETIC TEST DATA — NOT ORIGINAL ARCHIVE','columns':{k:{col:col for col in cols} for k,cols in FIELDS.items()},
      'normal_labels':['Normal'],'issue_types':{f'Test issue {n}':f'test_{n}' for n in range(1,6)},'date_formats':['%Y-%m-%d'],
      'values':{k:{v:v for v in values} for k,values in {'flight_status':['completed','cancelled'],'task_status':['assigned','in_progress','closed','cancelled'],'quality':['usable','cloudy','retake'],'control_priority':['none','check','urgent','resurvey'],'priority':['normal','high']}.items()}}
    (target/'mapping.json').write_text(json.dumps(mapping,ensure_ascii=False,indent=2)+'\n')
    expected={'farms':2,'fields':2,'crops':2,'drones':2,'pilots':2,'agronomists':2,'flights':3,'image_records':3,'observations':6,'observation_issues':5,'action_tasks':4,'task_issues':4,'ground_inspections':2,'flights.completed':2,'flights.cancelled':1,'tasks.assigned':1,'tasks.in_progress':1,'tasks.closed':1,'tasks.cancelled':1,'quality.usable':2,'quality.cloudy':2,'quality.retake':2,'inspections.with_flight':1,'inspections.without_flight':1,'observations.with_issue':5,'tasks.with_issue':4,'issue_types':5}
    (target/'expected.json').write_text(json.dumps(expected,indent=2)+'\n')

if __name__=='__main__': make(Path(__file__).parent/'fixtures')
