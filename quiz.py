"""Kahoot-style live classroom quiz & solo practice engine for RoboLab."""

import json
import random
import secrets
import time
from pathlib import Path

from quiz_bank import (
    BUILTIN_BY_ID,
    BUILTIN_QUESTIONS,
    CATEGORIES,
    CATEGORY_IDS,
    QUESTION_CATEGORY_IDS,
    TEST_PACKS,
    TEST_PACKS_BY_ID,
)

SCHEMA = Path(__file__).with_suffix('.sql')
MIN_SECONDS = 10
MAX_SECONDS = 60
DEFAULT_COUNT = 8


def now_ms():
    return int(time.time() * 1000)


def now_s():
    return int(time.time())


def clean_text(value, minimum, maximum, label):
    if not isinstance(value, str):
        raise ValueError(f'{label} metin olmalı.')
    text = value.strip()
    if not minimum <= len(text) <= maximum:
        raise ValueError(f'{label} {minimum} ile {maximum} karakter arasında olmalı.')
    return text


def list_custom_questions(c):
    rows = c.execute(
        'SELECT id,category,prompt,options,answer,explanation,seconds,created_at FROM quiz_questions ORDER BY created_at DESC'
    ).fetchall()
    return [
        dict(
            id=r['id'],
            category=r['category'],
            prompt=r['prompt'],
            options=json.loads(r['options']),
            answer=r['answer'],
            explanation=r['explanation'],
            seconds=r['seconds'],
            custom=True,
        )
        for r in rows
    ]


def shuffle_question(item):
    """Return a copy of the question with its 4 options randomly shuffled."""
    pairs = list(enumerate(item['options']))
    random.shuffle(pairs)
    new_options = [opt for _, opt in pairs]
    new_answer = next(new_idx for new_idx, (old_idx, _) in enumerate(pairs) if old_idx == item['answer'])
    return dict(item, options=new_options, answer=new_answer)


def all_questions(c, category='all'):
    custom = list_custom_questions(c)
    if category == 'custom':
        return custom
    pool = list(BUILTIN_QUESTIONS) + custom
    if category == 'all':
        return pool
    return [item for item in pool if item['category'] == category]


def pack_catalog():
    return [
        dict(id=p['id'], name=p['name'], subtitle=p['subtitle'], icon=p['icon'], count=len(p['question_ids']))
        for p in TEST_PACKS
    ]


def pack_questions(pack_id):
    pack = TEST_PACKS_BY_ID.get(pack_id)
    if not pack:
        raise ValueError('Test paketi bulunamadı.')
    return [shuffle_question(BUILTIN_BY_ID[qid]) for qid in pack['question_ids']]


def category_counts(c):
    custom = list_custom_questions(c)
    pool = list(BUILTIN_QUESTIONS) + custom
    counts = {'all': len(pool), 'custom': len(custom)}
    for cid in QUESTION_CATEGORY_IDS:
        if cid != 'custom':
            counts[cid] = sum(1 for item in pool if item['category'] == cid)
    return [dict(id=cid, name=name, icon=icon, count=counts.get(cid, 0)) for cid, name, icon in CATEGORIES]


def student_stats(c, sid):
    row = c.execute('SELECT games,podiums,best_score,best_pct,total_correct FROM quiz_stats WHERE student=?', (sid,)).fetchone()
    if not row:
        return dict(games=0, podiums=0, bestScore=0, bestPct=0, totalCorrect=0)
    return dict(
        games=int(row['games']),
        podiums=int(row['podiums']),
        bestScore=int(row['best_score']),
        bestPct=int(row['best_pct']),
        totalCorrect=int(row['total_correct']),
    )


def record_stat(c, sid, *, score=0, correct=0, pct=0, podium=False):
    old = student_stats(c, sid)
    games = old['games'] + 1
    podiums = old['podiums'] + int(bool(podium))
    best_score = max(old['bestScore'], int(score))
    best_pct = max(old['bestPct'], int(pct))
    total_correct = old['totalCorrect'] + int(correct)
    c.execute(
        '''INSERT INTO quiz_stats(student,games,podiums,best_score,best_pct,total_correct)
           VALUES(?,?,?,?,?,?) ON CONFLICT(student) DO UPDATE SET
           games=excluded.games,podiums=excluded.podiums,best_score=excluded.best_score,
           best_pct=excluded.best_pct,total_correct=excluded.total_correct''',
        (sid, games, podiums, best_score, best_pct, total_correct),
    )


def normalize_code(raw):
    if not isinstance(raw, str):
        return ''
    digits = ''.join(ch for ch in raw if ch.isdigit())
    return digits if len(digits) == 6 else ''


