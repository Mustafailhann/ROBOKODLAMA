"""Original RoboLab projects and repeatable bench tests.

Signals and outputs use integer units. A row in a scenario is a sample taken
500 ms after the previous row. The assembly includes guided low-voltage power.
"""

STAGES = (
    ('Temel Arduino', 'Dijital giriş, analog okuma ve PWM'),
    ('Sensörlü düzenekler', 'Mesafe, birden fazla giriş ve servo hareketi'),
    ('Otomasyon', 'Zamanlama, kural sırası ve güvenli duruş'),
    ('Mobil robotlar', 'İki tekerle yön ve engel önceliği'),
)

BOARD_PINS = ('D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13',
              'A0', 'A1', 'A2', 'A3')
COLORS = ('#85ead1', '#66cfff', '#fdbe79', '#c7a4ff', '#f585a5', '#bedb74')


def input_signal(name, part, kind, low, high, unit, initial, read):
    return dict(name=name, part=part, kind=kind, min=low, max=high, unit=unit, initial=initial, read=read)


def output_signal(name, part, kind, high, unit, idle, write):
    return dict(name=name, part=part, kind=kind, min=0, max=high, unit=unit, idle=idle, write=write)


INPUTS = {
    'button': input_signal('Buton basılı', 'Basmalı buton', 'button', 0, 1, '', 0,
                           'digitalRead · INPUT_PULLUP ile fiziksel LOW, ekranda 1 demektir.'),
    'light': input_signal('Ortam ışığı', 'LDR ve 10 kΩ direnç', 'ldr', 0, 1023, 'ADC', 650,
                          'analogRead · LDR 5 V tarafında, 10 kΩ GND tarafında olan gerilim bölücü.'),
    'knob': input_signal('Hız düğmesi', '10 kΩ potansiyometre', 'knob', 0, 1023, 'ADC', 400,
                         'analogRead · Orta uç ölçülür. Dış uçlar 5 V ve GND’ye gider.'),
    'distance': input_signal('Mesafe', 'HC-SR04 ultrasonik sensör', 'sonar', 0, 250, 'cm', 55,
                             'Trig tetikler. Echo darbesinin süresi mesafeye çevrilir. 0, ölçüm alınamadı demektir.'),
    'motion': input_signal('Hareket algılandı', 'PIR hareket sensörü', 'pir', 0, 1, '', 0,
                           'digitalRead · Sensörün OUT hattı hareket algısını bildirir.'),
    'temperature': input_signal('Sıcaklık', 'TMP36 sıcaklık sensörü', 'tmp', 10, 50, '°C', 23,
                                'analogRead · TMP36, 0 °C’de yaklaşık 500 mV verir. Her 10 mV yaklaşık 1 °C’dir.'),
    'reflect': input_signal('Paket yansıması', 'LDR ve 10 kΩ direnç', 'ldr', 0, 1023, 'ADC', 560,
                            'analogRead · Aynı ışık ve uzaklıkta açık yüzeyin ölçümü daha yüksek kabul edilir.'),
    'left': input_signal('Sol çizgi sensörü', 'Sol yansıma sensörü', 'reflect', 0, 1023, 'ADC', 810,
                         'analogRead · Bu parkurda 600 ve üzeri, siyah şerit demektir.'),
    'right': input_signal('Sağ çizgi sensörü', 'Sağ yansıma sensörü', 'reflect', 0, 1023, 'ADC', 810,
                          'analogRead · Bu parkurda 600 ve üzeri, siyah şerit demektir.'),
}
OUTPUTS = {
    'led': output_signal('LED', 'LED ve 220 Ω seri direnç', 'led', 1, '', 0, 'digitalWrite'),
    'red': output_signal('Kırmızı LED', 'Kırmızı LED ve 220 Ω seri direnç', 'red', 1, '', 0, 'digitalWrite'),
    'amber': output_signal('Sarı LED', 'Sarı LED ve 220 Ω seri direnç', 'amber', 1, '', 0, 'digitalWrite'),
    'buzzer': output_signal('Uyarı sesi', 'Piezo buzzer', 'buzzer', 1, '', 0, 'tone / noTone'),
    'fan': output_signal('Fan hızı', 'DC motor, sürücü MOSFET ve geri tepme diyodu', 'fan', 255, 'PWM', 0, 'analogWrite'),
    'lid': output_signal('Kapak açısı', 'Mikro servo', 'servo', 180, '°', 0, 'Servo.write'),
    'sort': output_signal('Ayırıcı açısı', 'Mikro servo', 'servo', 180, '°', 90, 'Servo.write'),
    'motorL': output_signal('Sol teker', 'Sol DC redüktörlü motor', 'motor', 255, 'PWM', 0, 'analogWrite · Sürücü ENA'),
    'motorR': output_signal('Sağ teker', 'Sağ DC redüktörlü motor', 'motor', 255, 'PWM', 0, 'analogWrite · Sürücü ENB'),
}

