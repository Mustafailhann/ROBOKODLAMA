"""RoboLab's supervised robotics bench.

Learners inspect, diagnose, and repair 3D Arduino Uno R3 wiring directly on the
bench (matching the Atölye workflow). Once wiring is verified, the preloaded
rules execute over the mission scenarios to drive the 3D prototype and unlock
the verified Arduino Uno R3 (.ino) export.
"""
import json
import operator
from pathlib import Path

from arduino_export import generate
from robotics_curriculum import (
    BOARD_PINS,
    BY_ID,
    GUIDES,
    HARDWARE_GUIDE,
    MISSIONS,
    REFERENCES,
    STAGES,
    VERIFIED_IDLE,
    VERIFIED_RULES,
    WORKSHOP_FAULTS,
)

SCHEMA = Path(__file__).with_suffix('.sql')
MAX_RULES = 7
MAX_CONDITIONS = 3
SAMPLE_MS = 500
COMPARE = {'=': operator.eq, '<': operator.lt, '<=': operator.le, '>': operator.gt, '>=': operator.ge}
PWM_PINS = {'D3', 'D5', 'D6', 'D9', 'D10', 'D11'}
ANALOG_PINS = {'A0', 'A1', 'A2', 'A3'}
DIGITAL_PINS = {'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13'}
PWM_DEVICES = {'fan', 'motorL', 'motorR', 'lid', 'sort'}


def allowed_pins(wire):
    """Return the set of electrically valid Arduino Uno R3 pins for a signal wire."""
    if wire['pin'] in ANALOG_PINS:
        return ANALOG_PINS
    if wire['device'] in PWM_DEVICES:
        return PWM_PINS
    return DIGITAL_PINS


def pin_kind_label(wire):
    if wire['pin'] in ANALOG_PINS:
        return 'analog giriş pinine (A0–A3)'
    if wire['device'] in PWM_DEVICES:
        return 'PWM (~) pinine (D3, D5, D6, D9, D10, D11)'
    return 'dijital pine (D2–D13)'


class DraftConflict(Exception):
    def __init__(self, version):
        self.version = version


def verified_idle(mission):
    default = {out['id']: out['idle'] for out in mission['outputs']}
    override = VERIFIED_IDLE.get(mission['id'])
    if override:
        default.update(override)
    return default


def verified_rules(mission):
    return VERIFIED_RULES[mission['id']]


def starter(mission):
    fault = WORKSHOP_FAULTS[mission['id']]
    missing = set(fault['missing'])
    wrong = fault['wrong']
    pins = {}
    for wire in mission['wiring']:
        if wire['id'] in wrong:
            pins[wire['id']] = wrong[wire['id']]
        elif wire['pin'] not in missing:
            pins[wire['id']] = wire['pin']
    return dict(
        pins=pins,
        rules=verified_rules(mission),
        idle=verified_idle(mission),
        prediction=None,
        hints=0,
    )


def curriculum():
    catalog = []
    for mission in MISSIONS:
        fault = WORKSHOP_FAULTS[mission['id']]
        guide = GUIDES[mission['id']]
        entry = {key: value for key, value in mission.items() if key != 'cases'}
        components = mission['inputs'] + mission['outputs']
        entry.update(
            initial=starter(mission),
            starterRules=guide[1],
            codingBrief=mission['brief'],
            codingGuide=guide[2],
            codingHint=mission['hint'],
            verifiedRules=verified_rules(mission),
            verifiedIdle=verified_idle(mission),
            brief=fault['brief'],
            hint=fault['hint'],
            change=fault['brief'],
            hardware=[dict(part=spec['part'], note=HARDWARE_GUIDE[spec['id']]) for spec in components],
            cases=[
                dict(
                    id=index,
                    name=test['name'],
                    frames=test['frames'],
                )
                for index, test in enumerate(mission['cases'])
            ],
        )
        catalog.append(entry)
    return dict(
        stages=STAGES,
        missions=catalog,
        pins=BOARD_PINS,
        references=REFERENCES,
        sampleMs=SAMPLE_MS,
        maxRules=MAX_RULES,
        maxConditions=MAX_CONDITIONS,
    )


def allowed_after(completed):
    next_id = next((m['id'] for m in MISSIONS if m['id'] not in completed), None)
    return [m['id'] for m in MISSIONS if m['id'] in completed or m['id'] == next_id], next_id


