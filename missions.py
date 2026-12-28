"""Deterministic, server-authoritative educational connection and robot models.

This is topology validation, not an electrical voltage/current simulator.
"""

from curriculum import LESSONS, LESSON_ORDER, UNITS
from city_stories import STORIES
from automation import PORTS as AUTOMATION_PORTS, WIRES as AUTOMATION_WIRES, check_automation

REPAIR_COUNT = len(LESSONS)

FAULT_GUIDES = {
    'short_circuit': dict(
        code='short_circuit',
        severity='danger',
        title='Kısa Devre Tehlikesi',
        physics='Pilin + ve − uçları arasında dirençsiz doğrudan bir yol oluştu. Gerçek devrede çok yüksek akım geçer, pil hızla ısınır ve devreyi besleyemez.',
        fix='Pilin + ile − uçlarını bileşensiz bağlayan kabloyu çıkar.',
    ),
    'no_resistor': dict(
        code='no_resistor',
        severity='danger',
        title='Dirençsiz LED Uyarısı',
        physics='LED üzerinden geçen akımı sınırlayan 220 Ω seri direnç yok. Gerçek devrede aşırı akım LED’i saniyeler içinde yakar.',
        fix='Her LED ile aynı kola seri bir direnç bağla (Pil + → Direnç → LED → Pil −).',
    ),
    'bypassed_resistor': dict(
        code='bypassed_resistor',
        severity='warning',
        title='Direnç Köprülenmiş',
        physics='Elektrik akımı en düşük dirençli yolu seçer. Direncin iki ucu kısa devre edildiğinde akım direnci atlayarak doğrudan LED’e gider.',
        fix='Direncin A ve B uçlarını birbirine bağlayan kabloyu çıkar.',
    ),
    'bypassed_led': dict(
        code='bypassed_led',
        severity='warning',
        title='LED Köprülenmiş',
        physics='LED’in + ve − uçları doğrudan birleştirildiği için akım LED’in içinden geçmiyor ve ışık oluşmuyor.',
        fix='LED’in + ile − uçları arasındaki kısa devre kablosunu kaldır.',
    ),
    'reverse_led': dict(
        code='reverse_led',
        severity='warning',
        title='LED Ters Bağlı (Kutup Hatası)',
        physics='LED tek yönlü bir yarı iletken diyottur. Akım yalnızca + (anot) ucundan − (katot) ucuna doğru geçer; ters bağlandığında yanmaz.',
        fix='LED’in + ucunu Pil + tarafına, − ucunu Pil − tarafına gelecek şekilde kabloları değiştir.',
    ),
    'mixed_branches': dict(
        code='mixed_branches',
        severity='warning',
        title='Devre Kolları Karışmış',
        physics='Paralel kollardaki LED’ler ortak bir direnç düğümünde birleşirse akım dengesiz paylaşılır ve kollar birbirini etkiler.',
        fix='Her LED için kendi direncinden geçen bağımsız bir bağlantı kolu kur.',
    ),
    'crossed_power': dict(
        code='crossed_power',
        severity='danger',
        title='Güç / Sinyal Hatları Ters veya Çakışmış',
        physics='Bir modülün + ve − güç uçları ters bağlandığında ya da sinyal hattı güç hattıyla birleştiğinde modül aşırı akımdan zarar görebilir.',
        fix='Pil + yalnız modüllerin + uçlarına, Pil − yalnız modüllerin − uçlarına, sinyal hatları yalnız ilgili giriş/çıkış uçlarına bağlanmalı.',
    ),
}
ALGORITHMS = [
    dict(name='Ay üssüne ulaş', start=[0, 4, 0], goal=[2, 1], walls=[[1, 3], [3, 2]]),
    dict(name='Enerji kristalini bul', start=[0, 2, 1], goal=[4, 2], walls=[[2, 2], [2, 3]]),
    dict(name='Kurtarma görevi', start=[1, 4, 0], goal=[4, 0], walls=[[1, 2], [2, 2], [3, 2], [3, 3]]),
]


