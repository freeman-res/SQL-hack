"""Generate data dictionary and complete ER DOT from the actual PostgreSQL catalog."""
import html
import os
from pathlib import Path
import psycopg
ROOT=Path(__file__).resolve().parents[1]
DESCRIPTIONS={
'farms':'Хозяйства из источника.', 'crops':'Культуры. Одна текущая культура на поле в рамках набора.',
'fields':'Поля с кодом, площадью, хозяйством и культурой.', 'drones':'БПЛА: бортовой код и название модели.',
'pilots':'Пилоты. ФИО используется как ключ только в пределах данного набора.',
'agronomists':'Агрономы: авторы поручений и участники наземных обходов.',
'issue_types':'Справочник типов аномалий. Норма сюда не входит.',
'flights':'Рейсы, включая отменённые. Исходное заявленное количество снимков хранится отдельно от фактического.',
'image_records':'Метаданные снимка. Самого TIF в комплекте нет.',
'observations':'Фрагмент снимка, NDVI и качество именно этого фрагмента.',
'observation_issues':'Признаки проблемы у наблюдения. Разрешено несколько типов на одно наблюдение.',
'action_tasks':'Поручения; автор из agronomists. Исполнитель может быть неизвестен.',
'task_issues':'M:N между поручениями и основаниями-проблемами.',
'ground_inspections':'Акты наземных обходов. Ссылка на рейс необязательна.',
'users':'Учётные записи приложения; хеширование и проверку паролей реализует backend.',
'roles':'Роли приложения, не роли PostgreSQL.', 'user_roles':'M:N пользователей и ролей приложения.',
'task_status_history':'История новых переходов; импортированные состояния явно отмечены import_snapshot.',
'audit_log':'Аудит изменений заданий, проблем, осмотров, геоданных, анализов, зон, сравнений и подтверждений. Пароли в аудит не попадают.',
'import_batches':'Журнал попыток импорта; ошибка сохраняется после отката бизнес-данных.',
'raw_rows':'Исходная строка CSV в JSONB с номером строки и принадлежностью к импорту.'}
DESCRIPTIONS.update({
 'field_boundaries':'Подтверждённая граница поля в GeoJSON WGS 84 и источник координат.',
 'image_footprints':'Геометрия охвата конкретного снимка, полученная из CRS и трансформации растра.',
 'image_analysis':'Версионированный расчёт NDVI с параметрами, статусом и итоговыми метриками.',
 'analysis_zones':'Вычисленные зоны ниже порога; подтверждение в observations происходит отдельно.',
 'image_comparisons':'Повторяемое сравнение двух обработанных снимков одного поля.',
 'task_verifications':'Фактические проверки результата поручения после закрытия, с источником и автором.'})

