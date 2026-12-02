"""Create a non-superuser PostgreSQL login interactively; password is never stored."""
import argparse,getpass,os
import psycopg
from psycopg import sql
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('login');p.add_argument('role',choices=['admin','agronomist','engineer','operator','importer'])
a=p.parse_args()
pwd=getpass.getpass('New PostgreSQL login password: ')
if not pwd or pwd!=getpass.getpass('Repeat password: '): raise SystemExit('Empty password or mismatch')
with psycopg.connect(os.environ.get('DATABASE_URL','')) as c:
    c.execute(sql.SQL('CREATE ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD {}').format(sql.Identifier(a.login),sql.Literal(pwd)))
    c.execute(sql.SQL('GRANT {} TO {}').format(sql.Identifier('agro_'+a.role),sql.Identifier(a.login)))
print('Created login with role agro_'+a.role)
