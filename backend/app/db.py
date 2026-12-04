"""Bounded PostgreSQL pool shared by authentication, reads, and writes."""
from __future__ import annotations

import os
from threading import RLock

_lock = RLock()
_pool = None
_dsn = None


def get_pool():
    global _pool, _dsn
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        raise RuntimeError("DATABASE_URL is required in PostgreSQL mode")
    with _lock:
        if _pool is None or _dsn != dsn:
            if _pool is not None:
                _pool.close()
            from psycopg.rows import dict_row
            from psycopg_pool import ConnectionPool

            pool = ConnectionPool(conninfo=dsn, min_size=1, max_size=5,
                                  kwargs={"row_factory": dict_row}, open=False)
            pool.open()
            _pool, _dsn = pool, dsn
        return _pool


def close_pool():
    global _pool, _dsn
    with _lock:
        if _pool is not None:
            _pool.close()
        _pool, _dsn = None, None