def repair_config(level):
    lesson = LESSONS[level]
    if 'automation' in lesson:
        return dict(branches=[], ports=AUTOMATION_PORTS, wires=[list(wire) for wire in lesson['initial']],
                    correct=[wire.copy() for wire in AUTOMATION_WIRES], has_switch=False, series=False)
    led_count = {'traffic': 3, 'pair': 2}.get(lesson['kind'], 1)
    branches = [(f'r{i}', f'l{i}') for i in range(1, led_count + 1)]
    if lesson['series']:
        branches = [('r1', 'l1'), ('r1', 'l2')]
    ports = {'p+', 'p-'}
    for r, led in branches:
        ports.update([r+'a', r+'b', led+'+', led+'-'])
    correct = []
    if lesson['hasSwitch']:
        ports.update(['sa', 'sb'])
        correct.append(['p-' if lesson['switch_return'] else 'p+', 'sa'])
    if lesson['series']:
        feed = 'sb' if lesson['hasSwitch'] else 'p+'
        correct.extend([[feed, 'r1a'], ['r1b', 'l1+'], ['l1-', 'l2+'], ['l2-', 'p-']])
    else:
        for r, led in branches:
            if lesson['target_leds'] is not None and led not in lesson['target_leds']:
                continue
            feed = 'p+'
            if lesson['hasSwitch'] and not lesson['switch_return'] and led not in lesson['switch_off_leds']:
                feed = 'sb'
            returned = 'sb' if lesson['switch_return'] else 'p-'
            if lesson['resistor_return']:
                correct.extend([[feed, led+'+'], [led+'-', r+'a'], [r+'b', returned]])
            else:
                correct.extend([[feed, r+'a'], [r+'b', led+'+'], [led+'-', returned]])
    if (lesson['activity'] or {}).get('kind') == 'budget':
        feeds = {('p+', r+'a') for r, led in branches if led not in lesson['target_leds']}
        correct = [list(wire) for wire in lesson['initial'] if wire not in feeds]
    return dict(branches=branches, ports=ports, wires=[list(wire) for wire in lesson['initial']],
                correct=correct, has_switch=lesson['hasSwitch'], series=lesson['series'])


def repair_curriculum():
    def enrich(item):
        story, challenge, topic = STORIES[item['id']]
        activity = item['activity']
        if activity:
            activity = {key: value for key, value in activity.items() if key != 'answer'}
        return dict(item, activity=activity, story=story, challenge=challenge, topic=topic)
    return [dict(name=name, lessons=[enrich(item) for item in items]) for name, items in UNITS]


def repair_access(visited, completed):
    """Existing drafts remain accessible when new lessons enter an earlier unit."""
    next_lesson = next((identifier for identifier in LESSON_ORDER if identifier not in completed), None)
    allowed = set(visited) | set(completed)
    if next_lesson is not None:
        allowed.add(next_lesson)
    return [identifier for identifier in LESSON_ORDER if identifier in allowed], next_lesson


def wire_nodes(wires, closed=False):
    parent = {}

    def root(node):
        parent.setdefault(node, node)
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    for a, b in wires:
        parent[root(a)] = root(b)
    if closed:
        parent[root('sa')] = root('sb')
    return root


def validate_wires(wires, ports):
    if not isinstance(wires, list) or len(wires) > 200:
        raise ValueError('En fazla 200 kablo kullanılabilir.')
    seen = set()
    for wire in wires:
        if not isinstance(wire, list) or len(wire) != 2 or any(not isinstance(p, str) or p not in ports for p in wire):
            raise ValueError('Geçersiz bağlantı ucu.')
        pair = tuple(sorted(wire))
        if wire[0] == wire[1] or pair in seen:
            raise ValueError('Aynı uç veya tekrarlanan kablo kullanılamaz.')
        seen.add(pair)
    return wires