MOTOR_NOTES = ('Gerçek DC motoru Arduino çıkışına doğrudan bağlama. Motoru uygun sürücü ve düşük gerilimli '
               'ayrı besleme ile kullan. Sinyal devresiyle ortak GND kurulumunu öğretmeninle denetle.')
SERVO_NOTES = ('Gerçekte servo için akımı yeterli, modeline uygun ayrı düşük gerilim beslemesi kullan. '
               'Arduino ile servo beslemesinin GND’si ortak olmalı. Hareket sınırlarını mekanizmayı takmadan dene.')
ROVER_NOTES = ('Gerçek parkurda sensörleri aynı yüksekliğe yerleştir. Beyaz ve siyah yüzeyin ölçümlerini ayrı ayrı kaydet. '
               'İki tekeri yerden kaldırıp yönleri ve dur komutunu doğrula. ' + MOTOR_NOTES)

BUTTON = ('button', 'Buton sinyali', 'D2')
LIGHT = ('light', 'LDR S', 'A0')
KNOB = ('knob', 'Potansiyometre orta uç', 'A0')
SONAR = (('distance', 'Trig', 'D9'), ('distance', 'Echo', 'D10'))
FAN = ('fan', 'MOSFET sürücü girişi', 'D5')
LED = ('led', 'LED girişi · 220 Ω üzerinden', 'D13')
LINE = (('left', 'Sol sensör OUT', 'A0'), ('right', 'Sağ sensör OUT', 'A1'))
DRIVE = (('motorL', 'Sol motor sürücüsü ENA', 'D5'), ('motorR', 'Sağ motor sürücüsü ENB', 'D6'))
DRIVE_WIRING = 'Sinyaller ENA ve ENB’ye gider. Bu parkurda sürücünün yön uçları ileri hareket için hazır bağlıdır.'


def mission(identifier, stage, title, scene, problem, brief, hint, transfer, inputs, outputs, wires, cases,
            *, timing=False, extras=(), power=None):
    sensors = [dict(id=key, **INPUTS[key]) for key in inputs]
    actuators = [dict(id=key, **OUTPUTS[key]) for key in outputs]
    kit = list(dict.fromkeys(['Arduino Uno R3', 'Breadboard ve jumper kablolar',
                             *(x['part'] for x in sensors + actuators), *extras]))
    wiring = [dict(id=f'w{index}', device=device, terminal=terminal, pin=pin,
                   color=COLORS[index % len(COLORS)])
              for index, (device, terminal, pin) in enumerate(wires)]
    tests = []
    for name, rows in cases:
        frames = [dict(inputs=dict(zip(inputs, sample, strict=True)),
                       expected=dict(zip(outputs, target, strict=True))) for sample, target in rows]
        tests.append(dict(name=name, frames=frames))
    return dict(id=identifier, stage=stage, title=title, scene=scene, problem=problem, brief=brief,
                hint=hint, transfer=transfer, inputs=sensors, outputs=actuators, kit=kit, wiring=wiring,
                timing=timing, power=power or 'Güç ve GND hatları çalışma tezgâhında hazır. Sinyal bağlantılarını tamamla.',
                cases=tests)