def generate_code(c):
    for _ in range(40):
        code = f'{secrets.randbelow(900000) + 100000:06d}'
        if not c.execute('SELECT 1 FROM quiz_rooms WHERE code=?', (code,)).fetchone():
            return code
    raise RuntimeError('Oda kodu üretilemedi.')


def room_players(c, code):
    rows = c.execute(
        '''SELECT p.student,p.score,p.correct,p.streak,s.name,s.surname,s.classroom,
                  COALESCE(r.paint, '#64efce') paint, COALESCE(r.nickname, 'Piko') nickname
           FROM quiz_players p
           JOIN students s ON s.id=p.student
           LEFT JOIN city_robots r ON r.student=p.student
           WHERE p.room_code=?
           ORDER BY p.score DESC, p.correct DESC, p.joined_at ASC''',
        (code,),
    ).fetchall()
    return [
        dict(
            student=r['student'],
            name=f"{r['name']} {r['surname']}",
            classroom=r['classroom'],
            score=int(r['score']),
            correct=int(r['correct']),
            streak=int(r['streak']),
            paint=r['paint'],
            nickname=r['nickname'],
        )
        for r in rows
    ]


def room_snapshot(c, room, *, teacher=False, sid=None):
    questions = json.loads(room['questions'])
    q_index = int(room['q_index'])
    phase = room['phase']
    players = room_players(c, room['code'])
    total = len(questions)
    current = questions[q_index] if 0 <= q_index < total else None
    remaining = 0
    if phase == 'question' and current:
        elapsed = (now_ms() - int(room['started_at'])) / 1000.0
        remaining = max(0, int(current['seconds'] - elapsed + 0.99))

    ans_rows = c.execute(
        'SELECT student,choice,is_correct,points FROM quiz_answers WHERE room_code=? AND q_index=?',
        (room['code'], q_index),
    ).fetchall() if current else []
    answered_count = len(ans_rows)
    counts = [0, 0, 0, 0]
    for r in ans_rows:
        if 0 <= r['choice'] < 4:
            counts[r['choice']] += 1

    q_view = None
    if current and phase in ('question', 'reveal'):
        q_view = dict(
            index=q_index,
            total=total,
            category=current['category'],
            prompt=current['prompt'],
            options=current['options'],
            seconds=current['seconds'],
        )
        if phase == 'reveal' or teacher:
            q_view['answer'] = current['answer']
            q_view['explanation'] = current['explanation']

    payload = dict(
        code=room['code'],
        title=room['title'],
        category=room['category'],
        phase=phase,
        qIndex=q_index,
        total=total,
        remaining=remaining,
        question=q_view,
        playerCount=len(players),
        answeredCount=answered_count,
        counts=counts if (phase == 'reveal' or teacher) else None,
        leaderboard=players[:10] if (teacher or phase in ('reveal', 'podium', 'lobby')) else [],
    )
    if sid is not None:
        my_rank = next((i + 1 for i, p in enumerate(players) if p['student'] == sid), None)
        me = next((p for p in players if p['student'] == sid), None)
        my_ans = next((r for r in ans_rows if r['student'] == sid), None)
        payload['me'] = dict(
            rank=my_rank,
            score=me['score'] if me else 0,
            correct=me['correct'] if me else 0,
            streak=me['streak'] if me else 0,
            answered=my_ans is not None,
            choice=my_ans['choice'] if my_ans else None,
            isCorrect=bool(my_ans['is_correct']) if (my_ans and phase == 'reveal') else None,
            points=int(my_ans['points']) if (my_ans and phase == 'reveal') else 0,
        )
    return payload


def read_overview(c, session, room_code=None):
    teacher = session['role'] == 'teacher'
    sid = session['student']
    if room_code:
        code = normalize_code(room_code)
        room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone() if code else None
        if not room:
            return dict(room=None, closed=True)
        if not teacher:
            joined = c.execute('SELECT 1 FROM quiz_players WHERE room_code=? AND student=?', (code, sid)).fetchone()
            if not joined:
                return dict(room=None, closed=True)
        return dict(room=room_snapshot(c, room, teacher=teacher, sid=sid))

    result = dict(categories=category_counts(c), tests=pack_catalog())
    if teacher:
        latest = c.execute("SELECT * FROM quiz_rooms WHERE phase<>'podium' ORDER BY created_at DESC LIMIT 1").fetchone()
        result['room'] = room_snapshot(c, latest, teacher=True) if latest else None
        result['customQuestions'] = list_custom_questions(c)
    else:
        result['stats'] = student_stats(c, sid)
        active = c.execute(
            '''SELECT r.* FROM quiz_rooms r
               JOIN quiz_players p ON p.room_code=r.code
               WHERE p.student=? AND r.phase<>'podium'
               ORDER BY r.created_at DESC LIMIT 1''',
            (sid,),
        ).fetchone()
        result['activeCode'] = active['code'] if active else None
    return result