def wire_keys(wires):
    return {tuple(sorted(wire)) for wire in wires}


def evaluate_circuit(wires, branches, switch=False, has_switch=False, positive='p+', negative='p-',
                     *, target_leds=None, switch_off_leds=(), switch_return=False, resistor_return=False):
    """Accept series resistor on either side, either resistor orientation.

    Each branch must have its own resistor. Cross-branch resistor/LED networks,
    bypassed parts and reverse-connected LEDs are deliberately rejected.
    """
    def inspect(closed):
        root = wire_nodes(wires, closed and has_switch)
        if root(positive) == root(negative):
            return [], 'Kısa devre! Pilin + ve − uçları arasında bileşensiz bir bağlantı var.', False, dict(FAULT_GUIDES['short_circuit'], target='battery')
        lit = []
        reversed_leds = []
        signatures = []
        for r, led in branches:
            ra, rb, anode, cathode = map(root, [r+'a', r+'b', led+'+', led+'-'])
            pp, pn = root(positive), root(negative)
            if ra == rb:
                return [], 'Direnç köprülenmiş. Direncin iki ucunu birleştiren kabloyu çıkar.', False, dict(FAULT_GUIDES['bypassed_resistor'], target=r)
            if anode == cathode:
                return [], 'LED uçları köprülenmiş. LED üzerindeki kısa devreyi kaldır.', False, dict(FAULT_GUIDES['bypassed_led'], target=led)
            if {anode, cathode} == {pp, pn}:
                return [], 'LED dirençsiz bağlı. Her LED kendi direnciyle korunmalı.', False, dict(FAULT_GUIDES['no_resistor'], target=led)
            forward = any(pp == a and b == anode and cathode == pn for a, b in [(ra, rb), (rb, ra)])
            backward = any(pp == anode and cathode == a and b == pn for a, b in [(ra, rb), (rb, ra)])
            if forward or backward:
                lit.append(led)
                signatures.append((anode if forward else cathode, backward))
            else:
                rev_fwd = any(pp == a and b == cathode and anode == pn for a, b in [(ra, rb), (rb, ra)])
                rev_bwd = any(pp == cathode and anode == a and b == pn for a, b in [(ra, rb), (rb, ra)])
                if rev_fwd or rev_bwd:
                    reversed_leds.append(led)
        # Separate private resistor/LED junction per traffic-light branch.
        if len({junction for junction, _ in signatures}) != len(signatures):
            return [], 'Devre kolları karışmış. Her LED için bağımsız direnç bağlantısı kur.', False, dict(FAULT_GUIDES['mixed_branches'], target='l1')
        fault = dict(FAULT_GUIDES['reverse_led'], target=reversed_leds[0]) if reversed_leds else None
        return lit, '', all(backward for _, backward in signatures), fault

    lit, error, return_side, fault = inspect(switch)
    if error:
        return dict(ok=False, lit=[], msg=error, fault=fault)
    expected = set(target_leds) if target_leds is not None else {led for _, led in branches}
    if has_switch:
        off = set(inspect(False)[0]) if switch else set(lit)
        expected_off = set(switch_off_leds)
        if off - expected_off:
            return dict(ok=False, lit=lit, msg='Bir kol anahtarı atlıyor. Anahtar kapalıyken yalnızca görevin istediği ışıklar yanmalı.')
        if expected_off - off:
            return dict(ok=False, lit=lit, msg='Anahtar kapalıyken kırmızı ışık yanmaya devam etmeli.')
        if not switch:
            lights = 'yalnızca kırmızı ışık yanıyor' if expected_off else 'ışıklar sönük'
            return dict(ok=False, lit=lit, needsOpen=True,
                        msg=f'Anahtar kapalıyken {lights}. Anahtarı açıp devreyi tekrar test et.')
    if set(lit) - expected:
        return dict(ok=False, lit=lit, msg='Fazladan ışık yanıyor. Yalnızca görevde belirtilen LED’i açık bırak.')
    if set(lit) == expected:
        if switch_return:
            root = wire_nodes(wires, closed=True)
            led = branches[0][1]
            if root('sa') not in {root(led+'-'), root(negative)}:
                return dict(ok=False, lit=lit, msg='LED yanıyor. Bu görevde anahtarı LED − ile pil − arasındaki dönüş hattına taşı.')
        if resistor_return and not return_side:
            return dict(ok=False, lit=lit, msg='LED yanıyor. Bu görevde direnç LED − ile pil − arasında olmalı.')
        return dict(ok=True, lit=lit, msg='Tüm bağlantılar çalışıyor!')
    if fault and fault['code'] == 'reverse_led':
        return dict(ok=False, lit=lit, msg='LED ters bağlı! Uzun bacak (+ uç) Pil + yönüne, kısa bacak (− uç) Pil − yönüne bakmalı.', fault=fault)
    return dict(ok=False, lit=lit, msg=f'{len(lit)}/{len(expected)} istenen ışık yanıyor. Eksik kabloyu ve LED kutuplarını incele.')


