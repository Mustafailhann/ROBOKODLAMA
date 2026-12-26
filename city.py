"""The city is a view over the existing curriculum. Never renumber a lesson."""
import json
import secrets
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from city_stories import STORIES
from city_tutor import guide
from curriculum import LESSONS

SCHEMA = Path(__file__).with_suffix('.sql')
RANKS = [(0, 'Çırak Mucit'), (3, 'Devre Kaşifi'), (9, 'Elektronik Ustası'),
         (17, 'Robot Tasarımcısı'), (26, 'Sistem Mühendisi'), (36, 'Başmucit')]
COLORS = ('#64efce', '#ffac69', '#b69cff', '#7dcfff', '#ff92b3')
PARTS = [(0, 'Klasik'), (1, 'Sinyal anteni'), (6, 'Ses kulaklığı'),
         (12, 'Uçuş kanatları'), (24, 'Yıldız rozeti'), (36, 'Mucit tacı')]


def field(data, key, minimum, maximum):
    value = data.get(key)
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
        raise ValueError(f'{minimum} ile {maximum} karakter arasında yaz.')
    return value.strip()


def progress(c, sid):
    return [dict(r) for r in c.execute('SELECT level,attempts,hints,stars FROM repair_progress WHERE student=?',
                                        (sid,)) if r['level'] in LESSONS]


def robotics_count(c, sid):
    row = c.execute('SELECT COUNT(*) FROM robotics_progress WHERE student=? AND completed=1', (sid,)).fetchone()
    return int(row[0]) if row else 0


def quiz_summary(c, sid):
    row = c.execute('SELECT games,podiums,best_pct FROM quiz_stats WHERE student=?', (sid,)).fetchone()
    if not row:
        return (0, 0, 0)
    return (int(row['games']), int(row['podiums']), int(row['best_pct']))


def awards(rows, published=0, robotics_done=0, quiz_info=(0, 0, 0)):
    solved = {r['level'] for r in rows if r['stars']}
    count = len(solved)
    q_games, q_podiums, q_best_pct = quiz_info
    q_champ = q_podiums >= 1 or q_best_pct >= 80
    quiz_xp = (50 if q_games >= 1 else 0) + (50 if q_champ else 0)
    rank = max(i for i, (threshold, _) in enumerate(RANKS) if threshold <= count)
    badges = [
        ('Hata Avcısı', 'Gizli arızayı teşhis et', 4 in solved),
        ('Yaratıcı Zihin', 'Bir tasarımını sergile', bool(published)),
        ('Azimli Mucit', 'Yeniden deneyip bir görevi çöz', any(r['stars'] and r['attempts'] > 1 for r in rows)),
        ('Enerji Dostu', 'Karanlıkta yanan yolu çalıştır', 31 in solved),
        ('Usta Tasarımcı', 'Masa lambası ve kavşak kur', {23, 28} <= solved),
        ('Arduino Çırağı', 'İlk robotik projeni çalıştır', robotics_done >= 1),
        ('Sensör Ustası', '5 robotik projeyi tamamla', robotics_done >= 5),
        ('Robot Mühendisi', 'Tüm robotik projeleri tamamla', robotics_done >= 10),
        ('Bilgi Kaşifi', 'Bir bilgi yarışmasını tamamla', q_games >= 1),
        ('Bilgi Şampiyonu', 'Yarışmada podyuma çık veya %80+ yap', q_champ),
    ]
    return dict(count=count, robotics=robotics_done, roboticsTotal=10, quizGames=q_games,
                xp=(count + robotics_done) * 50 + quiz_xp, title=RANKS[rank][1], badges=badges,
                next=RANKS[rank+1] if rank+1 < len(RANKS) else None)


def get_robot(c, sid):
    robot = c.execute('SELECT nickname,paint,part FROM city_robots WHERE student=?', (sid,)).fetchone()
    return dict(robot) if robot else dict(nickname='Piko', paint=COLORS[0], part=0)


def read(c, session):
    sid = session['student']
    if session['role'] == 'teacher':
        return teacher_view(c)
    ideas = designs(c, sid)
    return dict(robot=get_robot(c, sid), colors=COLORS, parts=PARTS,
                rewards=awards(progress(c, sid), any(x['status']=='published' for x in ideas),
                               robotics_count(c, sid), quiz_summary(c, sid)),
                assignments=tasks(c, sid), ideas=ideas, **class_view(c, sid))


def act(c, session, data, error):
    sid, action = session['student'], data.get('action')
    if session['role'] == 'teacher':
        return manage(c, data, action, error)
    if action == 'ask':
        level = accessible(c, sid, data, error)
        question = field(data,'question',2,180)
        turn = data.get('turn',0)
        if type(turn) is not int or turn<0:
            raise ValueError('Soru sayısı geçersiz.')
        return dict(reply=guide(c,sid,level,question,turn))
    if action == 'idea':
        return save_idea(c, sid, data, error)
    if action == 'robot':
        nickname = field(data, 'nickname', 1, 16)
        paint, part = data.get('paint'), data.get('part')
        if paint not in COLORS or type(part) is not int or not 0 <= part < len(PARTS):
            raise ValueError('Geçersiz robot seçimi.')
        if PARTS[part][0] > awards(progress(c, sid))['count']:
            raise error(403, 'Bu parçayı açmak için daha fazla görev tamamla.')
        c.execute('''INSERT INTO city_robots(student,nickname,paint,part) VALUES(?,?,?,?)
                     ON CONFLICT(student) DO UPDATE SET nickname=excluded.nickname,
                     paint=excluded.paint,part=excluded.part''', (sid, nickname, paint, part))
        return dict(ok=True)
    raise error(403, 'Bu işleme izin verilmiyor.')