MISSIONS = (
    mission('servis-butonu', 0, 'Servis çağrı butonu', 'signal',
            'Atölyede yardıma ihtiyaç duyan öğrenci, masadaki LED ile öğretmenine işaret versin.',
            'Buton 1 olduğunda LED yansın. Buton bırakıldığında LED sönsün.',
            'Eğer Buton basılı = 1 ise LED’i 1 yap. Butonu bırakınca çalışan varsayılan çıkışı da düşün.',
            'Önce enerjiyi kes. LED’in uzun bacağını ve seri direncini, butonun GND dönüşünü kontrol et. '
            'Bir öğrenci basıp bıraksın. Diğeri iki durumu gözlem tablosuna yazsın.',
            ('button',), ('led',), (BUTTON, LED),
            [('Normal çağrı', [((0,), (0,)), ((1,), (1,)), ((0,), (0,))]),
             ('Arka arkaya çağrı', [((1,), (1,)), ((1,), (1,)), ((0,), (0,)), ((1,), (1,))])]),
    mission('isik-nobetcisi', 0, 'Işık nöbetçisi', 'street',
            'Kütüphane rafının yanındaki yol aydınlatması hava karardığında kendiliğinden açılsın.',
            'Işık ölçümü 350 ADC’nin altındayken LED yansın. 350 ve üstünde sönsün.',
            'Işık ölçümü düşükken ortam karanlık. 349 ve 350 aynı şarta mı girer?',
            'LDR’yi gölgele ve masa ışığına tut. İki ölçümü karşılaştırıp kendi tezgâhın için yeni bir eşik öner. '
            'LED’i 220 Ω seri dirençle kullan.',
            ('light',), ('led',), (LIGHT, LED),
            [('Gün ve gece', [((850,), (0,)), ((200,), (1,)), ((710,), (0,))]),
             ('Eşik deneyi', [((349,), (1,)), ((350,), (0,)), ((351,), (0,))])]),
    mission('fan-hiz', 0, 'Üç kademeli masa fanı', 'fan',
            'Masa fanının ayar düğmesi dur, yavaş ve hızlı olmak üzere üç seçenek versin.',
            '225 ADC’nin altında fan 0 PWM olsun. 225–699 arası 96 PWM, 700 ve üstü 192 PWM olsun.',
            'En yüksek aralığı önce kontrol et. Ortadaki aralık için ikinci kural, duruş için varsayılan çıkış kullanabilirsin.',
            'Potansiyometrenin üç farklı konumunu seri monitörden ölç. Motor yerine önce bir LED ile PWM’yi gözlemle. ' + MOTOR_NOTES,
            ('knob',), ('fan',), (KNOB, FAN),
            [('Üç hız', [((120,), (0,)), ((480,), (96,)), ((920,), (192,))]),
             ('İki eşik', [((224,), (0,)), ((225,), (96,)), ((699,), (96,)), ((700,), (192,))])]),
    mission('park-yardimcisi', 1, 'Mesafeli park yardımı', 'park',
            'Bir oyuncak araç duvara yaklaşırken sarı ışık ve sesli dur uyarısı versin.',
            'Geçerli mesafe 15 cm veya daha azsa kırmızı LED ve buzzer açık olsun. '
            '16–35 cm arasında yalnız sarı LED yansın. Daha uzakta hepsi kapalı kalsın. 0 cm ölçüm hatasında da dur uyarısı ver.',
            'En yakın durumu ilk kuralda değerlendir. Sarı ışık için ikinci bir eşik yaz. Varsayılanda bütün çıkışlar kapalı.',
            'Kartondan bir duvar ve işaretli ölçüm şeridi kullan. 15 ve 35 cm civarında ölçüm farklarını cetvelle karşılaştır.',
            ('distance',), ('red', 'amber', 'buzzer'),
            (*SONAR, ('red', 'Kırmızı LED girişi', 'D11'), ('amber', 'Sarı LED girişi', 'D12'), ('buzzer', 'Piezo sinyali', 'D3')),
            [('Duvara yaklaş ve uzaklaş', [((65,), (0,0,0)), ((28,), (0,1,0)), ((8,), (1,0,1)), ((50,), (0,0,0))]),
             ('Eşikler ve ölçüm hatası', [((0,), (1,0,1)), ((15,), (1,0,1)), ((16,), (0,1,0)),
                                         ((35,), (0,1,0)), ((36,), (0,0,0))])]),
    mission('sergi-isigi', 1, 'Hareketli sergi aydınlatması', 'exhibit',
            'Enerjiyi koruyan sergi ışığı, yalnızca karanlıkta ve önünde ziyaretçi varken çalışsın.',
            'Hareket 1 ve ortam ışığı 400 ADC’nin altındaysa LED yansın. Diğer durumlarda sönsün.',
            'Bir kurala iki koşul ekle. İkisinin de doğru olması için VE kullan.',
            'PIR’ın hareket çıkışı ile ortam ışığını ayrı ayrı izle. Hareket aynıyken ışığı, ışık aynıyken hareketi değiştir. '
            'PIR modülünün ayarlanabilir tutma süresi gerçek ölçümü etkileyebilir.',
            ('motion', 'light'), ('led',), (('motion', 'PIR OUT', 'D2'), LIGHT, LED),
            [('Dört birleşim', [((0,650), (0,)), ((1,650), (0,)), ((0,220), (0,)), ((1,220), (1,))]),
             ('Aydınlık değişimi', [((1,399), (1,)), ((1,400), (0,)), ((1,200), (1,)), ((0,200), (0,))])]),
    mission('temassiz-kapak', 1, 'Temassız açılan kapak', 'lid',
            'Kartondan prototip kapağı, el gerçekten yakındayken açılsın. Tek ölçümlük bir sıçramada kapalı kalsın.',
            'Geçerli mesafe 2–20 cm arasında üç ardışık ölçüm kalırsa servo 90° olsun. '
            'İlk iki ölçümde ve nesne uzaklaşınca servo 0° olsun. 0 cm geçersiz ölçümdür.',
            'Aralık için iki koşulu VE ile bağla. Koşulun üç ölçüm üst üste sağlanmasını iste.',
            'Hafif karton kapak kullan. Engeli bir saniyeden kısa süre gösterip kaldırmayı, sonra sabit tutmayı dene. ' + SERVO_NOTES,
            ('distance',), ('lid',), (*SONAR, ('lid', 'Servo sinyali', 'D6')),
            [('El yaklaşır ve bekler', [((45,), (0,)), ((18,), (0,)), ((19,), (0,)), ((20,), (90,)), ((45,), (0,))]),
             ('Yanlış ölçümü ele', [((12,), (0,)), ((70,), (0,)), ((2,), (0,)), ((2,), (0,)),
                                  ((2,), (90,)), ((0,), (0,)), ((0,), (0,)), ((0,), (0,))])],
            timing=True, extras=('Hafif karton kapak',)),
    mission('sera-havasi', 2, 'Seranın sıcaklık kontrolü', 'greenhouse',
            'Mini serada bitkiler ısınırsa fan hızlansın. Bakımdaki öğrenci butona basınca sistem dursun.',
            'Bakım butonu basılıysa fan 0 ve kırmızı LED kapalı. Diğer zamanlarda 26–31 °C’de fan 100 PWM, '
            '32 °C ve üstünde 210 PWM ve kırmızı LED açık. 26 °C altında fan ve LED kapalı.',
            'Bakım kuralını başa koy. Ardından yüksek sıcaklığı, sonra orta aralığı kontrol et.',
            'Önce oda sıcaklığını ölç. Sıcaklığı öğretmeninle kontrollü değiştirip sıcaklık ve hız eşiklerini günlüğe yaz. ' + MOTOR_NOTES,
            ('temperature', 'button'), ('fan', 'red'),
            (('temperature','TMP36 Vout','A0'), BUTTON, FAN, ('red','Uyarı LED’i','D11')),
            [('Sıcaklık çevrimi', [((23,0), (0,0)), ((26,0), (100,0)), ((31,0), (100,0)),
                                  ((32,0), (210,1)), ((24,0), (0,0))]),
             ('Bakım önceliği', [((40,0), (210,1)), ((40,1), (0,0)), ((28,1), (0,0)), ((40,0), (210,1))])]),
    mission('paket-ayirici', 2, 'Açık ve koyu paket ayırıcı', 'sorter',
            'Maketteki ayırıcı, aynı ışık altında açık ve koyu karton paketleri iki bölmeye yönlendirsin.',
            'Paket butonu 0 ise servo ortada, 90° olsun. Paket geldiyse 500 ADC ve üstünde 35°, '
            '500’ün altında 145° konumuna geçsin.',
            'Yansıma ölçümünü yalnız paket varsa kullan. İki değeri ayırt edebilmek için 499 ve 500’ü de sına.',
            'Açık ve koyu kartonları aynı uzaklıktan, ışık değişmeden ölç. Birkaç örnekten ortak bir eşik seç. ' + SERVO_NOTES,
            ('button', 'reflect'), ('sort',),
            (('button','Paket algılama butonu','D2'), ('reflect','Yansıma ölçümü OUT','A0'), ('sort','Ayırıcı servo sinyali','D6')),
            [('Paketler gelir ve gider', [((0,850), (90,)), ((1,850), (35,)), ((0,200), (90,)), ((1,200), (145,))]),
             ('Eşik çevresi', [((1,499), (145,)), ((1,500), (35,)), ((0,500), (90,))])]),
    mission('cizgi-araci', 3, 'Çizgi izleyen teslimat aracı', 'rover',
            'Teslimat maketi siyah şeridi iki yansıma sensörüyle okuyarak izlesin.',
            '600 ADC ve üstü siyah şerit. İkisi de siyahsa iki teker 170 PWM. Yalnız sol siyahsa '
            'sol teker 65, sağ 170. Yalnız sağ siyahsa sol 170, sağ 65. Çizgi kaybolursa ikisi de 0.',
            'Sola dönmek için sol tekeri yavaşlat. Hem düz hem sağ hem sol hem de kayıp çizgiyi dene.',
            ROVER_NOTES, ('left','right'), ('motorL','motorR'), (*LINE,*DRIVE),
            [('Yön düzeltmeleri', [((850,820), (170,170)), ((850,140), (65,170)),
                                  ((180,810), (170,65)), ((220,180), (0,0))]),
             ('Çizgi eşiği', [((600,600), (170,170)), ((599,600), (170,65)),
                             ((600,599), (65,170)), ((599,599), (0,0))])],
            extras=('Çift kanallı motor sürücü ör. L293D', 'Düşük gerilimli motor beslemesi', 'Siyah şeritli parkur'),
            power=DRIVE_WIRING),
    mission('guvenli-teslimat', 3, 'Engel öncelikli servis robotu', 'safe-rover',
            'Robot parkurda ilerlerken önüne bir kutu konduğunda tekerleri durdursun ve uyarı ışığı yaksın.',
            'Mesafe 18 cm veya daha azsa, 0 cm ölçüm hatası dahil, iki motor dursun ve kırmızı LED yansın. '
            'Yol açılınca uyarı kapansın ve 600 ADC çizgi eşiğiyle önceki hızları kullan (düz 170/170, sola 65/170, sağa 170/65). '
            'Çizgi kaybolursa dur ve kırmızı LED’i yak.',
            'Engel kuralını ilk sıraya yerleştir. Varsayılana güvenli duruş ve uyarı ışığı ver. Yol açıksa uyarı LED’i sönsün.',
            'Robotu önce tekerleri havadayken dene. Sonra düşük hızda, yumuşak karton engelle farklı açıları karşılaştır. ' + ROVER_NOTES,
            ('distance','left','right'), ('motorL','motorR','red'), (*SONAR,*LINE,*DRIVE,('red','Dur uyarı LED’i','D11')),
            [('Yol, engel ve toparlanma', [((80,800,830), (170,170,0)), ((16,820,850), (0,0,1)),
                 ((15,810,150), (0,0,1)), ((50,810,150), (65,170,0)), ((50,120,810), (170,65,0)),
                 ((80,140,200), (0,0,1))]),
             ('Sınır ve ölçüm kaybı', [((18,600,600), (0,0,1)), ((19,600,600), (170,170,0)),
                                        ((0,600,600), (0,0,1)), ((60,599,600), (170,65,0))])],
            extras=('Çift kanallı motor sürücü ör. L293D', 'Düşük gerilimli motor beslemesi', 'Karton engel'),
            power=DRIVE_WIRING),
)
BY_ID = {entry['id']: entry for entry in MISSIONS}