def evaluate_repair(level, state):
    lesson = LESSONS[level]
    config = repair_config(level)
    validate_wires(state.get('w'), config['ports'])
    if type(state.get('sw', False)) is not bool or type(state.get('visited', False)) is not bool:
        raise ValueError('Geçersiz anahtar veya kamera bilgisi.')
    if 'automation' in lesson:
        root = wire_nodes(state['w'])
        error = check_automation(root)
        res = dict(ok=error is None, lit=[], msg=error or 'Güç ve sinyal bağlantıları doğru.')
        if error:
            if root('p+') == root('p-'):
                res['fault'] = dict(FAULT_GUIDES['short_circuit'], target='battery')
            elif 'yanlış birleşmiş' in error:
                res['fault'] = dict(FAULT_GUIDES['crossed_power'], target='sensor')
        return res
    if config['series']:
        return evaluate_series(state['w'], config['branches'], state.get('sw', False), config['has_switch'])
    result = evaluate_circuit(state['w'], config['branches'], state.get('sw', False), config['has_switch'],
                            target_leds=lesson['target_leds'], switch_off_leds=lesson['switch_off_leds'],
                            switch_return=lesson['switch_return'], resistor_return=lesson['resistor_return'])
    activity = lesson['activity'] or {}
    if result['ok'] and activity.get('kind') == 'preserve':
        if not wire_keys(activity['wires']) <= wire_keys(state['w']):
            return dict(result, ok=False, msg='Üç ışık yanıyor. Kırmızı kolun başlangıçtaki kablolarını geri getir.')
    if result['ok'] and activity.get('kind') == 'budget':
        initial, current = wire_keys(lesson['initial']), wire_keys(state['w'])
        if not current <= initial or len(initial - current) != activity['removed']:
            return dict(result, ok=False, msg='Yalnızca kırmızı yanıyor. Başlangıçtaki kablolardan tam iki tanesi eksik olmalı.')
    return result


def trace_order(wires):
    root = wire_nodes(wires)
    parts = [('resistor', ('r1a', 'r1b')), ('led', ('l1+', 'l1-')), ('switch', ('sa', 'sb'))]
    node, order = root('p+'), ['p+']
    while parts:
        steps = []
        for name, (a, b) in parts:
            if root(a) == node:
                steps.append((name, root(b)))
            elif name != 'led' and root(b) == node:
                steps.append((name, root(a)))
        if len(steps) != 1:
            return None
        name, node = steps[0]
        order.append(name)
        parts = [part for part in parts if part[0] != name]
    return order + ['p-'] if node == root('p-') else None