def row_payload(row):
    draft = json.loads(row['draft'])
    completed = bool(row['completed'])
    return dict(
        draft=draft,
        completed=completed,
        stars=3 if completed else 0,
        hints=int(draft.get('hints', 0)) if isinstance(draft, dict) else 0,
        attempts=row['attempts'],
        version=row['version'],
    )


def student_progress(c, sid):
    rows = c.execute('SELECT mission,draft,completed,attempts,version FROM robotics_progress WHERE student=?', (sid,))
    return {row['mission']: row_payload(row) for row in rows if row['mission'] in BY_ID}


def read(c, sid):
    progress = student_progress(c, sid)
    completed = {key for key, row in progress.items() if row['completed']}
    available, next_id = allowed_after(completed)
    return dict(**curriculum(), progress=progress, available=available, next=next_id, xp=len(completed) * 50)


def teacher_progress(c, sid):
    rows = c.execute('SELECT mission,completed,attempts,updated FROM robotics_progress WHERE student=?', (sid,))
    by_id = {row['mission']: row for row in rows}
    return [
        dict(
            name=m['title'],
            completed=bool(row['completed']) if row else False,
            attempts=row['attempts'] if row else 0,
            updated=row['updated'] if row else None,
        )
        for m in MISSIONS
        for row in [by_id.get(m['id'])]
    ]


def valid_values(values, specs, *, complete=False):
    limits = {spec['id']: (spec['min'], spec['max']) for spec in specs}
    if not isinstance(values, dict) or not values.keys() <= limits.keys() or (complete and values.keys() != limits.keys()):
        raise ValueError('Giriş ve çıkış seçimlerini kontrol et.')
    for key, value in values.items():
        low, high = limits[key]
        if type(value) is not int or not low <= value <= high:
            raise ValueError('Bir ölçüm veya çıkış değeri aralık dışında.')
    return {key: values[key] for key in limits if key in values}


def validate_rules(mission, raw_rules):
    if not isinstance(raw_rules, list) or len(raw_rules) > MAX_RULES:
        raise ValueError(f'En fazla {MAX_RULES} kural bloğu eklenebilir.')
    input_limits = {spec['id']: (spec['min'], spec['max']) for spec in mission['inputs']}
    clean = []
    for item in raw_rules:
        if not isinstance(item, dict):
            raise ValueError('Geçersiz kural bloğu.')
        raw_conds = item.get('conditions')
        if not isinstance(raw_conds, list) or not 1 <= len(raw_conds) <= MAX_CONDITIONS:
            raise ValueError(f'Her kuralda 1 ile {MAX_CONDITIONS} arasında koşul bulunmalı.')
        conditions = []
        for cond in raw_conds:
            if not isinstance(cond, dict):
                raise ValueError('Geçersiz koşul satırı.')
            key = cond.get('input')
            op = cond.get('op')
            val = cond.get('value')
            if key not in input_limits or op not in COMPARE or type(val) is not int:
                raise ValueError('Koşuldaki sensör, işaret veya değer geçersiz.')
            low, high = input_limits[key]
            if not low <= val <= high:
                raise ValueError(f'Koşul değeri {low}–{high} aralığında olmalı.')
            conditions.append(dict(input=key, op=op, value=val))
        join = item.get('join', 'all')
        if join not in ('all', 'any'):
            raise ValueError('Koşul bağlacı VE veya VEYA olmalı.')
        ticks = item.get('ticks', 1)
        if type(ticks) is not int or not 1 <= ticks <= (5 if mission['timing'] else 1):
            raise ValueError('Ardışık ölçüm sayısı geçersiz.')
        actions = valid_values(item.get('actions', {}), mission['outputs'], complete=False)
        clean.append(dict(conditions=conditions, actions=actions, ticks=ticks, join=join))
    return clean


