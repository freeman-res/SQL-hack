"""Read-only CSV profiler. Does not infer mappings or change raw files."""
import argparse,csv,hashlib,json
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('directory');args=p.parse_args()
report=[]
for path in sorted(Path(args.directory).glob('*.csv')):
    with path.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f,delimiter=';'); rows=list(reader)
        report.append({'file':path.name,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'rows':len(rows),'headers':reader.fieldnames,
        'columns':{h:{'missing':sum(r.get(h) in ('','—',None) for r in rows),'distinct':len({r.get(h) for r in rows}),'examples':list(dict.fromkeys(r.get(h) for r in rows))[:5]} for h in reader.fieldnames or []}})
print(json.dumps(report,ensure_ascii=False,indent=2))