REFERENCES = (
    ('Autodesk Tinkercad Circuits', 'https://www.tinkercad.com/circuits'),
    ('Arduino Uno R3 ve pin şeması', 'https://docs.arduino.cc/hardware/uno-rev3/'),
    ('Arduino örnekleri · Dijital giriş, PWM ve zamanlama', 'https://docs.arduino.cc/built-in-examples/'),
    ('TMP36 sıcaklık ölçümü', 'https://learn.adafruit.com/tmp36-temperature-sensor/using-a-temp-sensor'),
    ('Çizgi algılayan yansıma sensörleri', 'https://www.pololu.com/docs/0j13/all'),
)


# Each bench arrives partially assembled. The planning work grows with the stage.
def rule(conditions, actions, *, ticks=1, join='all'):
    return dict(conditions=[dict(input=key, op=op, value=value) for key, op, value in conditions],
                actions=actions, ticks=ticks, join=join)


STRAIGHT = rule([('left', '>=', 600), ('right', '>=', 600)], {'motorL': 170, 'motorR': 170})
TURN_LEFT = rule([('left', '>=', 600), ('right', '<', 600)], {'motorL': 65, 'motorR': 170})
TURN_RIGHT = rule([('left', '<', 600), ('right', '>=', 600)], {'motorL': 170, 'motorR': 65})