def week_key():
    return datetime.now(timezone(timedelta(hours=3))).strftime('%G-%V')


def tasks(c, sid=None):
    query = 'SELECT * FROM city_tasks'
    return [dict(r) for r in c.execute(query + (' WHERE student=?' if sid else '') +
                                        ' ORDER BY posted DESC', (sid,) if sid else ())]


def access(c, sid, available):
    extra = {r[0] for r in c.execute('SELECT level FROM city_tasks WHERE student=? AND finished=0', (sid,))}
    return [i for i in LESSONS if i in available or i in extra]


def designs(c, sid=None):
    rows = c.execute('SELECT * FROM city_ideas WHERE student=?' if sid else
                     "SELECT * FROM city_ideas WHERE status<>'draft'", (sid,) if sid else ())
    return [dict(dict(r), tiles=json.loads(r['tiles']), featured=r['week']==week_key()) for r in rows]


def valid_level(data):
    level = data.get('level')
    if type(level) is not int or level not in LESSONS:
        raise ValueError('Görev bulunamadı.')
    return level


def accessible(c, sid, data, error):
    from missions import repair_access
    level = valid_level(data)
    saved = progress(c, sid)
    allowed, _ = repair_access([r['level'] for r in saved], [r['level'] for r in saved if r['stars']])
    if level not in access(c, sid, allowed):
        raise error(403, 'Bu görev henüz açılmadı.')
    return level


def save_idea(c, sid, data, error):
    level = accessible(c, sid, data, error)
    submit = data.get('submit') is True
    title = field(data, 'title', 1 if submit else 0, 65)
    reason = field(data, 'reason', 12 if submit else 0, 600)
    tiles = data.get('tiles')
    kind = data.get('kind')
    if (kind not in ('build','improve','invent') or not isinstance(tiles, list) or len(tiles)!=24 or
            any(type(x) is not int or not 0<=x<16 for x in tiles)):
        raise ValueError('Çizim geçersiz.')
    if submit and not any(tiles):
        raise ValueError('Çizimine en az bir parça ekle.')
    old = c.execute('SELECT revision FROM city_ideas WHERE student=? AND level=?', (sid,level)).fetchone()
    if data.get('revision','') != (old[0] if old else ''):
        raise error(409, 'Çalışma güncellendi. İcat defterini yeniden aç.')
    c.execute('''INSERT INTO city_ideas(student,level,kind,tiles,title,reason,status,revision)
                 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(student,level) DO UPDATE SET
                 kind=excluded.kind,tiles=excluded.tiles,title=excluded.title,reason=excluded.reason,
                 status=excluded.status,revision=excluded.revision,feedback='',week='' ''',
              (sid,level,kind,json.dumps(tiles),title,reason,'pending' if submit else 'draft',secrets.token_hex(12)))
    return dict(ok=True)


def teacher_view(c):
    people = {r['id']:dict(dict(r), records=[]) for r in c.execute(
        'SELECT id,name,surname,classroom FROM students WHERE approved=1 ORDER BY classroom,name,surname')}
    for row in c.execute('SELECT student,level,attempts,hints,stars FROM repair_progress'):
        if row['student'] in people and row['level'] in LESSONS:
            people[row['student']]['records'].append(dict(row))
    ideas = designs(c)
    featured = {x['student'] for x in ideas if x['status']=='published'}
    robo_counts = dict(c.execute('SELECT student, COUNT(*) FROM robotics_progress WHERE completed=1 GROUP BY student').fetchall())
    quiz_map = {r['student']: (int(r['games']), int(r['podiums']), int(r['best_pct']))
                for r in c.execute('SELECT student,games,podiums,best_pct FROM quiz_stats')}
    for student in people.values():
        student['rewards'] = awards(student['records'], student['id'] in featured,
                                    int(robo_counts.get(student['id'], 0)),
                                    quiz_map.get(student['id'], (0, 0, 0)))
    lessons = [dict(level=i,name=l['name'],description=l['desc'],topic=STORIES[i][2],challenge=STORIES[i][1]) for i,l in LESSONS.items()]
    return dict(people=list(people.values()), lessons=lessons, ideas=ideas, assignments=tasks(c),
                members=[dict(r) for r in c.execute('SELECT * FROM city_members')])


