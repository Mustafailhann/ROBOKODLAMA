"""RoboLab LAN platform; Python 3.10+, standard-library HTTP and SQLite."""
import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import socket
import sqlite3
import ssl
import time
import threading
import unicodedata
from contextlib import contextmanager
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
from missions import (REPAIR_COUNT, ALGORITHMS, repair_access, repair_config, repair_curriculum,
                      evaluate_repair, evaluate_algorithm, validate_wires, assess_activity, trace_feedback)
from curriculum import LESSONS, UNITS
from automation import observe
import city
import robotics
import quiz

ROOT = Path(__file__).resolve().parent
ITERATIONS = 310000
IDLE_SECONDS = 20 * 60
SESSION_SECONDS = 4 * 60 * 60
MAX_BODY = 512000
TYPES = {'cube', 'cylinder', 'sphere', 'cone', 'roof', 'wedge', 'tube', 'battery', 'led', 'resistor', 'switch'}


def save_workbench(level, state, draft, previous):
    """Keep visual edits separate from the validated circuit and its score."""
    lesson = LESSONS[level]
    config = repair_config(level)
    if 'automation' in lesson:
        movable = {'sensor', 'control', 'actuator'}
    else:
        movable = {r for r, led in config['branches']}
        if lesson['kind'] in ('house', 'traffic'):
            movable.add(lesson['kind'])
        else:
            movable.update(led for r, led in config['branches'])
        if config['has_switch']:
            movable.add('switch')

    # Older clients may post the wiring without sending placement or colors.
    layout = draft.get('layout', previous.get('layout', {}))
    if not isinstance(layout, dict) or not layout.keys() <= movable:
        raise ValueError('Geçersiz parça seçimi.')
    for pose in layout.values():
        if not isinstance(pose, list) or len(pose) != 3:
            raise ValueError('Geçersiz parça konumu.')
        x, y, angle = pose
        if not (type(x) in (int, float) and -5.85 <= x <= 5.85
                and type(y) in (int, float) and -3.8 <= y <= 3.8
                and type(angle) is int and 0 <= angle < 360 and angle % 15 == 0):
            raise ValueError('Parça konumu veya açısı geçersiz.')
    if layout:
        state['layout'] = layout

    keys = {'|'.join(sorted(w)) for w in state['w']}
    colors = draft.get('colors')
    if 'colors' not in draft:
        colors = {k: v for k, v in previous.get('colors', {}).items() if k in keys}
    if (not isinstance(colors, dict) or not colors.keys() <= keys
            or any(not isinstance(color, str) or not re.fullmatch('#[0-9a-fA-F]{6}', color)
                   for color in colors.values())):
        raise ValueError('Geçersiz kablo rengi.')
    if colors:
        state['colors'] = colors


def digest(pin, salt, iterations=ITERATIONS):
    return hashlib.pbkdf2_hmac('sha256', pin.encode(), bytes.fromhex(salt), iterations).hex()


def normalized(value):
    return unicodedata.normalize('NFKC', ' '.join(value.split())).replace('İ', 'i').replace('I', 'ı').casefold()


def teacher_settings():
    username = os.getenv('ROBOLAB_ADMIN_USERNAME', '').strip() or 'ogretmen'
    password = os.getenv('ROBOLAB_ADMIN_PASSWORD') or os.getenv('ROBOLAB_ADMIN_PIN')
    return username, password


class TeacherAccount:
    def __init__(self, username, password):
        self.username = normalized(username).encode()
        self.salt = secrets.token_hex(16)
        self.password_hash = digest(password, self.salt)

    def matches(self, username, password):
        username_ok = hmac.compare_digest(normalized(username).encode(), self.username)
        password_ok = hmac.compare_digest(digest(password, self.salt), self.password_hash)
        return username_ok and password_ok


class APIError(Exception):
    def __init__(self, status, message, *, retry_after=None):
        self.status, self.message = status, message
        self.retry_after = retry_after