def student_action(c, sid, action, data, error):
    if action == 'join':
        code = normalize_code(data.get('code', ''))
        if not code:
            raise ValueError('6 rakamlı sınıf kodunu gir.')
        room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone()
        if not room:
            raise error(404, 'Bu koda ait aktif yarışma bulunamadı. Kodu kontrol et.')
        if room['phase'] == 'podium':
            raise error(409, 'Bu yarışma sona erdi.')
        c.execute(
            '''INSERT INTO quiz_players(room_code,student,score,correct,streak,joined_at)
               VALUES(?,?,0,0,0,?) ON CONFLICT(room_code,student) DO NOTHING''',
            (code, sid, now_s()),
        )
        return dict(ok=True, room=room_snapshot(c, room, sid=sid))

    if action == 'answer':
        code = normalize_code(data.get('code', ''))
        choice = data.get('choice')
        if not code or type(choice) is not int or not 0 <= choice <= 3:
            raise ValueError('Geçersiz cevap seçimi.')
        room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone()
        if not room:
            raise error(404, 'Yarışma odası bulunamadı.')
        if room['phase'] != 'question':
            raise error(409, 'Bu soru için cevap süresi kapandı.')
        player = c.execute('SELECT * FROM quiz_players WHERE room_code=? AND student=?', (code, sid)).fetchone()
        if not player:
            raise error(403, 'Önce sınıf koduyla odaya katıl.')
        q_index = int(room['q_index'])
        existing = c.execute(
            'SELECT 1 FROM quiz_answers WHERE room_code=? AND student=? AND q_index=?',
            (code, sid, q_index),
        ).fetchone()
        if existing:
            return dict(ok=True, room=room_snapshot(c, room, sid=sid))
        questions = json.loads(room['questions'])
        current = questions[q_index]
        elapsed = max(0.0, (now_ms() - int(room['started_at'])) / 1000.0)
        limit = float(current['seconds'])
        if elapsed > limit + 1.5:
            raise error(409, 'Süre doldu.')
        is_correct = int(choice == current['answer'])
        new_streak = (int(player['streak']) + 1) if is_correct else 0
        if is_correct:
            ratio = max(0.0, min(1.0, (limit - elapsed) / max(1.0, limit)))
            speed_bonus = int(round(500 * ratio))
            streak_bonus = 100 * min(new_streak - 1, 3)
            points = 500 + speed_bonus + streak_bonus
        else:
            points = 0
        c.execute(
            '''INSERT INTO quiz_answers(room_code,student,q_index,choice,is_correct,points,answered_at)
               VALUES(?,?,?,?,?,?,?)''',
            (code, sid, q_index, choice, is_correct, points, now_ms()),
        )
        c.execute(
            '''UPDATE quiz_players SET score=score+?, correct=correct+?, streak=?
               WHERE room_code=? AND student=?''',
            (points, is_correct, new_streak, code, sid),
        )
        return dict(ok=True, room=room_snapshot(c, room, sid=sid))

    if action == 'solo-start':
        test_id = data.get('testId')
        if test_id:
            picked = pack_questions(test_id)
            return dict(ok=True, category=test_id, testId=test_id, questions=picked)
        category = data.get('category', 'all')
        if category not in CATEGORY_IDS:
            raise ValueError('Geçersiz kategori.')
        pool = all_questions(c, category)
        if not pool:
            raise ValueError('Bu kategoride henüz soru yok.')
        count = min(int(data.get('count', DEFAULT_COUNT)), len(pool), 20)
        count = max(1, count)
        picked = [shuffle_question(item) for item in random.sample(pool, count)]
        return dict(ok=True, category=category, questions=picked)

    if action == 'solo-finish':
        score = data.get('score', 0)
        correct = data.get('correct', 0)
        total = data.get('total', 0)
        if (type(score) is not int or type(correct) is not int or type(total) is not int
                or not 1 <= total <= 25 or not 0 <= correct <= total or not 0 <= score <= total * 1400):
            raise ValueError('Geçersiz yarışma sonucu.')
        pct = int(round(100 * correct / total))
        record_stat(c, sid, score=score, correct=correct, pct=pct, podium=False)
        stats = student_stats(c, sid)
        return dict(ok=True, pct=pct, stats=stats)

    raise error(400, 'Bilinmeyen yarışma işlemi.')