# Verified firmware rules preloaded on the Arduino so learners focus directly on
# diagnosing and fixing 3D hardware wiring on the bench (Atölye workflow).
VERIFIED_RULES = {
    'servis-butonu': [rule([('button', '=', 1)], {'led': 1})],
    'isik-nobetcisi': [rule([('light', '<', 350)], {'led': 1})],
    'fan-hiz': [
        rule([('knob', '>=', 700)], {'fan': 192}),
        rule([('knob', '>=', 225)], {'fan': 96}),
    ],
    'park-yardimcisi': [
        rule([('distance', '<=', 15)], {'red': 1, 'buzzer': 1}),
        rule([('distance', '<=', 35)], {'amber': 1}),
    ],
    'sergi-isigi': [rule([('motion', '=', 1), ('light', '<', 400)], {'led': 1})],
    'temassiz-kapak': [rule([('distance', '>=', 2), ('distance', '<=', 20)], {'lid': 90}, ticks=3)],
    'sera-havasi': [
        rule([('button', '=', 1)], {'fan': 0, 'red': 0}),
        rule([('temperature', '>=', 32)], {'fan': 210, 'red': 1}),
        rule([('temperature', '>=', 26)], {'fan': 100}),
    ],
    'paket-ayirici': [
        rule([('button', '=', 1), ('reflect', '>=', 500)], {'sort': 35}),
        rule([('button', '=', 1), ('reflect', '<', 500)], {'sort': 145}),
    ],
    'cizgi-araci': [STRAIGHT, TURN_LEFT, TURN_RIGHT],
    'guvenli-teslimat': [
        rule([('distance', '<=', 18)], {'motorL': 0, 'motorR': 0, 'red': 1}),
        *(dict(item, actions=dict(item['actions'], red=0)) for item in (STRAIGHT, TURN_LEFT, TURN_RIGHT)),
    ],
}

VERIFIED_IDLE = {
    'guvenli-teslimat': {'motorL': 0, 'motorR': 0, 'red': 1},
}

