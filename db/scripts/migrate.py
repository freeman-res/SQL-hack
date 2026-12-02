"""Apply immutable, checksummed SQL migrations. DATABASE_URL must be an administrator."""
import hashlib
import os
from pathlib import Path
import psycopg

ROOT = Path(__file__).resolve().parents[1]

def migrate(dsn=None):
    with psycopg.connect(dsn if dsn is not None else os.environ.get('DATABASE_URL', '')) as conn:
        conn.execute('SELECT pg_advisory_xact_lock(1762026001)')
        conn.execute((ROOT / 'database/bootstrap.sql').read_text(encoding='utf-8'))
        conn.execute('SET LOCAL ROLE agro_owner')
        conn.execute('CREATE TABLE IF NOT EXISTS agro_meta.migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
        for folder in ('schema', 'views', 'roles'):
            for path in sorted((ROOT / 'database' / folder).glob('*.sql')):
                name = f'{folder}/{path.name}'
                sql = path.read_text(encoding='utf-8')
                digest = hashlib.sha256(sql.encode()).hexdigest()
                prior = conn.execute('SELECT checksum FROM agro_meta.migrations WHERE name=%s', (name,)).fetchone()
                if prior:
                    if prior[0] != digest:
                        raise RuntimeError(f'Applied migration changed: {name}; add a new migration instead')
                    continue
                conn.execute(sql)
                conn.execute('INSERT INTO agro_meta.migrations(name,checksum) VALUES(%s,%s)', (name,digest))
                print(f'Applied {name}')

if __name__ == '__main__':
    migrate()
