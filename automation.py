"""Wiring and ordered observations for the robotics workshops."""

PORTS = {
    'p+': 'Pil +', 'p-': 'Pil −',
    'sv': 'Sensör +', 'sg': 'Sensör −', 'sd': 'Sensör Sinyal',
    'cv': 'Kontrol +', 'cg': 'Kontrol −', 'ci': 'Kontrol Giriş', 'co': 'Kontrol Çıkış',
    'av': 'Çıkış Modülü +', 'ag': 'Çıkış Modülü −', 'ad': 'Çıkış Modülü Sinyal',
}
NETS = [('p+', 'sv', 'cv', 'av'), ('p-', 'sg', 'cg', 'ag'), ('sd', 'ci'), ('co', 'ad')]
WIRES = [[network[0], pin] for network in NETS for pin in network[1:]]


def step(event, button, status, **scene):
    return dict(id=event, button=button, status=status, scene=scene)


def machine(kind, sensor, output, status, scene, *steps):
    return dict(kind=kind, sensor=sensor, output=output, ports=PORTS,
                start=dict(status=status, scene=scene), steps=steps)


MACHINES = {
    'gate': machine('gate', 'Yakınlık sensörü', 'Kepenk motoru', 'Geçiş alanı boş. Kepenk kapalı.',
                    dict(car=-4.2, gate=0, signal=0),
                    step('approach', 'Arabayı sensöre yaklaştır', 'Sensör arabayı algıladı. Kepenk açıldı.', car=-1.5, gate=1, signal=1),
                    step('pass', 'Arabayı kepenkten geçir', 'Araba geçiş alanında. Kepenk açık kalıyor.', car=.7, gate=1, signal=1),
                    step('leave', 'Arabayı çıkışa sür', 'Araba alanı terk etti. Kepenk kapandı.', car=4.25, gate=0, signal=0)),
    'light': machine('light', 'Işık sensörü', 'Sokak lambası', 'Ortam aydınlık. Lamba sönük.',
                     dict(dark=0, lamp=0),
                     step('shade', 'Ortamı karart', 'Sensör karanlığı algıladı. Sokak lambası yandı.', dark=1, lamp=1),
                     step('bright', 'Ortamı aydınlat', 'Ortam aydınlandı. Sokak lambası söndü.', dark=0, lamp=0)),
    'sort': machine('sort', 'Renk sensörü', 'Ayırıcı motor', 'Konveyör boş. Ayırıcı ortada.',
                    dict(red=-4.5, redLane=0, blue=-4.5, blueLane=0, arm=0),
                    step('red', 'Kırmızı paketi gönder', 'Renk sensörü kırmızıyı algıladı. Paket kırmızı bölmeye gitti.',
                         red=3.7, redLane=1, blue=-4.5, blueLane=0, arm=1),
                    step('blue', 'Mavi paketi gönder', 'Renk sensörü maviyi algıladı. Paket mavi bölmeye gitti.',
                         red=3.7, redLane=1, blue=3.7, blueLane=-1, arm=-1)),
    'park': machine('park', 'Mesafe sensörü', 'Park uyarı lambası', 'Araç uzakta. Uyarı yeşil.',
                    dict(car=-4.2, signal=0),
                    step('near', 'Aracı yaklaştır', 'Sensör orta mesafeyi ölçtü. Sarı uyarı yandı.', car=-2.6, signal=1),
                    step('close', 'Aracı çizgiye kadar sür', 'Araç durma çizgisinde. Kırmızı uyarı yandı.', car=-1.25, signal=2),
                    step('back', 'Aracı duvardan uzaklaştır', 'Güvenli mesafe sağlandı. Yeşil ışık yandı.', car=-4.2, signal=0)),
    'fan': machine('fan', 'Sıcaklık sensörü', 'Vantilatör', 'Sera 22 °C. Vantilatör duruyor.',
                   dict(heat=0, spin=0),
                   step('warm', 'Serayı 32 °C’ye ısıt', 'Sensör 32 °C ölçtü. Vantilatör çalışıyor.', heat=1, spin=1),
                   step('cool', 'Serayı 22 °C’ye soğut', 'Sıcaklık 22 °C’ye düştü. Vantilatör durdu.', heat=0, spin=0)),
    'water': machine('water', 'Su seviyesi sensörü', 'Taşma uyarı lambası', 'Depoda su düşük. Uyarı sönük.',
                     dict(water=.24, lamp=0),
                     step('mid', 'Depoyu yarıya kadar doldur', 'Su sensörün altında. Uyarı sönük kaldı.', water=.48, lamp=0),
                     step('high', 'Suyu sensör çizgisine yükselt', 'Su sensöre ulaştı. Taşma uyarısı yandı.', water=.88, lamp=1),
                     step('drain', 'Depodan su boşalt', 'Seviye güvenli sınıra indi. Uyarı söndü.', water=.24, lamp=0)),
}


def check_automation(root):
    if root('p+') == root('p-'):
        return 'Kısa devre. Pil + ve Pil − birbirine bağlı. Bu iki hattı ayır.'
    networks = [set(map(root, network)) for network in NETS]
    if any(a & b for i, a in enumerate(networks) for b in networks[i+1:]):
        return 'Güç veya sinyal hatları yanlış birleşmiş. Uçları bağlantı kılavuzuyla karşılaştır.'
    for network, message in zip(networks, (
        'Pozitif güç hattı eksik. Pil + ucunu sensörün, kontrolün ve çıkış modülünün + uçlarına ulaştır.',
        'Eksi güç hattı eksik. Pil − ucunu sensörün, kontrolün ve çıkış modülünün − uçlarına ulaştır.',
        'Kontrol kartı sensörün sinyalini alamıyor. Sensör Sinyal ile Kontrol Giriş uçlarını bağla.',
        'Kontrol kartı çıkış modülüne komut gönderemiyor. Kontrol Çıkış ile Çıkış Modülü Sinyal uçlarını bağla.',
    )):
        if len(network) != 1:
            return message
    return None


def observe(machine, state, previous, result, event, testing):
    same_wires = {frozenset(wire) for wire in state['w']} == {frozenset(wire) for wire in previous.get('w', [])}
    index = previous.get('experiment') if same_wires and result['ok'] else None
    if not testing or not result['ok']:
        state['experiment'] = index
        return result
    steps = machine['steps']
    if event is None or (event == 'restart' and index is not None):
        index = 0 if index is None or event == 'restart' else index
        message = 'Bağlantılar doğru. Çalışma denemesinde ilk adımı uygula.' if index == 0 else 'Bağlantılar doğru. Çalışma denemesine devam et.'
    elif index is None or index >= len(steps) or event != steps[index]['id']:
        state['experiment'] = index
        message = 'Önce bağlantıları denetle.' if index is None else 'Çalışma denemesindeki sıradaki düğmeyi kullan.'
        return dict(ok=False, lit=[], pendingActivity=True, msg=message)
    else:
        message = steps[index]['status']
        index += 1
    state['experiment'] = index
    if index == len(steps):
        return dict(ok=True, lit=[], msg='Sistem beklenen sırayla çalıştı.')
    return dict(ok=False, lit=[], pendingActivity=True, msg=message)