# Workshop faults: missing pins, optional wrong pin placements to diagnose and
# fix directly on the 3D Arduino bench, plus a clear 1-sentence brief and hint.
WORKSHOP_FAULTS = {
    'servis-butonu': dict(
        missing=('D13',), wrong={},
        brief='Çağrı butonuna basıldığında LED yanmıyor. 3B sahnede eksik LED kablosunu boş bir dijital Arduino pinine bağla ve test et.',
        hint='LED girişi ucunu seçip Arduino üzerindeki boş bir dijital pine (D2–D13, ör. D13) bağla. Buton D2 pininde hazır.',
    ),
    'isik-nobetcisi': dict(
        missing=('A0',), wrong={},
        brief='Hava karardığında sokak lambası yanmıyor. LDR ışık sensörünün eksik kablosunu analog bir pine bağla ve devreyi test et.',
        hint='LDR S ucunu Arduino üzerindeki boş bir analog giriş pinine (A0–A3, ör. A0) bağla.',
    ),
    'fan-hiz': dict(
        missing=(), wrong={'w1': 'D4'},
        brief='Hız düğmesi çevrildiğinde masa fanı dönmüyor. PWM desteklemeyen pine takılı fan sürücü kablosunu çıkarıp herhangi bir PWM (~) pinine bağla.',
        hint='MOSFET sürücü girişi PWM desteklemeyen D4 pinine takılı. Kabloyu çıkarıp PWM (~) destekli bir pine (D3, D5, D6, D9, D10 veya D11 — ör. D5) bağla.',
    ),
    'park-yardimcisi': dict(
        missing=('D10', 'D3'), wrong={},
        brief='Araç duvara yaklaştığında mesafe ölçümü ve sesli uyarı çalışmıyor. Eksik Echo ve Piezo kablolarını boş dijital pinlere bağla.',
        hint='HC-SR04 Echo ucunu boş bir dijital pine (ör. D10), Piezo sinyal ucunu başka bir dijital pine (ör. D3) bağla.',
    ),
    'sergi-isigi': dict(
        missing=('A0',), wrong={'w0': 'A2'},
        brief='Ziyaretçi karanlıkta geldiğinde sergi ışığı açılmıyor. Analog pine yanlış takılı PIR kablosunu dijital bir pine taşı ve eksik LDR bağlantısını analog pine bağla.',
        hint='PIR OUT kablosunu A2’den çıkarıp boş bir dijital pine (ör. D2) tak; LDR S ucunu boş bir analog pine (A0–A3, ör. A0) bağla.',
    ),
    'temassiz-kapak': dict(
        missing=('D6',), wrong={},
        brief='El sensöre yaklaştığında kapak açılmıyor. Mikro servonun eksik sinyal kablosunu bir PWM (~) pinine bağla ve test et.',
        hint='Servo sinyali ucunu boş bir PWM (~) pinine (D3, D5, D6, D9, D10 veya D11 — ör. D6) bağla.',
    ),
    'sera-havasi': dict(
        missing=('A0', 'D5'), wrong={},
        brief='Sera ısındığında havalandırma fanı devreye girmiyor. Eksik sıcaklık sensörünü analog pine, fan sürücüsünü PWM (~) pinine bağla.',
        hint='TMP36 Vout ucunu boş bir analog pine (A0–A3, ör. A0), MOSFET sürücü girişini boş bir PWM (~) pinine (D3, D5, D6, D9, D10, D11 — ör. D5) bağla.',
    ),
    'paket-ayirici': dict(
        missing=('A0',), wrong={'w2': 'D7'},
        brief='Paket ayırıcı kol hareket etmiyor ve renk ayrımı yapmıyor. Eksik yansıma sensörünü analog pine bağla, PWM desteklemeyen pindeki servo kablosunu düzelt.',
        hint='Yansıma ölçümü OUT ucunu boş bir analog pine (A0–A3, ör. A0) bağla; ayırıcı servo kablosunu D7’den çıkarıp PWM (~) destekli bir pine (D3, D5, D6, D9, D10, D11 — ör. D6) tak.',
    ),
    'cizgi-araci': dict(
        missing=(), wrong={'w2': 'D4', 'w3': 'D7'},
        brief='Teslimat aracının motorları hız kontrolü yapamıyor. Sol ve sağ motor sürücü kabloları PWM desteklemeyen D4 ve D7 pinlerine takılmış; bunları iki ayrı PWM (~) pinine taşı.',
        hint='Sol (ENA) ve sağ (ENB) motor sürücü uçlarını D4 ve D7’den çıkarıp iki ayrı PWM (~) pinine (D3, D5, D6, D9, D10 veya D11 — ör. D5 ve D6) bağla.',
    ),
    'guvenli-teslimat': dict(
        missing=('D9', 'D10', 'D11'), wrong={},
        brief='Robot önündeki engeli algılayıp durmuyor ve uyarı ışığı yanmıyor. Mesafe sensörü ile uyarı LED’inin kablolarını boş dijital pinlere tamamla.',
        hint='Trig, Echo ve Dur uyarı LED’i uçlarını boş dijital pinlere (D2–D13, ör. D9, D10 ve D11) bağla.',
    ),
}