def validate_draft(mission, value, *, old_hints=0):
    if not isinstance(value, dict):
        raise ValueError('Bağlantı taslağı bulunamadı.')
    pins = value.get('pins')
    allowed = {wire['id'] for wire in mission['wiring']}
    if (
        not isinstance(pins, dict)
        or not pins.keys() <= allowed
        or any(not isinstance(pin, str) or pin not in BOARD_PINS for pin in pins.values())
    ):
        raise ValueError('Geçersiz bağlantı noktası.')
    rules = validate_rules(mission, value['rules']) if 'rules' in value else verified_rules(mission)
    idle = valid_values(value['idle'], mission['outputs'], complete=True) if 'idle' in value else verified_idle(mission)
    hints = old_hints
    if isinstance(value.get('hints'), int) and value['hints'] >= old_hints:
        hints = value['hints']
    return dict(
        pins={wire['id']: pins[wire['id']] for wire in mission['wiring'] if wire['id'] in pins},
        rules=rules,
        idle=idle,
        prediction=GUIDES[mission['id']][5],
        hints=hints,
    )


def simulate(draft, samples):
    counts = [0] * len(draft['rules'])
    frames = []
    for step, inputs in enumerate(samples):
        winner = None
        outputs = draft['idle'].copy()
        for index, rule in enumerate(draft['rules']):
            conditions = (COMPARE[item['op']](inputs[item['input']], item['value']) for item in rule['conditions'])
            matches = (all if rule['join'] == 'all' else any)(conditions)
            counts[index] = counts[index] + 1 if matches else 0
            if winner is None and counts[index] >= rule['ticks']:
                outputs.update(rule['actions'])
                winner = index
        frames.append(dict(time=step * SAMPLE_MS, inputs=inputs, outputs=outputs, rule=winner))
    return frames


def checked_wiring(mission, draft):
    issues = []
    seen = {}
    for wire in mission['wiring']:
        actual = draft['pins'].get(wire['id'])
        if actual:
            seen.setdefault(actual, []).append(wire)
    duplicates = {pin for pin, wires in seen.items() if len(wires) > 1}
    used = set(seen.keys())
    for wire in mission['wiring']:
        actual = draft['pins'].get(wire['id'])
        valid_set = allowed_pins(wire)
        if actual is None or actual not in valid_set or actual in duplicates:
            suggested = wire['pin'] if wire['pin'] not in used else next(
                (p for p in BOARD_PINS if p in valid_set and p not in used),
                wire['pin'],
            )
            issues.append(
                dict(
                    id=wire['id'],
                    terminal=wire['terminal'],
                    expected=suggested,
                    kindLabel=pin_kind_label(wire),
                    actual=actual,
                    missing=actual is None,
                    duplicate=actual in duplicates,
                )
            )
    return issues


def wiring_feedback(issues):
    dup = next((item for item in issues if item['duplicate']), None)
    if dup:
        return f"İki kablo aynı pine ({dup['actual']}) bağlı. Her sinyal kendi pinine gitmeli."
    wrong = [item for item in issues if not item['missing']]
    missing = [item for item in issues if item['missing']]
    if wrong and missing:
        return (
            f"Bağlantıları kontrol et: {wrong[0]['terminal']} uygun olmayan pinde ({wrong[0]['actual']}); "
            f"uygun bir {wrong[0]['kindLabel']} bağla. Ayrıca {missing[0]['terminal']} henüz bağlı değil."
        )
    if wrong:
        first = wrong[0]
        names = ', '.join(f"{item['terminal']} ({item['actual']})" for item in wrong)
        return f"Uyumsuz pin bağlantısı var: {names}. Kabloyu çıkarıp uygun bir {first['kindLabel']} bağla."
    first = missing[0]
    names = ', '.join(item['terminal'] for item in missing)
    return f"Eksik bağlantı var: {names} ucunu 3B sahnede uygun bir {first['kindLabel']} bağla."


