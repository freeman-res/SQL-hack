"""Create a login in agro.users; DB service password stays separate."""
import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import psycopg

from app.pg_auth import hash_password


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("login")
    parser.add_argument("role", choices=("admin", "agronomist", "operator", "engineer"))
    parser.add_argument("--agronomist", help="Existing agronomist full name; required for task authors")
    args = parser.parse_args()
    password = getpass.getpass("New API password: ")
    if not password or password != getpass.getpass("Repeat API password: "):
        parser.error("Empty or mismatched password")
    if args.role == "agronomist" and not args.agronomist:
        parser.error("Agronomist user requires --agronomist")
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        agronomist_id = None
        if args.agronomist:
            row = conn.execute("SELECT id FROM agro.agronomists WHERE full_name=%s", (args.agronomist,)).fetchone()
            if row is None:
                parser.error("Agronomist name is not in imported data")
            agronomist_id = row[0]
        user_id = conn.execute("""
            INSERT INTO agro.users(login,password_hash,agronomist_id)
            VALUES (%s,%s,%s) RETURNING id
        """, (args.login, hash_password(password), agronomist_id)).fetchone()[0]
        conn.execute("""
            INSERT INTO agro.user_roles(user_id,role_id)
            SELECT %s,id FROM agro.roles WHERE code=%s
        """, (user_id, args.role))
    print(f"Created API user {args.login} with role {args.role}")


if __name__ == "__main__":
    main()