def trace_feedback(level, state, result, *, tested):
    selected = len(state['activity']['answer'])
    steps = len(LESSONS[level]['activity']['options'])
    if selected < steps:
        status = 'incomplete'
        message = f'LED yanıyor. {selected}/{steps} adımı seçtin. Üstteki akım yolunu tamamlayıp “Sırayı doğrula” düğmesine bas.'
    elif tested:
        status = 'incorrect'
        message = 'LED yanıyor. Seçtiğin sıra kablolarla eşleşmedi. Pil + ucundan başlayıp geçtiğin parçaları yeniden sırala.'
    else:
        status = 'unverified'
        message = 'LED yanıyor. Yeni sıranı kontrol etmek için “Sırayı doğrula” düğmesine bas.'
    return dict(result, ok=False, pendingActivity=status != 'incorrect', traceStatus=status, msg=message)


def assess_activity(level, state, previous, answer, result, testing):
    """Keep observed outcomes server-owned. Choices can be saved in an unfinished draft."""
    activity = LESSONS[level]['activity']
    if not activity or activity['kind'] in ('preserve', 'budget'):
        return result
    kind = activity['kind']
    checked = list(previous.get('activity', {}).get('checked', []))
    if kind == 'switch' and wire_keys(state['w']) != wire_keys(previous.get('w', [])):
        checked.clear()
    if kind in ('diagnosis', 'trace'):
        options = [key for key, _ in activity['options']]
        if kind == 'diagnosis' and answer not in options:
            answer = None
        if kind == 'trace' and (not isinstance(answer, list) or len(answer) > len(options)
                                or any(step not in options for step in answer) or len(set(answer)) != len(answer)):
            answer = []
    else:
        answer = None
    state['activity'] = dict(answer=answer, checked=checked)
    if not testing:
        return result
    if kind == 'switch':
        if result.get('needsOpen') and not state['sw']:
            if 'off' not in checked:
                checked.append('off')
            return dict(result, msg='Kapalı konumu gözlemledin. Anahtarı açıp ışığı tekrar test et.')
        if result['ok'] and 'off' not in checked:
            return dict(result, ok=False, pendingActivity=True, msg='Işık yanıyor. Deneyi tamamlamak için önce kapalı, sonra açık konumda test et.')
    elif kind == 'diagnosis' and result['ok'] and answer != activity['answer']:
        return dict(result, ok=False, pendingActivity=answer is None, msg='Ev ışığı yanıyor. İlk arızanın nedenini seçip yeniden test et.')
    elif kind == 'trace' and result['ok']:
        expected = trace_order(state['w'])
        if not expected or answer != expected:
            return trace_feedback(level, state, result, tested=True)
    elif kind == 'plans':
        board = wire_keys(state['w'])
        plan = next((option['id'] for option in activity['options'] if wire_keys(option['wires']) == board), None)
        if plan is None:
            return dict(result, ok=False, pendingActivity=True, msg='Karşılaştırmak için hazır planlardan birini seç.')
        if plan not in checked:
            checked.append(plan)
        if len(checked) < len(activity['options']):
            return dict(result, ok=False, pendingActivity=True, msg=f"{result['msg']} Şimdi diğer planı da test et.")
        if not result['ok']:
            return dict(result, pendingActivity=True, msg=f"{result['msg']} Güvenli planı seçip tekrar test et.")
    return result