# Missing board pins, starter rules, what the learner changes, and a concept check.
GUIDES = {
    'servis-butonu': (['D13'], [rule([('button', '=', 1)], {})],
        'LED’in sinyal kablosunu D13’e bağla. Hazır koşulun çıkışına LED Açık komutu ekle.',
        'Butonun basılı olup olmadığını Arduino nereden öğrenir?',
        ['Butonun dijital sinyalinden', 'LED seri direncinden', 'Kablonun renginden'], 0,
        'Buton bir dijital giriş. LED ise karttan komut alan bir çıkış.'),
    'isik-nobetcisi': (['A0'], [rule([('light', '<', 500)], {'led': 1})],
        'LDR’nin sinyalini A0’a bağla. Hazır kuralda eşiği düzelt, sonra 349 ve 350’yi ayrı ayrı dene.',
        'Bir sensör için sınırın iki tarafını niçin deneriz?',
        ['Kablolar daha hızlı bağlansın diye', 'Eşikte yanlış karar verip vermediğini görmek için', 'LED’in rengini değiştirmek için'], 1,
        '349 ve 350 gibi komşu değerler, karşılaştırma işaretini ve eşiği birlikte sınar.'),
    'fan-hiz': (['D5'], [rule([('knob', '>=', 700)], {'fan': 128}), rule([('knob', '>=', 225)], {'fan': 96})],
        'Sürücü giriş kablosunu D5’e tamamla. Hazır hızlı kademenin PWM değerini görevdeki değere getir.',
        'Arduino çıkışı DC motoru gerçek düzende nasıl kontrol eder?',
        ['Motor sürücüsüne komut vererek', 'Motorun akımını doğrudan pine taşıyarak', 'Yalnızca kablonun rengini değiştirerek'], 0,
        'Kart bir PWM komutu üretir. Motorun ihtiyacı olan akımı, uygun beslemeden sürücü anahtarlar.'),
    'park-yardimcisi': (['D10', 'D3'], [
        rule([('distance', '<=', 15)], {'red': 1}), rule([('distance', '<=', 35)], {'amber': 1})],
        'Echo ve piezo sinyallerini bağla. En yakın durumu karşılayan kırmızı uyarı kuralına sesi ekle.',
        '15 cm’de hem yakın hem orta eşik doğruysa hangi kural önce çalışmalı?',
        ['Her zaman orta eşik', 'İki kural da rastgele', 'En yakın tehlike kuralı'], 2,
        'İlk eşleşen kural çalışır. En ciddi durumu üst sıraya almak çıkışın tutarlı olmasını sağlar.'),
    'sergi-isigi': (['A0'], [rule([('motion', '=', 1)], {'led': 1})],
        'Işık sensörünü bağla. Hareket kuralına bir koşul ekle ve karanlık şartını VE ile birleştir.',
        'Ortam aydınlıkken ziyaretçi geldi. İki koşulu VE ile birleştirdiğinde ne olur?',
        ['LED kapalı kalır', 'LED her koşulda yanar', 'Buton bozulur'], 0,
        'VE için iki koşulun da doğru olması gerekir. Aydınlık durumda karanlık koşulu sağlanmaz.'),
    'temassiz-kapak': (['D6'], [rule([('distance', '>=', 2), ('distance', '<=', 20)], {'lid': 90})],
        'Servo sinyalini bağla. Hazır aralığı koru ve koşulun üç ölçüm art arda gerçekleşmesini iste.',
        'Kapak tasarımında art arda ölçüm istemek hangi sorunu azaltır?',
        ['Motorun besleme gerilimini yükseltir', 'Tek bir hatalı okumada kapağın açılmasını azaltır', 'Servonun sinyal ucunu değiştirir'], 1,
        'Bir ölçüm sıçrayabilir. Birkaç ardışık ölçüm beklemek, anlık yanlış tetiklemeleri azaltır.'),
    'sera-havasi': (['A0', 'D5'], [
        rule([('temperature', '>=', 32)], {'fan': 210, 'red': 1}),
        rule([('temperature', '>=', 26)], {'fan': 100})],
        'TMP36 ve sürücü sinyallerini bağla. Bakım butonu basılıyken fanı durduran bir kural ekle ve üste taşı.',
        'Sera 40 °C iken bakım butonuna basılırsa hangi kural üstün olmalı?',
        ['Bakımda durdurma', 'Fanı hızlandırma', 'En son eklenen rastgele kural'], 0,
        'Bakım duruşu sıcaklık kuralından önce değerlendirilirse yüksek sıcaklık fanı tekrar başlatmaz.'),
    'paket-ayirici': (['A0', 'D6'], [
        rule([('button', '=', 1), ('reflect', '>=', 500)], {'sort': 35})],
        'Yansıma ve servo sinyallerini bağla. Hazır açık paket kuralını örnek alıp koyu paket için ikinci bir kural ekle.',
        'Yansıma ölçümüyle paketleri adil karşılaştırmak için neyi sabit tutarsın?',
        ['Servonun komut kablosunun rengini', 'Her paketin adını', 'Aydınlatmayı ve ölçüm uzaklığını'], 2,
        'Aynı malzeme farklı ışıkta veya uzaklıkta farklı ölçülebilir. Kalibrasyonda bu değişkenleri sabit tut.'),
    'cizgi-araci': (['D5', 'D6'], [STRAIGHT],
        'İki tekerin PWM girişlerini bağla. Düz gitme kuralı hazır. Sola ve sağa düzeltme kurallarını sen kur.',
        'Araç sola yönelmek için ileri giden iki tekerin hangisini yavaşlatır?',
        ['Sol tekeri', 'Sağ tekeri', 'İkisini aynı oranda'], 0,
        'Diferansiyel sürüşte sağ teker daha hızlı ilerlediğinde araç daha yavaş olan sol tarafa döner.'),
    'guvenli-teslimat': (['D9', 'D10', 'D11'], [
        dict(item, actions=dict(item['actions'], red=0)) for item in (STRAIGHT, TURN_LEFT, TURN_RIGHT)],
        'Mesafe sensörü ve uyarı LED’ini bağla. Çizgi kuralları hazır. Engel duruşunu en başa koy. '
        'Çizgi kaybolunca çalışan varsayılan duruşa kırmızı LED ekle. Hazır hareket kuralları ışığı söndürecek.',
        'Mesafe sensöründen yankı gelmezse güvenli başlangıç kararı nedir?',
        ['Hızlan', 'Motorları durdur ve uyar', 'Mesafeyi sonsuz kabul et'], 1,
        'Ölçüm yokken yolun açık olduğu doğrulanamaz. Araç güvenli duruşa geçmelidir.'),
}