class Store:
    database_error = sqlite3.Error
    integrity_error = sqlite3.IntegrityError
    cloud_backups = False

    def __init__(self, path):
        self.path = Path(path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as c:
            c.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS students(id INTEGER PRIMARY KEY,name TEXT,surname TEXT,classroom TEXT,identity TEXT UNIQUE,salt TEXT,pin TEXT);
                CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY,student INTEGER,title TEXT,content TEXT,updated TEXT DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE IF NOT EXISTS progress(student INTEGER,mission INTEGER,PRIMARY KEY(student,mission));
                CREATE TABLE IF NOT EXISTS auth_sessions(token TEXT PRIMARY KEY,student INTEGER REFERENCES students(id) ON DELETE CASCADE,role TEXT NOT NULL,csrf TEXT NOT NULL,expires INTEGER NOT NULL,last_seen INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS repair_progress(student INTEGER REFERENCES students(id) ON DELETE CASCADE,level INTEGER,state TEXT NOT NULL,attempts INTEGER DEFAULT 0,hints INTEGER DEFAULT 0,stars INTEGER DEFAULT 0,updated TEXT DEFAULT CURRENT_TIMESTAMP,version INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(student,level));
                CREATE TABLE IF NOT EXISTS algorithm_work(student INTEGER REFERENCES students(id) ON DELETE CASCADE,mission INTEGER,commands TEXT NOT NULL DEFAULT '[]',attempts INTEGER DEFAULT 0,PRIMARY KEY(student,mission));
                CREATE TABLE IF NOT EXISTS login_limits(key TEXT PRIMARY KEY,failures INTEGER NOT NULL,until_at INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS password_reset_requests(
                    student INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
                    request_id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, pin TEXT NOT NULL,
                    iterations INTEGER NOT NULL, requested_at INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,event TEXT NOT NULL,detail TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
            ''')
            c.executescript(city.SCHEMA.read_text(encoding='utf-8'))
            c.executescript(robotics.SCHEMA.read_text(encoding='utf-8'))
            c.executescript(quiz.SCHEMA.read_text(encoding='utf-8'))
            self.begin_write(c)
            cols = {r[1] for r in c.execute('PRAGMA table_info(students)')}
            if 'iterations' not in cols:
                c.execute('ALTER TABLE students ADD COLUMN iterations INTEGER NOT NULL DEFAULT 180000')
            if 'last_level' not in cols:
                c.execute('ALTER TABLE students ADD COLUMN last_level INTEGER NOT NULL DEFAULT 0')
            if 'approved' not in cols:
                # Existing accounts keep access. New registrations explicitly start at 0.
                c.execute('ALTER TABLE students ADD COLUMN approved INTEGER NOT NULL DEFAULT 1 CHECK(approved IN (0,1))')
            if 'requested_at' not in cols:
                c.execute('ALTER TABLE students ADD COLUMN requested_at INTEGER')
            cols = {r[1] for r in c.execute('PRAGMA table_info(projects)')}
            if 'version' not in cols:
                c.execute('ALTER TABLE projects ADD COLUMN version INTEGER NOT NULL DEFAULT 1')
            cols = {r[1] for r in c.execute('PRAGMA table_info(repair_progress)')}
            if 'version' not in cols:
                c.execute('ALTER TABLE repair_progress ADD COLUMN version INTEGER NOT NULL DEFAULT 1')
            c.execute('DELETE FROM auth_sessions WHERE expires<? OR last_seen<?', (time.time(), time.time()-IDLE_SECONDS))

    @contextmanager
    def connect(self):
        c = sqlite3.connect(self.path, timeout=20)
        c.row_factory = sqlite3.Row
        c.execute('PRAGMA foreign_keys=ON')
        c.execute('PRAGMA busy_timeout=20000')
        try:
            yield c
            c.commit()
        except Exception:
            c.rollback()
            raise
        finally:
            c.close()

    def backup(self):
        directory = self.path.parent / 'backups'
        directory.mkdir(exist_ok=True)
        dest = directory / f'robolab-{time.strftime("%Y%m%d-%H%M%S")}-{secrets.token_hex(3)}.sqlite3'
        with self.connect() as source:
            target = sqlite3.connect(dest)
            try:
                source.backup(target)
                if target.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise RuntimeError('Yedek doğrulanamadı.')
            finally:
                target.close()
        return dest

    def begin_write(self, c, *scopes):
        c.execute('BEGIN IMMEDIATE')

    def begin_snapshot(self, c):
        c.execute('BEGIN')

    def insert_project(self, c, sid, title, content):
        return c.execute('INSERT INTO projects(student,title,content) VALUES(?,?,?)', (sid, title, content)).lastrowid


def validate_project(content):
    if not isinstance(content, dict) or not isinstance(content.get('objects'), list) or len(content['objects']) > 150:
        raise ValueError('Proje en fazla 150 parça içerebilir.')
    objects, ids, ports = [], set(), set()
    for raw in content['objects']:
        if not isinstance(raw, dict):
            raise ValueError('Geçersiz parça.')
        oid, kind = raw.get('id'), raw.get('type')
        if not isinstance(oid, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', oid) or oid in ids or not isinstance(kind, str) or kind not in TYPES:
            raise ValueError('Geçersiz veya tekrarlanan parça kimliği.')
        ids.add(oid)
        item = dict(id=oid, type=kind)
        for key in ('x', 'y', 'z', 'w', 'd', 'h', 'rot'):
            value = raw.get(key, raw.get('size', 1) if key in ('w', 'd', 'h') else 0)
            low, high = (0.2, 10) if key in ('w', 'd', 'h') else (-360, 360) if key == 'rot' else (0, 10) if key == 'z' else (-10, 10)
            if type(value) not in (float, int) or not low <= value <= high:
                raise ValueError(f'Geçersiz parça ölçüsü: {key}.')
            item[key] = value
        color = raw.get('color', '#5976c8')
        if not isinstance(color, str) or not re.fullmatch(r'#[a-fA-F0-9]{6}', color):
            raise ValueError('Geçersiz renk.')
        item.update(color=color, parent=raw.get('parent') or None)
        if kind == 'switch' and 'on' in raw:
            if type(raw['on']) is not bool:
                raise ValueError('Geçersiz anahtar değeri.')
            item['on'] = raw['on']
        objects.append(item)
        if kind in ('battery', 'led'):
            ports.update(oid+':'+p for p in ('+', '-'))
        if kind in ('resistor', 'switch'):
            ports.update(oid+':'+p for p in ('a', 'b'))
    for item in objects:
        parent = item['parent']
        if parent is not None and (not isinstance(parent, str) or parent not in ids or parent == item['id']):
            raise ValueError('Gövde bağlantısı geçersiz.')
        if parent:
            owner = next(o for o in objects if o['id'] == parent)
            if owner['type'] in ('battery', 'led', 'resistor', 'switch') or owner['parent'] or item['type'] not in ('battery', 'led', 'resistor', 'switch'):
                raise ValueError('Elektronik parçayı bağımsız bir şekle bağla.')
    validate_wires(content.get('wires'), ports)
    if type(content.get('switchOn', False)) is not bool:
        raise ValueError('Geçersiz anahtar değeri.')
    return dict(objects=objects, wires=content['wires'], switchOn=content.get('switchOn', False))


class RoboServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, database, admin_username, admin_password, secure=False, *,
                 full_platform=False, store=None):
        self.store = store if store is not None else Store(database)
        with self.store.connect() as c:
            c.execute("DELETE FROM auth_sessions WHERE role='teacher'")
        self.teacher_account = TeacherAccount(admin_username, admin_password)
        self.secure = secure
        self.full_platform = full_platform
        self.request_slots = threading.BoundedSemaphore(32)
        super().__init__(address, Handler)

    def process_request(self, request, client_address):
        self.request_slots.acquire()
        try:
            super().process_request(request, client_address)
        except Exception:
            self.request_slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.request_slots.release()


class ApplicationHandler:
    def headers_common(self, cache='no-store'):
        self.send_header('Cache-Control', cache)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")

    def reply(self, status, data, cookie=None, *, retry_after=None):
        body = json.dumps(data, ensure_ascii=False, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.headers_common()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        if cookie:
            self.send_header('Set-Cookie', cookie)
        if retry_after is not None:
            self.send_header('Retry-After', str(retry_after))
        self.end_headers()
        self.wfile.write(body)

    def cookie(self, token=''):
        return f'robo={token}; Path=/; HttpOnly; SameSite=Strict' + ('; Secure' if self.server.secure else '') + ('' if token else '; Max-Age=0')

    def token(self):
        try:
            cookie = SimpleCookie()
            cookie.load(self.headers.get('Cookie', ''))
            return hashlib.sha256(cookie['robo'].value.encode()).hexdigest() if 'robo' in cookie else ''
        except (CookieError, ValueError):
            return ''

    def session(self, c, role=None, required=True):
        now = int(time.time())
        session = c.execute('''SELECT a.* FROM auth_sessions a
            WHERE a.token=? AND a.expires>? AND a.last_seen>?
            AND (a.role='teacher' OR EXISTS(
                SELECT 1 FROM students s WHERE s.id=a.student AND s.approved=1
            ))''', (self.token(), now, now-IDLE_SECONDS)).fetchone()
        if not session:
            if required:
                raise APIError(401, 'Oturum sona erdi. Yeniden giriş yap.')
            return None
        if role and session['role'] != role:
            raise APIError(403, 'Bu işlem için yetkin yok.')
        # Reads must not hold a write lock while backup uses another connection.
        return session

    def check_csrf(self, session):
        if not hmac.compare_digest(self.headers.get('X-CSRF-Token', ''), session['csrf']):
            raise APIError(403, 'Güvenlik doğrulaması başarısız. Sayfayı yenile.')

    def create_session(self, c, student=None, role='student'):
        token, csrf, now = secrets.token_urlsafe(32), secrets.token_urlsafe(32), int(time.time())
        c.execute('DELETE FROM auth_sessions WHERE token=? OR expires<? OR last_seen<?', (self.token(), now, now-IDLE_SECONDS))
        c.execute('INSERT INTO auth_sessions VALUES(?,?,?,?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), student, role, csrf, now+SESSION_SECONDS, now))
        return token, csrf

    def limited(self, c, identity, *, teacher=False, reset=False):
        now = int(time.time())
        if teacher:
            keys = [('teacher-ip:'+self.client_address[0], 5)]
            window = 120
        elif reset:
            keys = [('reset-ip:'+self.client_address[0], 25)]
            window = 900
        else:
            keys = [('ip:'+self.client_address[0], 80), ('identity:'+hashlib.sha256(identity.encode()).hexdigest(), 5)]
            window = 900
        self.server.store.begin_write(c, *(key for key, _ in keys))
        c.execute('DELETE FROM login_limits WHERE until_at<=?', (now,))
        retry_after = 0
        for key, limit in keys:
            row = c.execute('SELECT failures,until_at FROM login_limits WHERE key=?', (key,)).fetchone()
            if row and row['failures'] >= limit:
                retry_after = max(retry_after, row['until_at']-now)
        if retry_after:
            minutes = (retry_after+59)//60
            raise APIError(429, f'Çok fazla deneme. {minutes} dakika sonra tekrar dene.', retry_after=retry_after)
        for key, _ in keys:
            c.execute('INSERT INTO login_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET failures=login_limits.failures+1', (key, now+window))
        c.commit()

    def authenticated(self, c, identity):
        c.execute('DELETE FROM login_limits WHERE key=?', ('identity:'+hashlib.sha256(identity.encode()).hexdigest(),))

    def create_report(self, c):
        pending = c.execute('''SELECT id,name,surname,classroom,requested_at FROM students
            WHERE approved=0 ORDER BY requested_at,id''').fetchall()
        resets = c.execute('''SELECT r.request_id,s.id,s.name,s.surname,s.classroom,r.requested_at
            FROM password_reset_requests r JOIN students s ON s.id=r.student
            WHERE s.approved=1 ORDER BY r.requested_at,r.request_id''').fetchall()
        rows = c.execute('''SELECT id,name,surname,classroom,
            (SELECT COUNT(*) FROM projects WHERE student=s.id) projects,
            (SELECT COUNT(*) FROM progress WHERE student=s.id) missions,
            (SELECT COUNT(*) FROM repair_progress WHERE student=s.id AND stars>0) repairs,
            (SELECT COUNT(*) FROM robotics_progress WHERE student=s.id AND completed=1) robotics,
            (SELECT COALESCE(SUM(stars),0) FROM repair_progress WHERE student=s.id) stars,
            (SELECT COALESCE(SUM(attempts),0) FROM repair_progress WHERE student=s.id) attempts,
            (SELECT MAX(updated) FROM repair_progress WHERE student=s.id) last_activity,
            (SELECT MAX(last_seen) FROM auth_sessions WHERE student=s.id) last_seen
            FROM students s WHERE s.approved=1 ORDER BY classroom,name,surname''').fetchall()
        students = [dict(row) for row in rows]
        if not self.server.full_platform:
            for row in students:
                row.pop('projects')
                row.pop('missions')
        return dict(pending=[dict(row) for row in pending], passwordResets=[dict(row) for row in resets], students=students,
                    repairCount=REPAIR_COUNT, algorithmCount=len(ALGORITHMS), roboticsCount=len(robotics.MISSIONS))

    def student_report(self, c, student_id):
        student = c.execute('''SELECT id,name,surname,classroom,last_level FROM students
            WHERE id=? AND approved=1''', (student_id,)).fetchone() if 0 < student_id < 2**63 else None
        if not student:
            raise APIError(404, 'Onaylı öğrenci bulunamadı.')
        rows = c.execute('''SELECT level,attempts,hints,stars,updated FROM repair_progress
            WHERE student=?''', (student_id,)).fetchall()
        saved = {row['level']: row for row in rows}
        units = []
        for name, lessons in UNITS:
            unit_lessons = []
            for lesson in lessons:
                identifier = lesson['id']
                row = saved.get(identifier)
                unit_lessons.append(dict(
                    id=identifier, name=lesson['name'], started=row is not None,
                    stars=row['stars'] if row else 0, attempts=row['attempts'] if row else 0,
                    hints=row['hints'] if row else 0, updated=row['updated'] if row else None
                ))
            units.append(dict(name=name, lessons=unit_lessons))
        return dict(student={key: student[key] for key in ('id','name','surname','classroom')},
                    lastLevel=student['last_level'] if student['last_level'] in saved else None, units=units,
                    robotics=robotics.teacher_progress(c, student_id))

    def check_learning_mode(self, path):
        if self.server.full_platform:
            return
        section = path.removeprefix('/api/').split('/', 1)[0]
        if section in ('projects', 'progress', 'algorithm'):
            raise APIError(404, 'Bu bölüm şu anda kullanıma kapalı.')

    def do_GET(self):
        try:
            path = unquote(urlsplit(self.path).path)
            if not path.startswith('/api/'):
                return self.static(path)
            with self.server.store.connect() as c:
                if path == '/api/health':
                    return self.reply(200, dict(ok=True, version='4.0', database=c.execute('SELECT 1').fetchone()[0] == 1))
                if path == '/api/me':
                    session = self.session(c, required=False)
                    student = c.execute('SELECT id,name,surname,classroom FROM students WHERE id=?', (session['student'],)).fetchone() if session and session['role'] == 'student' else None
                    return self.reply(200, dict(student=dict(student) if student else None, role=session['role'] if session else None, csrf=session['csrf'] if session else None, idleSeconds=IDLE_SECONDS, fullPlatform=self.server.full_platform))
                session = self.session(c)
                if path == '/api/city/assignments':
                    if session['role'] != 'student':
                        raise APIError(403, 'Öğrenci oturumu gerekli.')
                    return self.reply(200, city.tasks(c, session['student']))
                if path == '/api/city':
                    self.server.store.begin_snapshot(c)
                    return self.reply(200, city.read(c, session))
                if path == '/api/quiz':
                    self.server.store.begin_snapshot(c)
                    return self.reply(200, quiz.read_overview(c, session))
                if path.startswith('/api/quiz/room/'):
                    self.server.store.begin_snapshot(c)
                    return self.reply(200, quiz.read_overview(c, session, path.removeprefix('/api/quiz/room/')))
                if path == '/api/admin/report' or path.startswith('/api/admin/students/'):
                    if session['role'] != 'teacher':
                        raise APIError(403, 'Öğretmen oturumu gerekli.')
                    self.server.store.begin_snapshot(c)
                    if path == '/api/admin/report':
                        return self.reply(200, self.create_report(c))
                    match = re.fullmatch('/api/admin/students/([0-9]{1,19})/progress', path)
                    if match:
                        return self.reply(200, self.student_report(c, int(match[1])))
                    raise APIError(404, 'İlerleme raporu bulunamadı.')
                if session['role'] != 'student':
                    raise APIError(403, 'Öğrenci oturumu gerekli.')
                self.check_learning_mode(path)
                sid = session['student']
                if path == '/api/projects':
                    return self.reply(200, [dict(r) for r in c.execute('SELECT id,title,updated,version FROM projects WHERE student=? ORDER BY updated DESC,id DESC', (sid,))])
                match = re.fullmatch('/api/projects/([0-9]+)', path)
                if match:
                    row = c.execute('SELECT id,title,content,version FROM projects WHERE id=? AND student=?', (int(match[1]), sid)).fetchone()
                    if not row:
                        raise APIError(404, 'Proje bulunamadı.')
                    result = dict(row)
                    result['content'] = json.loads(row['content'])
                    return self.reply(200, result)
                if path == '/api/progress':
                    return self.reply(200, [r[0] for r in c.execute('SELECT mission FROM progress WHERE student=?', (sid,))])
                if path == '/api/robotics':
                    return self.reply(200, robotics.read(c, sid))
                if path == '/api/repair':
                    return self.reply(200, dict(**self.repair_data(c, sid), units=repair_curriculum()))
                if path == '/api/algorithm':
                    return self.reply(200, {r['mission']: dict(commands=json.loads(r['commands']), attempts=r['attempts']) for r in c.execute('SELECT * FROM algorithm_work WHERE student=?', (sid,))})
                raise APIError(404, 'İşlem bulunamadı.')
        except APIError as e:
            self.reply(e.status, dict(error=e.message), retry_after=e.retry_after)
        except (ValueError, UnicodeError):
            self.reply(400, dict(error='Geçersiz istek.'))
        except (self.server.store.database_error, OSError):
            self.reply(503, dict(error='Veritabanına ulaşılamadı. Çalışmanı kapatma ve tekrar dene.'))

    def static(self, path):
        if path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
            return
        root = (ROOT/'static').resolve()
        target = (root/('index.html' if path == '/' else path.lstrip('/'))).resolve()
        if not target.is_relative_to(root) or not target.is_file() or target.suffix not in ('.html', '.js', '.css', '.svg', '.png', '.woff2', '.txt', '.xml'):
            raise APIError(404, 'Dosya bulunamadı.')
        data = target.read_bytes()
        rel = target.relative_to(root).as_posix()
        if rel.startswith('vendor/'):
            cache = 'public, max-age=31536000, immutable'
        elif target.suffix == '.html':
            cache = 'no-store'
        else:
            cache = 'public, max-age=0, must-revalidate, s-maxage=3600'
        self.send_response(200)
        self.headers_common(cache)
        self.send_header('Content-Type', {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.txt': 'text/plain', '.xml': 'application/xml'}.get(target.suffix, mimetypes.guess_type(target)[0] or 'application/octet-stream')+'; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def repair_data(self, c, sid):
        rows = c.execute('SELECT * FROM repair_progress WHERE student=? ORDER BY level', (sid,)).fetchall()
        last = c.execute('SELECT last_level FROM students WHERE id=?', (sid,)).fetchone()
        done = {row['level']: row['stars'] for row in rows if row['stars'] and row['level'] in LESSONS}
        levels = {row['level']: dict(json.loads(row['state']), attempts=row['attempts'],
                                    hints=row['hints'], version=row['version'])
                  for row in rows if row['level'] in LESSONS}
        available, next_lesson = repair_access(levels, done)
        return dict(done=done, levels=levels, last=last[0] if last else 0,
                    available=city.access(c, sid, available), nextLesson=next_lesson)

    def do_POST(self):
        try:
            if self.headers.get('X-RoboLab-Request') != '1':
                raise APIError(403, 'İstek doğrulanamadı.')
            origin = self.headers.get('Origin')
            if origin and origin != ('https' if self.server.secure else 'http')+'://'+self.headers.get('Host', ''):
                raise APIError(403, 'Başka bir siteden istek kabul edilmiyor.')
            if self.headers.get('Content-Type', '').split(';')[0] != 'application/json':
                raise APIError(415, 'JSON içeriği gerekli.')
            length = int(self.headers.get('Content-Length', '0'))
            if length > MAX_BODY:
                # Drain a bounded body before replying, avoiding Windows TCP reset
                # discarding the 413 response for slightly oversized requests.
                self.rfile.read(min(length, MAX_BODY+1))
                raise APIError(413, 'İstek çok büyük.')
            if not 0 < length <= MAX_BODY:
                raise APIError(413, 'İstek çok büyük veya boş.')
            data = json.loads(self.rfile.read(length), parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
            if not isinstance(data, dict):
                raise ValueError()
            path = urlsplit(self.path).path
            with self.server.store.connect() as c:
                if path in ('/api/login', '/api/register', '/api/reset-password', '/api/admin/login'):
                    return self.login(c, path, data)
                session = self.session(c)
                self.check_csrf(session)
                if path == '/api/city':
                    self.server.store.begin_write(c, 'city', f"student:{session['student']}")
                    result = city.act(c, self.session(c), data, APIError)
                    c.commit()
                    return self.reply(200, result)
                if path == '/api/quiz':
                    action = data.get('action')
                    scope = 'quiz' if session['role'] == 'teacher' else f"quiz:{data.get('code', session['student'])}"
                    self.server.store.begin_write(c, scope)
                    result = (quiz.teacher_action(c, action, data, APIError)
                              if session['role'] == 'teacher'
                              else quiz.student_action(c, session['student'], action, data, APIError))
                    c.commit()
                    return self.reply(200, result)
                if path == '/api/logout':
                    c.execute('DELETE FROM auth_sessions WHERE token=?', (self.token(),))
                    c.commit()
                    return self.reply(200, dict(ok=True), self.cookie())
                if path == '/api/session/touch':
                    c.execute('UPDATE auth_sessions SET last_seen=? WHERE token=?', (int(time.time()), self.token()))
                    c.commit()
                    return self.reply(200, dict(ok=True))
                if path.startswith('/api/admin/'):
                    if session['role'] != 'teacher':
                        raise APIError(403, 'Öğretmen oturumu gerekli.')
                    return self.admin_action(c, path, data)
                if session['role'] != 'student':
                    raise APIError(403, 'Öğrenci oturumu gerekli.')
                self.check_learning_mode(path)
                sid = session['student']
                if path in ('/api/robotics/example', '/api/robotics/run', '/api/robotics/sketch'):
                    return self.reply(200, robotics.act(c, sid, path.rsplit('/', 1)[1], data, APIError))
                self.server.store.begin_write(c, f'student:{sid}')
                if path in ('/api/robotics/state', '/api/robotics/test', '/api/robotics/hint', '/api/robotics/reset'):
                    try:
                        result = robotics.act(c, sid, path.rsplit('/', 1)[1], data, APIError)
                    except robotics.DraftConflict as conflict:
                        return self.reply(409, dict(code='robotics_conflict', version=conflict.version,
                                                    error='Bu proje başka bir sekmede güncellendi.'))
                    c.commit()
                    return self.reply(200, result)
                if path == '/api/projects':
                    title = data.get('title')
                    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 100:
                        raise ValueError('Proje adı 1–100 karakter olmalı.')
                    content = json.dumps(validate_project(data.get('content')), ensure_ascii=False)
                    pid = data.get('id')
                    if pid is not None:
                        if type(pid) is not int:
                            raise ValueError('Geçersiz proje.')
                        old = c.execute('SELECT version FROM projects WHERE id=? AND student=?', (pid, sid)).fetchone()
                        if not old:
                            raise APIError(404, 'Proje bulunamadı.')
                        if data.get('version') != old['version']:
                            raise APIError(409, 'Bu proje başka bir bilgisayarda değiştirildi. Güncel kaydı aç veya farklı adla yeni proje kaydet.')
                        c.execute('UPDATE projects SET title=?,content=?,updated=CURRENT_TIMESTAMP,version=version+1 WHERE id=? AND student=?', (title.strip(), content, pid, sid))
                        version = old['version']+1
                    else:
                        pid = self.server.store.insert_project(c, sid, title.strip(), content)
                        version = 1
                    c.commit()
                    return self.reply(200, dict(id=pid, version=version))
                if path in ('/api/repair/state', '/api/repair/test', '/api/repair/hint', '/api/repair/reset'):
                    return self.repair_action(c, sid, path, data)
                if path in ('/api/algorithm/state', '/api/algorithm/test'):
                    mission, commands = data.get('mission'), data.get('commands')
                    if type(mission) is not int or not 0 <= mission < len(ALGORITHMS) or not isinstance(commands, list) or len(commands) > 40 or any(not isinstance(v, str) or v not in ('F', 'L', 'R', 'F2', 'F3') for v in commands):
                        raise ValueError('Geçersiz algoritma.')
                    result = evaluate_algorithm(mission, commands) if path.endswith('/test') else dict(ok=True)
                    c.execute('INSERT INTO algorithm_work(student,mission,commands,attempts) VALUES(?,?,?,?) ON CONFLICT(student,mission) DO UPDATE SET commands=excluded.commands,attempts=algorithm_work.attempts+excluded.attempts', (sid, mission, json.dumps(commands), int(path.endswith('/test'))))
                    if path.endswith('/test') and result['ok']:
                        c.execute('INSERT INTO progress VALUES(?,?) ON CONFLICT(student,mission) DO NOTHING', (sid, mission))
                    c.commit()
                    return self.reply(200, result)
                raise APIError(404, 'İşlem bulunamadı.')
        except APIError as e:
            self.reply(e.status, dict(error=e.message), retry_after=e.retry_after)
        except (ValueError, TypeError, KeyError, UnicodeError) as e:
            self.reply(400, dict(error=str(e) if isinstance(e, ValueError) and str(e) else 'Geçersiz istek.'))
        except (self.server.store.database_error, OSError):
            self.reply(503, dict(error='Kayıt tamamlanamadı. Çalışmanı kapatma ve tekrar dene.'))

    def login(self, c, path, data):
        teacher = path == '/api/admin/login'
        reset = path == '/api/reset-password'
        identity = 'teacher' if teacher else '|'.join(normalized(str(data.get(k, ''))) for k in ('classroom', 'name', 'surname'))
        self.limited(c, identity, teacher=teacher, reset=reset)
        if teacher:
            username, password = data.get('username'), data.get('password')
            if (not isinstance(username, str) or not 1 <= len(username.strip()) <= 60
                    or not isinstance(password, str) or not 1 <= len(password) <= 200):
                raise ValueError('Kullanıcı adı ve şifre gerekli.')
            if not self.server.teacher_account.matches(username, password):
                raise APIError(403, 'Kullanıcı adı veya şifre hatalı.')
            sid, role = None, 'teacher'
        else:
            pin = data.get('pin', '')
            if not isinstance(pin, str):
                raise ValueError('Geçersiz PIN.')
            fields = [data.get(k) for k in ('name', 'surname', 'classroom')]
            if any(not isinstance(v, str) or not 1 <= len(v.strip()) <= 60 or any(ord(x) < 32 for x in v) for v in fields) or not re.fullmatch('[0-9]{4,8}', pin):
                raise ValueError('Ad, soyad, sınıf ve 4–8 rakamlı PIN gerekli.')
            if reset and data.get('pinConfirmation') != pin:
                raise ValueError('Yeni PIN ve tekrarı aynı olmalı.')
            legacy_identity = '|'.join(str(data.get(k, '')).strip().casefold() for k in ('classroom', 'name', 'surname'))
            row = c.execute('SELECT * FROM students WHERE identity IN (?,?)', (identity, legacy_identity)).fetchone()
            if reset:
                salt = secrets.token_hex(16)
                encoded = digest(pin, salt)
                if row and row['approved']:
                    sid = row['id']
                    self.server.store.begin_write(c, f'student:{sid}')
                    c.execute('''INSERT INTO password_reset_requests
                        (student,request_id,salt,pin,iterations,requested_at)
                        SELECT id,?,?,?,?,? FROM students WHERE id=? AND approved=1
                        ON CONFLICT(student) DO NOTHING''',
                        (secrets.token_hex(16), salt, encoded, ITERATIONS, int(time.time()), sid))
                    c.commit()
                return self.reply(202, dict(ok=True, pending=True))
            if path == '/api/register':
                if row:
                    raise APIError(409, 'Bu öğrenci için daha önce kayıt gönderilmiş. Öğrenci girişi sekmesini kullan.')
                salt = secrets.token_hex(16)
                encoded = digest(pin, salt)
                self.server.store.begin_write(c, 'registration:'+identity)
                try:
                    c.execute('''INSERT INTO students(name,surname,classroom,identity,salt,pin,iterations,approved,requested_at)
                        VALUES(?,?,?,?,?,?,?,0,?)''',
                        (*[v.strip() for v in fields], identity, salt, encoded, ITERATIONS, int(time.time())))
                except self.server.store.integrity_error:
                    raise APIError(409, 'Bu öğrenci zaten kayıtlı.')
                self.authenticated(c, identity)
                c.commit()
                return self.reply(202, dict(ok=True, pending=True))
            else:
                if row:
                    self.server.store.begin_write(c, f"student:{row['id']}")
                    row = c.execute('SELECT * FROM students WHERE id=?', (row['id'],)).fetchone()
                encoded = digest(pin, row['salt'] if row else '0'*32, row['iterations'] if row else ITERATIONS)
                if not row or not hmac.compare_digest(row['pin'], encoded):
                    raise APIError(403, 'Giriş bilgileri veya PIN hatalı.')
                sid = row['id']
                if not row['approved']:
                    self.authenticated(c, identity)
                    c.commit()
                    return self.reply(403, dict(error='Kaydın öğretmen onayı bekliyor. Onaydan sonra giriş yapabilirsin.', pending=True))
                if row['iterations'] < ITERATIONS:
                    salt = secrets.token_hex(16)
                    c.execute('UPDATE students SET salt=?,pin=?,iterations=? WHERE id=?', (salt, digest(pin, salt), ITERATIONS, sid))
            role = 'student'
        if teacher:
            c.execute('DELETE FROM login_limits WHERE key=?', ('teacher-ip:'+self.client_address[0],))
        else:
            self.authenticated(c, identity)
        token, csrf = self.create_session(c, sid, role)
        c.commit()
        return self.reply(200, dict(ok=True, csrf=csrf, role=role), self.cookie(token))

    def repair_action(self, c, sid, path, data):
        level = data.get('level')
        if type(level) is not int or level not in LESSONS:
            raise ValueError('Bölüm bulunamadı.')
        saved = dict(c.execute('SELECT level,stars FROM repair_progress WHERE student=?', (sid,)).fetchall())
        available, _ = repair_access(saved, {identifier for identifier, stars in saved.items() if stars})
        if level not in city.access(c, sid, available):
            raise APIError(403, 'Önce önceki bölümleri tamamla.')
        old = c.execute('SELECT * FROM repair_progress WHERE student=? AND level=?', (sid, level)).fetchone()
        version = old['version'] if old else 0
        expected = data.get('version')
        if type(expected) is not int or expected < 0:
            raise APIError(400, 'Devre sürümü bulunamadı. Yeni kayıttan önce sayfayı yenile.')
        is_draft = path.endswith('/state')
        if not is_draft and expected != version:
            return self.repair_conflict(version)
        previous = json.loads(old['state']) if old else {}
        initial = dict(w=repair_config(level)['wires'], sw=False, visited=False)
        answer = previous.get('activity', {}).get('answer')
        if path.endswith('/reset'):
            state = initial
            previous, answer = {}, None
        elif path.endswith('/hint'):
            state = previous if old else initial
        else:
            state = data.get('state')
            if not isinstance(state, dict):
                raise ValueError('Bölüm bilgisi gerekli.')
            answer = state.get('answer', answer)
            state = dict(w=state.get('w'), sw=state.get('sw', False), visited=state.get('visited', False))
        testing = path.endswith('/test')
        result = assess_activity(level, state, previous, answer, evaluate_repair(level, state), testing)
        if testing or is_draft:
            save_workbench(level, state, data['state'], previous)
        machine = LESSONS[level].get('automation')
        if machine:
            result = observe(machine, state, previous, result, data.get('event'), testing)
        if testing:
            state['lastTest'] = result
        elif is_draft and 'lastTest' in previous:
            if all(state[key] == previous.get(key) for key in ('w', 'sw')):
                if state.get('activity') == previous.get('activity'):
                    state['lastTest'] = previous['lastTest']
                elif ((LESSONS[level]['activity'] or {}).get('kind') == 'trace' and result['ok']
                      and previous['lastTest'].get('lit')):
                    state['lastTest'] = trace_feedback(level, state, result, tested=False)
        attempts, hints, stars = (old['attempts'], old['hints'], old['stars']) if old else (0, 0, 0)
        same_draft = is_draft and old is not None and state == previous
        if expected != version and not (expected < version and same_draft):
            return self.repair_conflict(version)
        attempts += int(testing and not (result.get('needsOpen') or result.get('pendingActivity')))
        hints += int(path.endswith('/hint'))
        if testing and result['ok']:
            c.execute("UPDATE city_tasks SET finished=1 WHERE student=? AND level=? AND finished=0",
                      (sid, level))
            stars = 3  # Trying again or asking for help never costs a reward.
        # Opening or retrying an unchanged draft must not invalidate another tab's version.
        if not same_draft:
            c.execute('''INSERT INTO repair_progress(student,level,state,attempts,hints,stars,version)
                         VALUES(?,?,?,?,?,?,?) ON CONFLICT(student,level) DO UPDATE SET
                         state=excluded.state,attempts=excluded.attempts,hints=excluded.hints,
                         stars=excluded.stars,version=excluded.version,updated=CURRENT_TIMESTAMP''',
                      (sid, level, json.dumps(state), attempts, hints, stars, version + 1))
        if expected == version:
            c.execute('UPDATE students SET last_level=? WHERE id=? AND last_level<>?', (level, sid, level))
        progress = self.repair_data(c, sid)
        c.commit()
        return self.reply(200, dict(**result, attempts=attempts, hints=hints, stars=stars, data=progress))

    def repair_conflict(self, version):
        return self.reply(409, dict(code='repair_conflict', version=version,
                                    error='Bu devre başka bir oturumda güncellendi.'))

    def admin_action(self, c, path, data):
        store = self.server.store
        if path in ('/api/admin/approve-password-reset', '/api/admin/reject-password-reset'):
            sid, request_id = data.get('id'), data.get('requestId')
            if (type(sid) is not int or not 0 < sid < 2**63
                    or not isinstance(request_id, str) or not re.fullmatch('[a-f0-9]{32}', request_id)):
                raise ValueError('Geçersiz PIN sıfırlama talebi.')
            store.begin_write(c, f'student:{sid}')
            request = c.execute('''SELECT r.salt,r.pin,r.iterations
                FROM password_reset_requests r JOIN students s ON s.id=r.student
                WHERE r.student=? AND r.request_id=? AND s.approved=1''', (sid, request_id)).fetchone()
            if not request:
                raise APIError(409, 'Bu talep artık beklemiyor. Listeyi yenileyin.')
            approve = path.endswith('/approve-password-reset')
            if approve:
                c.execute('UPDATE students SET salt=?,pin=?,iterations=? WHERE id=?',
                          (request['salt'], request['pin'], request['iterations'], sid))
                c.execute('DELETE FROM auth_sessions WHERE student=?', (sid,))
            c.execute('DELETE FROM password_reset_requests WHERE student=? AND request_id=?', (sid, request_id))
            c.execute('INSERT INTO audit(event,detail) VALUES(?,?)',
                      ('approve-password-reset' if approve else 'reject-password-reset', json.dumps(dict(id=sid))))
            c.commit()
            return self.reply(200, dict(ok=True))
        if path == '/api/admin/approve-student':
            sid = data.get('id')
            if type(sid) is not int or not 0 < sid < 2**63:
                raise ValueError('Geçersiz öğrenci numarası.')
            if store.cloud_backups:
                store.begin_write(c, f'student:{sid}')
            approved = c.execute('UPDATE students SET approved=1 WHERE id=? AND approved=0', (sid,))
            if approved.rowcount:
                c.execute('INSERT INTO audit(event,detail) VALUES(?,?)', ('approve-student', json.dumps(dict(id=sid))))
            elif not c.execute('SELECT 1 FROM students WHERE id=?', (sid,)).fetchone():
                raise APIError(404, 'Kayıt bulunamadı.')
            c.commit()
            return self.reply(200, dict(ok=True))
        if path == '/api/admin/backup':
            if store.cloud_backups:
                store.begin_snapshot(c)
                filename, download = store.backup(c)
            else:
                filename, download = store.backup().name, None
            c.execute('INSERT INTO audit(event,detail) VALUES(?,?)', ('backup', filename))
            c.commit()
            return self.reply(200, dict(ok=True, filename=filename, download=download, cloud=store.cloud_backups))
        if path == '/api/admin/delete-student':
            sid = data.get('id')
            valid = type(sid) is int and 0 < sid < 2**63
            if valid and store.cloud_backups:
                store.begin_write(c, f'student:{sid}')
            row = c.execute('SELECT * FROM students WHERE id=?', (sid,)).fetchone() if valid else None
            if not row:
                raise APIError(404, 'Öğrenci bulunamadı.')
            if data.get('confirm') != f"{row['name']} {row['surname']}":
                raise APIError(400, 'Silmek için öğrencinin adını ve soyadını eksiksiz yaz.')
            filename = store.backup(c, student=sid)[0] if store.cloud_backups else store.backup().name
            for table in ('projects', 'progress', 'repair_progress', 'algorithm_work', 'robotics_progress', 'quiz_players', 'quiz_answers', 'quiz_stats', 'auth_sessions'):
                c.execute(f'DELETE FROM {table} WHERE student=?', (sid,))
            c.execute('DELETE FROM students WHERE id=?', (sid,))
            c.execute('INSERT INTO audit(event,detail) VALUES(?,?)', ('delete-student', json.dumps(dict(id=sid, backup=filename))))
            c.commit()
            return self.reply(200, dict(ok=True, backup=filename))
        raise APIError(404, 'İşlem bulunamadı.')


class Handler(ApplicationHandler, BaseHTTPRequestHandler):
    server_version = 'RoboLab'
    sys_version = ''
    timeout = 15

    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[1]).startswith('5'):
            print('RoboLab: sunucu isteği başarısız.', flush=True)


def enable_tls(server, certificate, key):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(certificate, key)
    server.socket = context.wrap_socket(server.socket, server_side=True)


def main():
    parser = argparse.ArgumentParser(description='RoboLab yerel ağ eğitim sunucusu')
    parser.add_argument('--host', default=os.getenv('ROBOLAB_HOST', '0.0.0.0'))
    parser.add_argument('--port', type=int, default=int(os.getenv('PORT', '8080')))
    parser.add_argument('--db', default=os.getenv('ROBOLAB_DB', str(ROOT/'robolab.db')))
    parser.add_argument('--backup', action='store_true', help='Doğrulanmış SQLite yedeği oluştur ve çık')
    args = parser.parse_args()
    store = Store(args.db)
    if args.backup:
        print(store.backup(), flush=True)
        return
    admin_username, configured_password = teacher_settings()
    admin_password = configured_password or secrets.token_urlsafe(12)
    cert, key = os.getenv('ROBOLAB_TLS_CERT'), os.getenv('ROBOLAB_TLS_KEY')
    if bool(cert) != bool(key):
        parser.error('HTTPS için hem ROBOLAB_TLS_CERT hem ROBOLAB_TLS_KEY gerekli.')
    full_platform = os.getenv('ROBOLAB_FULL_PLATFORM') == '1'
    server = RoboServer((args.host, args.port), args.db, admin_username, admin_password, bool(cert),
                        full_platform=full_platform)
    if cert:
        enable_tls(server, cert, key)
    scheme = 'https' if cert else 'http'
    try:
        addresses = sorted({r[4][0] for r in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET) if not r[4][0].startswith('127.')})
    except OSError:
        addresses = []
    print(f'RoboLab: {scheme}://localhost:{args.port}', flush=True)
    for ip in addresses:
        print(f'Yerel ağ: {scheme}://{ip}:{args.port}', flush=True)
    print(f'Öğretmen kullanıcı adı: {admin_username}', flush=True)
    if not configured_password:
        print(f'Öğretmen şifresi: {admin_password}', flush=True)
    print(f'Veritabanı: {store.path}\nKapatmak için Ctrl+C', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nRoboLab kapatılıyor.', flush=True)
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