def evaluate_series(wires, branches, switch=False, has_switch=False):
    """Accept one directed loop that contains the resistor and every LED."""
    root = wire_nodes(wires, switch and has_switch)
    positive, negative = root('p+'), root('p-')
    if positive == negative:
        return dict(ok=False, lit=[], msg='Kısa devre! Pilin + ve − uçları arasında bileşensiz bir bağlantı var.',
                    fault=dict(FAULT_GUIDES['short_circuit'], target='battery'))
    resistors = sorted({r for r, _ in branches})
    leds = [led for _, led in branches]
    def components(net, ignore_polarity=False):
        return ([(net(r+'a'), net(r+'b'), True) for r in resistors]
                + [(net(led+'+'), net(led+'-'), ignore_polarity) for led in leds])

    parts = components(root)
    for r in resistors:
        if root(r+'a') == root(r+'b'):
            return dict(ok=False, lit=[], msg='Direnç köprülenmiş. Direncin iki ucunu birleştiren kabloyu çıkar.',
                        fault=dict(FAULT_GUIDES['bypassed_resistor'], target=r))
    for led in leds:
        if root(led+'+') == root(led+'-'):
            return dict(ok=False, lit=[], msg='LED uçları köprülenmiş. LED üzerindeki kısa devreyi kaldır.',
                        fault=dict(FAULT_GUIDES['bypassed_led'], target=led))
    if any(a == b for a, b, _ in parts):
        return dict(ok=False, lit=[], msg='Bir bileşenin iki ucu köprülenmiş. Her bileşenden akım geçmeli.')

    def walk(node, end, parts, used, visited):
        if node == end:
            return len(used) == len(parts)
        for i, (a, b, reversible) in enumerate(parts):
            if i in used:
                continue
            target = b if node == a else a if reversible and node == b else None
            if target is not None and target not in visited:
                if walk(target, end, parts, used | {i}, visited | {target}):
                    return True
        return False

    def path_exists(root, parts):
        start = root('p+')
        return walk(start, root('p-'), parts, set(), {start})

    if has_switch:
        off = wire_nodes(wires)
        if path_exists(off, components(off)):
            return dict(ok=False, lit=leds, msg='İki LED de anahtar kapalıyken yanıyor. Bir bağlantıyı anahtardan geçir.')
        if not switch:
            return dict(ok=False, lit=[], needsOpen=True,
                        msg='Anahtar kapalıyken iki LED de sönük. Anahtarı açıp devreyi tekrar test et.')
    if path_exists(root, parts):
        return dict(ok=True, lit=leds, msg='İki LED aynı seri yolda çalışıyor!')
    if path_exists(root, components(root, ignore_polarity=True)):
        return dict(ok=False, lit=[], msg='Seri yoldaki LED’lerden en az biri ters bağlı! Her LED’in + ucunu Pil + tarafına bağla.',
                    fault=dict(FAULT_GUIDES['reverse_led'], target=leds[0]))
    return dict(ok=False, lit=[], msg='Pil + ucundan başlayıp dirençten ve iki LED’den geçen tek bir yol kur. LED kutuplarını kontrol et.')


def evaluate_algorithm(mission, commands):
    if type(mission) is not int or not 0 <= mission < len(ALGORITHMS):
        raise ValueError('Görev bulunamadı.')
    if not isinstance(commands, list) or not 1 <= len(commands) <= 40 or any(c not in ('F', 'L', 'R', 'F2', 'F3') for c in commands):
        raise ValueError('1–40 geçerli komut kullan.')
    model = ALGORITHMS[mission]
    robot = model['start'][:]
    steps = []
    for index, command in enumerate(commands):
        expanded = ['F'] * int(command[1]) if command in ('F2', 'F3') else [command]
        for action in expanded:
            if action == 'L':
                robot[2] = (robot[2] + 3) % 4
            elif action == 'R':
                robot[2] = (robot[2] + 1) % 4
            else:
                dx, dy = [(0, -1), (1, 0), (0, 1), (-1, 0)][robot[2]]
                x, y = robot[0] + dx, robot[1] + dy
                if not (0 <= x < 5 and 0 <= y < 5) or [x, y] in model['walls']:
                    return dict(ok=False, steps=steps, robot=robot, failed=index, msg=f'{index+1}. blokta engel veya sınır var. Kodunu düzelt.')
                robot[:2] = [x, y]
            steps.append(dict(robot=robot[:], block=index))
    ok = robot[:2] == model['goal']
    return dict(ok=ok, steps=steps, robot=robot, msg='Görev tamamlandı!' if ok else 'Henüz hedefte değilsin. Komutlarını düzenle.')