def export(dsn=None):
    with psycopg.connect(dsn if dsn is not None else os.environ.get('DATABASE_URL','')) as c:
        tables=c.execute("SELECT table_schema,table_name FROM information_schema.tables WHERE table_schema IN ('agro','staging') AND table_type='BASE TABLE' ORDER BY table_schema,table_name").fetchall()
        dot=['digraph ER {','graph [rankdir=LR, bgcolor="#f7faf9", pad=0.4, nodesep=0.6, ranksep=1.6, overlap=false, splines=polyline, label="AgroDrone • физическая модель PostgreSQL\\nPK / FK / UQ (participation); NN = NOT NULL; 1 / 0..1 у родителя, 0..N у потомка", labelloc=t, fontsize=20];','node [shape=plain, fontname="DejaVu Sans"];','edge [fontname="DejaVu Sans", fontsize=9, color="#54756a", arrowsize=0.6];']
        md=['# Словарь данных','', 'Сформирован из работающей схемы PostgreSQL. Схемы `agro` — бизнес-данные, `staging` — исходные строки.', '', 'Общие правила: внутренние ID — identity; FK — ON DELETE RESTRICT; timestamps — timestamptz, даты — date. Внешние коды и пути не заменяются внутренними ID в источнике.', '']
        for schema,table in tables:
            columns=c.execute("SELECT a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity FROM pg_attribute a JOIN pg_class t ON t.oid=a.attrelid JOIN pg_namespace n ON n.oid=t.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE n.nspname=%s AND t.relname=%s AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum",(schema,table)).fetchall()
            cons=c.execute("SELECT conname,contype,pg_get_constraintdef(oid),conkey FROM pg_constraint WHERE conrelid=%s::regclass ORDER BY contype,conname",(f'{schema}.{table}',)).fetchall()
            marks={i:[] for i in range(1,len(columns)+1)}
            for _,kind,_,keys in cons:
                if kind in ('p','f','u'):
                    for i in keys: marks[i].append({'p':'PK','f':'FK','u':'UQ'}[kind])
            node=schema+'_'+table
            rows=[f'<TR><TD COLSPAN="3" BGCOLOR="#176448"><FONT COLOR="white"><B>{schema}.{table}</B></FONT></TD></TR>']
            md.extend([f'## {schema}.{table}','',DESCRIPTIONS.get(table,''),'','| Поле | Тип | NULL | Ключи | Default |','|---|---|---|---|---|'])
            for i,(name,typ,nn,default,identity) in enumerate(columns,1):
                labels=', '.join(marks[i]); default='IDENTITY ALWAYS' if identity=='a' else (default or '—')
                rows.append(f'<TR><TD PORT="{name}_in" ALIGN="LEFT">{html.escape(name)}</TD><TD ALIGN="LEFT">{html.escape(typ)}</TD><TD PORT="{name}_out">{labels}{" NN" if nn else ""}</TD></TR>')
                md.append(f'| `{name}` | `{typ}` | {"нет" if nn else "да"} | {labels or "—"} | `{default}` |')
            dot.append(f'{node} [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="0" CELLPADDING="5" BGCOLOR="white">'+''.join(rows)+'</TABLE>>];')
            md.extend(['','Ограничения:',''])
            md.extend(f'- `{name}`: `{definition}`.' for name,_,definition,_ in cons)
            md.append('')
        unique_child=set(c.execute("""SELECT n.nspname,t.relname,a.attname FROM pg_constraint co
            JOIN pg_class t ON t.oid=co.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
            JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=co.conkey[1]
            WHERE co.contype IN ('p','u') AND cardinality(co.conkey)=1""").fetchall())
        fks=c.execute("""SELECT cn.nspname,ct.relname,ca.attname,pn.nspname,pt.relname,pa.attname,ca.attnotnull
            FROM pg_constraint co JOIN pg_class ct ON ct.oid=co.conrelid
            JOIN pg_namespace cn ON cn.oid=ct.relnamespace JOIN pg_class pt ON pt.oid=co.confrelid
            JOIN pg_namespace pn ON pn.oid=pt.relnamespace
            JOIN pg_attribute ca ON ca.attrelid=ct.oid AND ca.attnum=co.conkey[1]
            JOIN pg_attribute pa ON pa.attrelid=pt.oid AND pa.attnum=co.confkey[1]
            WHERE co.contype='f' AND cn.nspname IN ('agro','staging')
            ORDER BY ct.relname,ca.attname""").fetchall()
        for cs,ct,cc,ps,pt,pc,nn in fks:
            childmax='0..1' if (cs,ct,cc) in unique_child else '0..N'
            dot.append(f'{cs}_{ct}:{cc}_out:e -> {ps}_{pt}:{pc}_in:w [taillabel="{childmax}",headlabel="{"1" if nn else "0..1"}", labeldistance=3, tooltip="{ct}.{cc} → {pt}.{pc}"];')
        dot.append('}')
        (ROOT/'docs/er_diagram.dot').write_text('\n'.join(dot)+'\n',encoding='utf-8')
        (ROOT/'docs/data_dictionary.md').write_text('\n'.join(md)+'\n',encoding='utf-8')
        # Compact conceptual diagram supplements the complete physical diagram.
        (ROOT/'docs/er_overview.mmd').write_text('''erDiagram
    farms ||--o{ fields : owns
    crops ||--o{ fields : grows
    fields ||--o{ flights : surveyed
    drones ||--o{ flights : performs
    pilots ||--o{ flights : pilots
    flights ||--o{ image_records : captures
    image_records ||--o{ observations : fragments
    fields ||--o| field_boundaries : boundary
    image_records ||--o| image_footprints : footprint
    image_records ||--o{ image_analysis : analyzed
    image_analysis ||--o{ analysis_zones : detects
    analysis_zones |o--o| observations : confirmed
    image_analysis ||--o{ image_comparisons : before
    image_analysis ||--o{ image_comparisons : after
    observations ||--o{ observation_issues : detects
    issue_types ||--o{ observation_issues : classifies
    fields ||--o{ action_tasks : assigned
    agronomists ||--o{ action_tasks : authors
    action_tasks ||--o{ task_issues : grounds
    observation_issues ||--o{ task_issues : supports
    fields ||--o{ ground_inspections : inspected
    flights |o--o{ ground_inspections : optional_reference
    agronomists ||--o{ ground_inspections : inspects
    action_tasks ||--o{ task_status_history : changes
    action_tasks ||--o{ task_verifications : verified
    observations |o--o{ task_verifications : evidence
    ground_inspections |o--o{ task_verifications : evidence
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : grants
''',encoding='utf-8')

if __name__=='__main__': export()
