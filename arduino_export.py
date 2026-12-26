"""Render verified RoboLab rules as an Arduino Uno R3 sketch."""
SIGNALS = dict(
    button='Buton sinyali',
    light='LDR gerilim bölücü çıkışı',
    knob='Potansiyometrenin orta ucu',
    distance='HC-SR04 Trig ve Echo',
    motion='PIR OUT',
    temperature='TMP36 Vout',
    reflect='Yansıma ölçümü',
    left='Sol yansıma sensörü OUT',
    right='Sağ yansıma sensörü OUT',
)
SERVOS = {'lid', 'sort'}
MOTORS = {'fan', 'motorL', 'motorR'}


def wire_names(mission, draft):
    pins = {}
    declarations = []
    for wire in mission['wiring']:
        name = wire['device']
        if name == 'distance':
            name = 'trig' if wire['terminal'] == 'Trig' else 'echo'
        pin = draft['pins'][wire['id']]
        pins[name] = 'PIN_' + name.upper()
        value = pin[1:] if pin.startswith('D') else pin
        declarations.append(f"const uint8_t {pins[name]} = {value};  // {wire['terminal']}")
    return pins, declarations


def generate(mission, draft, sample_ms):
    pins, declarations = wire_names(mission, draft)
    inputs = {spec['id']: spec for spec in mission['inputs']}
    outputs = {spec['id']: spec for spec in mission['outputs']}
    # Bump the hardware sample rate for the low-speed mobile prototypes. The
    # bench still presents separate samples slowly enough for students to read.
    mobile = mission['scene'] in ('rover', 'safe-rover')
    interval = 80 if mobile else sample_ms
    lines = [
        '// RoboLab · ' + mission['title'],
        '// Kart: Arduino Uno R3. Bağlantıları öğretmeninle kontrol et.',
        '// Sinyal pinleri aşağıda. Besleme ve GND için proje kılavuzuna bak.',
        '#include <Arduino.h>',
    ]
    if SERVOS.intersection(outputs):
        lines.append('#include <Servo.h>')
    lines.extend(['', *declarations, f'const unsigned long SAMPLE_MS = {interval};',
                  'unsigned long lastSample = 0;'])
    lines.extend(f'Servo servo_{key};' for key in outputs if key in SERVOS)
    for index, rule in enumerate(draft['rules']):
        if rule['ticks'] > 1:
            lines.append(f'uint8_t streak{index} = 0;')
    if 'distance' in inputs:
        lines.extend([
            '',
            'int readDistance() {',
            '  digitalWrite(PIN_TRIG, LOW);',
            '  delayMicroseconds(2);',
            '  digitalWrite(PIN_TRIG, HIGH);',
            '  delayMicroseconds(10);',
            '  digitalWrite(PIN_TRIG, LOW);',
            '  const unsigned long echoUs = pulseIn(PIN_ECHO, HIGH, 25000UL);',
            '  return echoUs == 0 ? 0 : min(250UL, (echoUs + 29UL) / 58UL);',
            '}',
        ])
    lines.extend(['', 'void setup() {', '  Serial.begin(9600);'])
    if 'distance' in inputs:
        lines.extend(['  pinMode(PIN_TRIG, OUTPUT);', '  digitalWrite(PIN_TRIG, LOW);',
                      '  pinMode(PIN_ECHO, INPUT);'])
    if 'button' in inputs:
        lines.append('  pinMode(PIN_BUTTON, INPUT_PULLUP);')
    if 'motion' in inputs:
        lines.append('  pinMode(PIN_MOTION, INPUT);')
    for key in outputs:
        pin = pins[key]
        if key in SERVOS:
            lines.extend([f'  servo_{key}.attach({pin});', f"  servo_{key}.write({outputs[key]['idle']});"])
        else:
            lines.extend([f'  pinMode({pin}, OUTPUT);', f'  digitalWrite({pin}, LOW);'])
    lines.extend(['}', '', 'void loop() {',
                  '  // millis() ile sabit aralıkta yeni bir ölçüm al.',
                  '  const unsigned long now = millis();',
                  '  if (now - lastSample < SAMPLE_MS) return;',
                  '  lastSample = now;', ''])
    for key in inputs:
        if key == 'distance':
            expr = 'readDistance()'
        elif key in ('button', 'motion'):
            level = 'LOW' if key == 'button' else 'HIGH'
            expr = f'digitalRead({pins[key]}) == {level} ? 1 : 0'
        elif key == 'temperature':
            expr = '(int)lround((analogRead(PIN_TEMPERATURE) * 5.0 / 1023.0 - 0.5) * 100.0)'
        else:
            expr = f'analogRead({pins[key]})'
        lines.append(f'  const int input_{key} = {expr};  // {SIGNALS[key]}')
    lines.append('')
    lines.extend(f'  int output_{key} = {value};' for key, value in draft['idle'].items())
    for index, rule in enumerate(draft['rules']):
        join = ' && ' if rule['join'] == 'all' else ' || '
        comparisons = []
        for item in rule['conditions']:
            op = '==' if item['op'] == '=' else item['op']
            comparisons.append(f"(input_{item['input']} {op} {item['value']})")
        lines.append(f"  const bool match{index} = {join.join(comparisons)};")
        target = rule['ticks']
        if target > 1:
            lines.append(f'  streak{index} = match{index} ? min({target}, streak{index} + 1) : 0;')
    if draft['rules']:
        lines.append('  // İlk eşleşen kuralın çıkışlarını uygula.')
    for index, rule in enumerate(draft['rules']):
        check = f"streak{index} >= {rule['ticks']}" if rule['ticks'] > 1 else f'match{index}'
        branch = 'if' if index == 0 else 'else if'
        lines.append(f'  {branch} ({check}) {{')
        lines.extend(f'    output_{key} = {value};' for key, value in rule['actions'].items())
        lines.append('  }')
    lines.append('')
    for key in outputs:
        pin = pins[key]
        if key in SERVOS:
            lines.append(f'  servo_{key}.write(output_{key});')
        elif key in MOTORS:
            lines.append(f'  analogWrite({pin}, output_{key});')
        elif key == 'buzzer':
            lines.extend([f'  if (output_{key}) tone({pin}, 1240);', f'  else noTone({pin});'])
        else:
            lines.append(f'  digitalWrite({pin}, output_{key} ? HIGH : LOW);')
    lines.extend(['', '  // Seri monitörde giriş ve çıkış değerlerini karşılaştır.'])
    log_values = [(f'input_{key}', key) for key in inputs] + [(f'output_{key}', key) for key in outputs]
    for index, (value, name) in enumerate(log_values):
        prefix = '' if index == 0 else ' | '
        lines.extend([f'  Serial.print(F("{prefix}{name}="));', f'  Serial.print({value});'])
    lines.extend(['  Serial.println();', '}', ''])
    return '\n'.join(lines)