def wiring_safety(mission, draft):
    """Return hardware/electrical pin-compatibility diagnostics for connected wires."""
    notes = []
    seen = {}
    for wire in mission['wiring']:
        actual = draft['pins'].get(wire['id'])
        if actual:
            seen.setdefault(actual, []).append(wire)
    for pin, wires in seen.items():
        if len(wires) > 1:
            names = ' ve '.join(w['terminal'] for w in wires)
            notes.append(dict(
                code='pin_conflict',
                severity='danger',
                title=f'Pin Çakışması ({pin})',
                physics=f'{names} aynı pine bağlanmış. Gerçek Arduino’da iki sinyalin aynı pine bağlanması kısa devreye veya pin hasarına yol açabilir.',
                fix=f'Kablolardan birini {pin} pininden çıkarıp boş bir pine taşı.',
            ))
    for wire in mission['wiring']:
        actual = draft['pins'].get(wire['id'])
        if not actual or actual in allowed_pins(wire):
            continue
        expected_analog = wire['pin'] in ANALOG_PINS
        actual_analog = actual in ANALOG_PINS
        if expected_analog and not actual_analog:
            notes.append(dict(
                code='analog_on_digital',
                severity='warning',
                title=f'Analog Sensör Dijital Pinde ({actual})',
                physics=f'{wire["terminal"]} analog gerilim (0–5 V / 0–1023 ADC) üretir. Dijital pinler yalnızca HIGH/LOW okur; analogRead() için A0–A3 gerekir.',
                fix=f'{wire["terminal"]} kablosunu boş bir analog giriş pinine (A0–A3, ör. {wire["pin"]}) bağla.',
            ))
        elif wire['device'] in PWM_DEVICES and actual not in PWM_PINS:
            notes.append(dict(
                code='pwm_missing',
                severity='warning',
                title=f'PWM Desteği Olmayan Pin ({actual})',
                physics=f'{wire["terminal"]} hız/açı kontrolü için PWM (~) sinyali gerektirir. {actual} pini donanımsal PWM desteklemez.',
                fix=f'Kabloyu boş bir PWM (~) pinine taşı: D3, D5, D6, D9, D10 veya D11 (ör. {wire["pin"]}).',
            ))
        elif not expected_analog and actual_analog:
            notes.append(dict(
                code='digital_on_analog',
                severity='warning',
                title=f'Dijital Sinyal Analog Pinde ({actual})',
                physics=f'{wire["terminal"]} dijital sinyal hattıdır; analog giriş yerine dijital pin grubunda (D2–D13) kullanılmalıdır.',
                fix=f'{wire["terminal"]} ucunu boş bir dijital pine (D2–D13, ör. {wire["pin"]}) taşı.',
            ))
    return notes


def perform(mission, draft, action, data):
    cases = mission['cases']
    case = data.get('case', 0)
    if action in ('example', 'run') and (type(case) is not int or not 0 <= case < len(cases)):
        raise ValueError('Deneme bulunamadı.')
    if action == 'example':
        sample = cases[case]
        frames = [
            dict(time=index * SAMPLE_MS, inputs=frame['inputs'], outputs=frame['expected'], rule=None)
            for index, frame in enumerate(sample['frames'])
        ]
        return dict(ok=True, example=True, name=sample['name'], frames=frames)
    issues = checked_wiring(mission, draft)
    if issues:
        return dict(
            ok=False,
            wiring=[dict(id=item['id'], terminal=item['terminal'], missing=item['missing']) for item in issues],
            safety=wiring_safety(mission, draft),
            message=wiring_feedback(issues),
        )
    if action == 'run':
        if 'inputs' in data:
            sample = valid_values(data['inputs'], mission['inputs'], complete=True)
            return dict(ok=True, name='Canlı test', frames=simulate(draft, [sample] * (5 if mission['timing'] else 1)))
        sample = cases[case]
        return dict(
            ok=True,
            name=sample['name'],
            frames=simulate(draft, [frame['inputs'] for frame in sample['frames']]),
        )
    # Action == 'test': verify all scenarios with the preloaded Arduino firmware and return the primary live animation.
    demo_frames = None
    results = []
    for index, sample in enumerate(cases):
        frames = simulate(draft, [frame['inputs'] for frame in sample['frames']])
        for frame, goal in zip(frames, sample['frames'], strict=True):
            frame['expected'] = goal['expected']
            frame['pass'] = frame['outputs'] == frame['expected']
        if index == 0:
            demo_frames = frames
        results.append(dict(name=sample['name'], passed=all(frame['pass'] for frame in frames), frames=frames))
    success = all(test['passed'] for test in results)
    failed_note = None
    if not success:
        in_names = {s['id']: (s['name'], s['unit']) for s in mission['inputs']}
        out_names = {s['id']: (s['name'], s['unit']) for s in mission['outputs']}
        for test in results:
            bad_frame = next((f for f in test['frames'] if not f['pass']), None)
            if bad_frame:
                in_txt = ', '.join(f"{in_names[k][0]}={v}{(' ' + in_names[k][1]) if in_names[k][1] else ''}" for k, v in bad_frame['inputs'].items())
                diff_parts = []
                for k, exp_v in bad_frame['expected'].items():
                    got_v = bad_frame['outputs'].get(k)
                    if got_v != exp_v:
                        diff_parts.append(f"{out_names[k][0]}={got_v} (beklenen: {exp_v})")
                failed_note = f"Kod testi başarısız ({test['name']}): {in_txt} durumunda {', '.join(diff_parts)}. Kod bloklarını kontrol et."
                break
    return dict(
        ok=success,
        stars=3 if success else 0,
        frames=demo_frames or [],
        caseName=cases[0]['name'],
        results=results,
        message=(
            'Bağlantılar ve kodlar doğru! Düzenek çalışıyor.'
            if success
            else (failed_note or 'Kod kurallarını kontrol edip tekrar test et.')
        ),
    )


