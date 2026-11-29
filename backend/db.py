"""Shared transaction and migration layer for SQLite and PostgreSQL."""

import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")


def uid():
    return uuid4().hex


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def demo():
    return os.getenv("DEMO_MODE", "true").lower() == "true"


class Database:
    def __init__(self):
        url = os.getenv("DATABASE_URL", "")
        self.pg = url.startswith(("postgresql://", "postgres://"))
        if self.pg:
            import psycopg
            from psycopg.rows import dict_row

            self.conn = psycopg.connect(url, row_factory=dict_row)
        else:
            if url:
                raise ValueError(
                    "Use a PostgreSQL DATABASE_URL or leave it empty for SQLite"
                )
            file = Path(os.getenv("SQLITE_PATH", ROOT / "data" / "resqvoice.db"))
            file.parent.mkdir(parents=True, exist_ok=True)
            self.conn = sqlite3.connect(file, timeout=10)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys=ON")
            self.conn.execute("PRAGMA journal_mode=WAL")

    def run(self, sql, args=()):
        return self.conn.execute(
            sql.replace("?", "%s") if self.pg else sql, tuple(args)
        )

    def one(self, sql, args=()):
        row = self.run(sql, args).fetchone()
        return dict(row) if row is not None else None

    def all(self, sql, args=()):
        return [dict(r) for r in self.run(sql, args).fetchall()]


@contextmanager
def db():
    d = Database()
    try:
        yield d
        d.conn.commit()
    except Exception:
        d.conn.rollback()
        raise
    finally:
        d.conn.close()


def migrate():
    with db() as d:
        d.run("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)")
        for file in sorted((ROOT / "migrations").glob("*.sql")):
            if d.one("SELECT name FROM migrations WHERE name=?", [file.name]):
                continue
            for statement in file.read_text(encoding="utf-8").split(";"):
                if statement.strip():
                    d.run(statement)
            d.run("INSERT INTO migrations VALUES (?)", [file.name])


if __name__ == "__main__":
    migrate()
