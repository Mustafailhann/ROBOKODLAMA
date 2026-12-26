"""Supabase storage for the hosted application."""

from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import secrets
from city import SCHEMA as CITY_SCHEMA
from robotics import SCHEMA as ROBOTICS_SCHEMA
from quiz import SCHEMA as QUIZ_SCHEMA

import psycopg
from psycopg import sql
from psycopg.pq import TransactionStatus

SCHEMA = Path(__file__).with_name('supabase_schema.sql')
CITY_TABLES = ('city_robots', 'city_ideas', 'city_tasks', 'city_members')
QUIZ_TABLES = ('quiz_questions', 'quiz_rooms', 'quiz_players', 'quiz_answers', 'quiz_stats')
RECORD_TABLES = ('students', 'projects', 'progress', 'repair_progress', 'algorithm_work', 'robotics_progress', 'quiz_stats') + CITY_TABLES


def city_schema():
    ddl = CITY_SCHEMA.read_text(encoding='utf-8').replace('student INTEGER', 'student BIGINT')
    return '\n'.join(['SET LOCAL search_path TO robolab, pg_catalog;', ddl,
                      *(f'ALTER TABLE robolab.{table} ENABLE ROW LEVEL SECURITY;' for table in CITY_TABLES)])


def robotics_schema():
    ddl = ROBOTICS_SCHEMA.read_text(encoding='utf-8').replace('student INTEGER', 'student BIGINT')
    ddl = ddl.replace('updated TEXT', 'updated timestamp')
    return ("SET LOCAL search_path TO robolab, pg_catalog;\n" + ddl
            + "\nALTER TABLE robolab.robotics_progress ENABLE ROW LEVEL SECURITY;")


def quiz_schema():
    ddl = QUIZ_SCHEMA.read_text(encoding='utf-8').replace('student INTEGER', 'student BIGINT')
    for col in ('created_at', 'started_at', 'joined_at', 'answered_at'):
        ddl = ddl.replace(f'{col} INTEGER', f'{col} BIGINT')
    return '\n'.join([
        'SET LOCAL search_path TO robolab, pg_catalog;',
        ddl,
        *(f'ALTER TABLE robolab.{table} ENABLE ROW LEVEL SECURITY;' for table in QUIZ_TABLES),
    ])


class Row(tuple):
    """Named columns and positional access, like the LAN store's sqlite3.Row."""

    def __new__(cls, values, columns):
        row = super().__new__(cls, values)
        row.columns = columns
        return row

    def keys(self):
        return self.columns

    def __getitem__(self, key):
        return super().__getitem__(self.columns.index(key) if isinstance(key, str) else key)


def row_factory(cursor):
    if cursor.description is None:
        return tuple
    columns = tuple(column.name for column in cursor.description)

    def make_row(values):
        return Row((value.isoformat(sep=' ', timespec='seconds') if isinstance(value, datetime) else value
                    for value in values), columns)

    return make_row


class Connection:
    def __init__(self, raw):
        self.raw = raw

    def execute(self, query, parameters=()):
        if self.raw.info.transaction_status == TransactionStatus.IDLE:
            self.raw.execute('SET LOCAL search_path TO robolab, pg_catalog')
            self.raw.execute("SET LOCAL TIME ZONE 'UTC'")
        # All queries are authored server-side. Values are passed separately.
        return self.raw.execute(query.replace('?', '%s'), parameters or None)

    def commit(self):
        self.raw.commit()


class PostgresStore:
    cloud_backups = True
    database_error = psycopg.Error
    integrity_error = psycopg.errors.UniqueViolation

    def __init__(self, dsn, *, require_tls=True):
        self.dsn = dsn
        self.options = {'sslmode': 'require'} if require_tls else {}
        with self.connect() as c:
            self.begin_write(c, 'robolab-schema')
            if c.execute("SELECT to_regclass('robolab.backup_exports')").fetchone()[0] is None:
                c.execute(SCHEMA.read_text(encoding='utf-8'))
            elif c.execute("""SELECT 1 FROM pg_attribute
                              WHERE attrelid = 'robolab.repair_progress'::regclass
                              AND attname = 'version' AND NOT attisdropped""").fetchone() is None:
                c.execute('ALTER TABLE robolab.repair_progress ADD COLUMN version integer NOT NULL DEFAULT 1')
            if c.execute("SELECT to_regclass('robolab.password_reset_requests')").fetchone()[0] is None:
                c.execute('''CREATE TABLE robolab.password_reset_requests (
                    student bigint PRIMARY KEY REFERENCES robolab.students ON DELETE CASCADE,
                    request_id text NOT NULL UNIQUE, salt text NOT NULL, pin text NOT NULL,
                    iterations integer NOT NULL, requested_at bigint NOT NULL
                )''')
                c.execute('ALTER TABLE robolab.password_reset_requests ENABLE ROW LEVEL SECURITY')
            if c.execute("SELECT to_regclass('robolab.city_members')").fetchone()[0] is None:
                c.execute(city_schema())
            if c.execute("SELECT to_regclass('robolab.robotics_progress')").fetchone()[0] is None:
                c.execute(robotics_schema())
            if c.execute("SELECT to_regclass('robolab.quiz_stats')").fetchone()[0] is None:
                c.execute(quiz_schema())

    @contextmanager
    def connect(self):
        with psycopg.connect(self.dsn, row_factory=row_factory, prepare_threshold=None,
                             connect_timeout=8, **self.options) as connection:
            yield Connection(connection)

    def begin_write(self, c, *scopes):
        for scope in sorted(set(scopes)):
            c.execute('SELECT pg_advisory_xact_lock(hashtextextended(?,0))', (scope,))

    def begin_snapshot(self, c):
        # Only authentication has been read at this point.
        c.commit()
        c.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')

    def insert_project(self, c, sid, title, content):
        return c.execute('INSERT INTO projects(student,title,content) VALUES(?,?,?) RETURNING id',
                         (sid, title, content)).fetchone()[0]

    def backup(self, c, *, student=None):
        stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')
        filename = f'robolab-{stamp}-{secrets.token_hex(6)}.sql'
        lines = ["BEGIN;", "SET LOCAL TIME ZONE 'UTC';", SCHEMA.read_text(encoding='utf-8'),
                 city_schema(), robotics_schema(), quiz_schema()]
        tables = RECORD_TABLES + (('audit',) if student is None else ())
        for table in tables:
            rows = c.execute(f'SELECT * FROM {table}' if student is None else
                             f'SELECT * FROM {table} WHERE {"id" if table == "students" else "student"}=?',
                             () if student is None else (student,))
            for row in rows:
                statement = sql.SQL('INSERT INTO {} ({}) VALUES ({});').format(
                    sql.Identifier('robolab', table), sql.SQL(', ').join(map(sql.Identifier, row.keys())),
                    sql.SQL(', ').join(map(sql.Literal, row)))
                lines.append(statement.as_string(c.raw))
        for table in ('students', 'projects', 'audit'):
            lines.append(f"SELECT setval(pg_get_serial_sequence('robolab.{table}', 'id'), "
                         f"COALESCE(MAX(id), 1), COUNT(*) > 0) FROM robolab.{table};")
        lines.append('COMMIT;')
        export = '\n'.join(lines)
        c.execute('INSERT INTO backup_exports(filename,content) VALUES(?,?)', (filename, export))
        return filename, export if len(export.encode('utf-8')) <= 2_000_000 else None