def act(c, sid, action, data, error):
    identifier = data.get('mission')
    mission = BY_ID.get(identifier) if isinstance(identifier, str) else None
    if mission is None:
        raise error(404, 'Robotik projesi bulunamadı.')
    progress = student_progress(c, sid)
    completed = {key for key, row in progress.items() if row['completed']}
    if identifier not in allowed_after(completed)[0]:
        raise error(403, 'Önce önceki projeyi tamamla.')
    if action == 'example':
        return perform(mission, None, action, data)

    old = progress.get(identifier)
    old_hints = old['hints'] if old else 0
    if action == 'reset':
        draft = starter(mission)
        draft['hints'] = old_hints
    elif action == 'hint':
        if old:
            draft = validate_draft(mission, old['draft'], old_hints=old_hints)
        else:
            draft = starter(mission)
        draft['hints'] = old_hints + 1
    else:
        draft = validate_draft(mission, data.get('draft'), old_hints=old_hints)

    if action == 'run':
        return perform(mission, draft, action, data)
    if action == 'sketch':
        if identifier not in completed and checked_wiring(mission, draft):
            raise error(400, 'Arduino kodunu açmak için önce bağlantıları tamamlayıp devreyi test et.')
        export_pins = {wire['id']: draft['pins'].get(wire['id'], wire['pin']) for wire in mission['wiring']}
        export_draft = dict(
            pins=export_pins,
            rules=draft['rules'],
            idle=draft['idle'],
        )
        return dict(
            filename=identifier.replace('-', '_') + '.ino',
            sketch=generate(mission, export_draft, SAMPLE_MS),
        )

    version = old['version'] if old else 0
    if type(data.get('version')) is not int or data['version'] != version:
        raise DraftConflict(version)

    testing = action == 'test'
    if testing:
        result = perform(mission, draft, action, data)
    elif action == 'hint':
        issues = checked_wiring(mission, draft)
        result = dict(
            ok=True,
            hints=draft['hints'],
            hint=WORKSHOP_FAULTS[identifier]['hint'],
            targetPins=[dict(id=item['id'], pin=item['expected']) for item in issues],
        )
    else:
        result = dict(ok=True)

    attempts = (old['attempts'] if old else 0) + int(testing)
    if testing and result['ok']:
        completed.add(identifier)
    if action == 'state' and old and old['draft'] == draft:
        available, next_id = allowed_after(completed)
        return dict(ok=True, progress=old, available=available, next=next_id, xp=len(completed) * 50)

    is_done = identifier in completed
    saved = dict(
        draft=draft,
        attempts=attempts,
        completed=is_done,
        stars=3 if is_done else 0,
        hints=draft['hints'],
        version=version + 1,
    )
    c.execute(
        '''INSERT INTO robotics_progress(student,mission,draft,completed,attempts,version)
           VALUES(?,?,?,?,?,?) ON CONFLICT(student,mission) DO UPDATE SET
           draft=excluded.draft,completed=excluded.completed,attempts=excluded.attempts,
           version=excluded.version,updated=CURRENT_TIMESTAMP''',
        (
            sid,
            identifier,
            json.dumps(draft, ensure_ascii=False),
            int(saved['completed']),
            attempts,
            saved['version'],
        ),
    )
    available, next_id = allowed_after(completed)
    if testing and result['ok'] and next_id is None:
        result['message'] = 'Tüm robotik projeleri tamamladın! Harika iş çıkardın.'
    return dict(**result, progress=saved, available=available, next=next_id, xp=len(completed) * 50)