def manage(c, data, action, error):
    if action == 'assign':
        level = valid_level(data)
        prompt = field(data, 'prompt', 2, 240)
        room = field(data, 'classroom', 1, 60)
        students = [r[0] for r in c.execute('SELECT id FROM students WHERE approved=1 AND classroom=?', (room,))]
        target = data.get('student')
        if target is not None:
            students = [target] if type(target) is int and target in students else []
        if not students:
            raise ValueError('Öğrenci veya sınıf bulunamadı.')
        assign(c, students, level, prompt)
    elif action == 'archive':
        batch = field(data, 'batch', 24, 24)
        c.execute('DELETE FROM city_tasks WHERE batch=?', (batch,))
    elif action in ('revise','publish','feature'):
        revision = field(data, 'revision', 24, 24)
        row = c.execute('''SELECT i.student,i.level,i.status,s.classroom FROM city_ideas i
                           JOIN students s ON s.id=i.student WHERE revision=?''',(revision,)).fetchone()
        if not row or row['status']=='draft':
            raise error(409, 'Çalışma değişmiş. Listeyi yenile.')
        if action=='feature':
            if row['status']!='published':
                raise ValueError('Önce sergiye kabul et.')
            c.execute("""UPDATE city_ideas SET week='' WHERE student IN
                         (SELECT id FROM students WHERE classroom=?)""", (row['classroom'],))
            c.execute('UPDATE city_ideas SET week=? WHERE revision=?',(week_key(),revision))
        else:
            note = field(data,'feedback', 1 if action=='revise' else 0, 300)
            c.execute("""UPDATE city_ideas SET status=?,feedback=?,revision=?,week='' WHERE revision=?""",
                      ('published' if action=='publish' else 'revision',note,secrets.token_hex(12),revision))
    elif action in ('team','disband'):
        manage_team(c, data, action)
    else:
        raise error(403, 'Bu işlem öğretmen panelinde kullanılamıyor.')
    return dict(ok=True)


def assign(c, students, level, prompt, team=''):
    batch = secrets.token_hex(12)
    for sid in students:
        c.execute('INSERT INTO city_tasks(student,batch,level,prompt,posted,team) VALUES(?,?,?,?,?,?)',
                  (sid,batch,level,prompt,int(time.time()),team))


def manage_team(c, data, action):
    if action == 'disband':
        team = field(data, 'team', 24, 24)
        c.execute('DELETE FROM city_tasks WHERE team=?', (team,))
        c.execute('DELETE FROM city_members WHERE team=?', (team,))
        return
    label = field(data,'label',2,40)
    members = data.get('members')
    if not isinstance(members,list) or not 2<=len(members)<=3:
        raise ValueError('İki veya üç öğrenci seç.')
    seen, levels, rooms = set(), set(), set()
    team = secrets.token_hex(12)
    for m in members:
        sid = m.get('student') if isinstance(m,dict) else None
        if type(sid) is not int or not 0<sid<2**63 or sid in seen:
            raise ValueError('Farklı öğrenciler seç.')
        student = c.execute('''SELECT classroom FROM students WHERE approved=1 AND id=?
                               AND NOT EXISTS (SELECT 1 FROM city_members WHERE student=?)''',(sid,sid)).fetchone()
        if not student:
            raise ValueError('Öğrenci uygun değil. Listeyi yenile.')
        rooms.add(student[0])
        level = valid_level(m)
        seen.add(sid)
        levels.add(level)
        if len(rooms)>1 or len(levels)!=len(seen):
            raise ValueError('Aynı sınıftan öğrenciler ve her öğrenci için ayrı görevler seç.')
        c.execute('INSERT INTO city_members(student,team,label) VALUES(?,?,?)',(sid,team,label))
        assign(c,[sid],level,f'{label} takımının ortak hedefi için {LESSONS[level]["name"]} görevini test et.',team)


def class_view(c, sid):
    room = c.execute('SELECT classroom FROM students WHERE id=?',(sid,)).fetchone()[0]
    completed = [r[0] for r in c.execute('''SELECT DISTINCT p.level FROM repair_progress p
        JOIN students s ON p.student=s.id WHERE s.classroom=? AND s.approved=1 AND p.stars>0''',(room,))]
    # Classmates receive only first names and teacher-approved work.
    gallery = [dict(title=r['title'],reason=r['reason'],tiles=json.loads(r['tiles']),level=r['level'],
                    author=r['name'],featured=r['week']==week_key()) for r in c.execute('''
        SELECT i.title,i.reason,i.tiles,i.level,i.week,s.name FROM city_ideas i JOIN students s ON s.id=i.student
        WHERE s.classroom=? AND s.approved=1 AND i.status='published' ''',(room,))]
    team = [dict(name=r['name'],label=r['label'],mine=r['student']==sid,level=r['level'],finished=r['finished'])
            for r in c.execute('''SELECT s.name,m.label,m.student,t.level,t.finished FROM city_members m
        JOIN students s ON s.id=m.student JOIN city_tasks t ON t.student=m.student AND t.team=m.team
        WHERE m.team=(SELECT team FROM city_members WHERE student=?) AND s.approved=1 AND s.classroom=?''',(sid,room))]
    return dict(shared=completed, gallery=gallery, team=team)