def teacher_action(c, action, data, error):
    if action == 'add-question':
        category = data.get('category', 'custom')
        if category not in QUESTION_CATEGORY_IDS:
            raise ValueError('Geçersiz kategori.')
        prompt = clean_text(data.get('prompt'), 6, 260, 'Soru metni')
        raw_options = data.get('options')
        if not isinstance(raw_options, list) or len(raw_options) != 4:
            raise ValueError('Tam 4 şık girmelisiniz.')
        options = [clean_text(opt, 1, 140, f'{i+1}. şık') for i, opt in enumerate(raw_options)]
        answer = data.get('answer')
        if type(answer) is not int or not 0 <= answer <= 3:
            raise ValueError('Doğru şık seçilmelidir.')
        seconds = data.get('seconds', 20)
        if type(seconds) is not int or not MIN_SECONDS <= seconds <= MAX_SECONDS:
            raise ValueError(f'Süre {MIN_SECONDS}–{MAX_SECONDS} saniye arasında olmalı.')
        explanation = clean_text(data.get('explanation', ''), 0, 240, 'Açıklama') if data.get('explanation') else ''
        qid = 'q-' + secrets.token_hex(6)
        c.execute(
            '''INSERT INTO quiz_questions(id,category,prompt,options,answer,explanation,seconds,created_at)
               VALUES(?,?,?,?,?,?,?,?)''',
            (qid, category, prompt, json.dumps(options, ensure_ascii=False), answer, explanation, seconds, now_s()),
        )
        return dict(ok=True, id=qid, customQuestions=list_custom_questions(c), categories=category_counts(c))

    if action == 'delete-question':
        qid = data.get('id')
        if not isinstance(qid, str) or not qid.startswith('q-'):
            raise ValueError('Geçersiz soru kimliği.')
        c.execute('DELETE FROM quiz_questions WHERE id=?', (qid,))
        return dict(ok=True, customQuestions=list_custom_questions(c), categories=category_counts(c))

    if action == 'create-room':
        test_id = data.get('testId')
        if test_id:
            pack = TEST_PACKS_BY_ID.get(test_id)
            if not pack:
                raise ValueError('Test paketi bulunamadı.')
            picked = pack_questions(test_id)
            category = test_id
            default_title = pack['name']
        else:
            category = data.get('category', 'all')
            if category not in CATEGORY_IDS:
                raise ValueError('Geçersiz kategori.')
            pool = all_questions(c, category)
            if not pool:
                raise ValueError('Seçilen kategoride henüz soru yok. Önce soru ekleyin.')
            requested = data.get('count', DEFAULT_COUNT)
            if type(requested) is not int or not 1 <= requested <= 20:
                requested = DEFAULT_COUNT
            count = min(requested, len(pool))
            picked = [shuffle_question(item) for item in random.sample(pool, count)]
            default_title = dict((cid, name) for cid, name, _ in CATEGORIES)[category]
        title = clean_text(data.get('title') or default_title, 2, 70, 'Yarışma başlığı')
        code = generate_code(c)
        c.execute(
            '''INSERT INTO quiz_rooms(code,title,category,questions,phase,q_index,started_at,created_at)
               VALUES(?,?,?,?,'lobby',0,0,?)''',
            (code, title, category, json.dumps(picked, ensure_ascii=False), now_s()),
        )
        room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone()
        return dict(ok=True, room=room_snapshot(c, room, teacher=True))

    code = normalize_code(data.get('code', ''))
    room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone() if code else None
    if not room:
        raise error(404, 'Aktif yarışma odası bulunamadı.')
    questions = json.loads(room['questions'])
    q_index = int(room['q_index'])

    if action == 'start-room':
        c.execute("UPDATE quiz_rooms SET phase='question', q_index=0, started_at=? WHERE code=?", (now_ms(), code))
    elif action == 'reveal':
        c.execute("UPDATE quiz_rooms SET phase='reveal' WHERE code=?", (code,))
    elif action == 'next':
        if q_index + 1 < len(questions):
            c.execute(
                "UPDATE quiz_rooms SET phase='question', q_index=?, started_at=? WHERE code=?",
                (q_index + 1, now_ms(), code),
            )
        else:
            c.execute("UPDATE quiz_rooms SET phase='podium' WHERE code=?", (code,))
            # Award stats, XP, and podium badge eligibility to every participant!
            players = room_players(c, code)
            total_q = max(1, len(questions))
            for rank_idx, p in enumerate(players):
                pct = int(round(100 * p['correct'] / total_q))
                record_stat(c, p['student'], score=p['score'], correct=p['correct'], pct=pct, podium=(rank_idx < 3 and p['score'] > 0))
    elif action == 'close-room':
        c.execute('DELETE FROM quiz_rooms WHERE code=?', (code,))
        return dict(ok=True, room=None)
    else:
        raise error(400, 'Bilinmeyen oda işlemi.')

    room = c.execute('SELECT * FROM quiz_rooms WHERE code=?', (code,)).fetchone()
    return dict(ok=True, room=room_snapshot(c, room, teacher=True))