HARDWARE_GUIDE = {
    'button': 'Karttaki dijital pin ile GND arasına buton bağla. INPUT_PULLUP kullanıldığında basılı durum LOW olarak okunur.',
    'light': 'LDR’yi 5 V ile ölçüm noktası arasına, 10 kΩ direnci ölçüm noktası ile GND arasına bağla.',
    'knob': 'Potansiyometrenin dış uçları 5 V ve GND’ye gider. Orta ucu analog girişe bağla.',
    'distance': 'HC-SR04 üzerindeki VCC’yi 5 V’a, GND’yi ortak GND’ye bağla. Trig ve Echo ayrı sinyallerdir. Etiketleri modülün üzerinden oku.',
    'motion': 'PIR modülünün güç ve OUT etiketlerini modeline göre kontrol et. İlk ölçümden önce sensörün dengelenmesini bekle.',
    'temperature': 'TMP36’nın besleme, Vout ve GND uçlarını veri sayfasında doğrula. Düz yüzün yönüne bakarak parçayı tanı. Analog referans okumayı etkiler.',
    'reflect': 'LDR ile 10 kΩ gerilim bölücüyü kur. Paketlerin rengini ölçerken sabit aydınlatma ve mesafe kullan.',
    'left': 'Sol yansıma sensörünün analog OUT ucunu kullan. Sensörün siyah ve beyazdaki değerlerini yaz.',
    'right': 'Sağ sensörü solla aynı yükseklikte yerleştir. Aynı eşikle iki sensörü ayrı ayrı dene.',
    'led': 'Kart çıkışı, 220 Ω direnç ve LED seri bağlanır. LED’in eksi ucu GND’ye döner.',
    'red': 'Kırmızı LED’in kendi 220 Ω seri direnci ve GND dönüşü olmalı.',
    'amber': 'Sarı LED’in kendi 220 Ω seri direnci ve GND dönüşü olmalı.',
    'buzzer': 'Pasif piezo eleman kullan. Sinyal ucu dijital pine, dönüş ucu GND’ye gider.',
    'fan': MOTOR_NOTES + ' Geri tepme diyodunun çizgili ucu motorun besleme artısında olmalı.',
    'lid': SERVO_NOTES,
    'sort': SERVO_NOTES,
    'motorL': 'Sol PWM, motor sürücüsünün birinci kanalının etkinleştirme ucuna gider (L293D’de 1,2EN). ' + MOTOR_NOTES,
    'motorR': 'Sağ PWM, motor sürücüsünün ikinci kanalının etkinleştirme ucuna gider (L293D’de 3,4EN).',
}
