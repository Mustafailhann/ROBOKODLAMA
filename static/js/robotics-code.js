/* Phase 2A: Visual Block Coding <-> Live Arduino Uno R3 C++ Studio & Local Runner */

const RB_OPS = [
  ['=', '='],
  ['<', '<'],
  ['<=', '≤'],
  ['>', '>'],
  ['>=', '≥'],
];
const RB_SERVOS = new Set(['lid', 'sort']);
const RB_MOTORS = new Set(['fan', 'motorL', 'motorR']);

function rbCompare(op, a, b) {
  if (op === '=') return a === b;
  if (op === '<') return a < b;
  if (op === '<=') return a <= b;
  if (op === '>') return a > b;
  if (op === '>=') return a >= b;
  return false;
}

function rbSimulateLocal(mission, draft, samples) {
  const rules = draft.rules || [];
  const baseIdle = draft.idle || Object.fromEntries(mission.outputs.map(o => [o.id, o.idle]));
  const counts = new Array(rules.length).fill(0);
  const sampleMs = roboticsData?.sampleMs || 500;
  return samples.map((inputs, step) => {
    let winner = null;
    const outputs = { ...baseIdle };
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const conds = rule.conditions || [];
      const evals = conds.map(c => rbCompare(c.op, inputs[c.input], c.value));
      const matched = conds.length > 0 && (rule.join === 'any' ? evals.some(Boolean) : evals.every(Boolean));
      counts[i] = matched ? counts[i] + 1 : 0;
      if (winner === null && counts[i] >= (rule.ticks || 1)) {
        Object.assign(outputs, rule.actions || {});
        winner = i;
      }
    }
    return { time: step * sampleMs, inputs: { ...inputs }, outputs, rule: winner };
  });
}

function rbEvaluateCasesLocal(mission, draft) {
  return (mission.cases || []).map(sample => {
    const frames = rbSimulateLocal(mission, draft, sample.frames.map(f => f.inputs));
    const checked = frames.map((frame, idx) => {
      const expected = sample.frames[idx].expected;
      const pass = mission.outputs.every(o => frame.outputs[o.id] === expected[o.id]);
      return { ...frame, expected, pass };
    });
    return {
      name: sample.name,
      passed: checked.every(f => f.pass),
      frames: checked,
    };
  });
}

function rbPinConstValue(pin) {
  if (!pin) return '0 /* bağlı değil */';
  return pin.startsWith('D') ? pin.slice(1) : pin;
}

function rbGenerateArduinoCpp(mission, draft) {
  const pins = {};
  const declarations = [];
  for (const wire of mission.wiring) {
    let name = wire.device;
    if (name === 'distance') name = wire.terminal === 'Trig' ? 'trig' : 'echo';
    const pin = draft.pins?.[wire.id] || wire.pin;
    pins[name] = 'PIN_' + name.toUpperCase();
    declarations.push(`const uint8_t ${pins[name]} = ${rbPinConstValue(pin)};  // ${wire.terminal} (${pin})`);
  }
  const inputIds = mission.inputs.map(s => s.id);
  const outputMap = Object.fromEntries(mission.outputs.map(o => [o.id, o]));
  const outputIds = mission.outputs.map(o => o.id);
  const mobile = mission.scene === 'rover' || mission.scene === 'safe-rover';
  const interval = mobile ? 80 : (roboticsData?.sampleMs || 500);
  const rules = draft.rules || [];
  const idle = draft.idle || Object.fromEntries(mission.outputs.map(o => [o.id, o.idle]));

  const lines = [
    `// RoboLab · ${mission.title}`,
    '// Kart: Arduino Uno R3 · Bloklarla canlı senkronize',
    '#include <Arduino.h>',
  ];
  if (outputIds.some(k => RB_SERVOS.has(k))) lines.push('#include <Servo.h>');
  lines.push('', ...declarations, `const unsigned long SAMPLE_MS = ${interval};`, 'unsigned long lastSample = 0;');
  for (const key of outputIds) {
    if (RB_SERVOS.has(key)) lines.push(`Servo servo_${key};`);
  }
  rules.forEach((rule, idx) => {
    if ((rule.ticks || 1) > 1) lines.push(`uint8_t streak${idx} = 0;`);
  });

  if (inputIds.includes('distance')) {
    lines.push(
      '',
      'int readDistance() {',
      '  digitalWrite(PIN_TRIG, LOW);',
      '  delayMicroseconds(2);',
      '  digitalWrite(PIN_TRIG, HIGH);',
      '  delayMicroseconds(10);',
      '  digitalWrite(PIN_TRIG, LOW);',
      '  const unsigned long echoUs = pulseIn(PIN_ECHO, HIGH, 25000UL);',
      '  return echoUs == 0 ? 0 : min(250UL, (echoUs + 29UL) / 58UL);',
      '}'
    );
  }

  lines.push('', 'void setup() {', '  Serial.begin(9600);');
  if (inputIds.includes('distance')) {
    lines.push('  pinMode(PIN_TRIG, OUTPUT);', '  digitalWrite(PIN_TRIG, LOW);', '  pinMode(PIN_ECHO, INPUT);');
  }
  if (inputIds.includes('button')) lines.push('  pinMode(PIN_BUTTON, INPUT_PULLUP);');
  if (inputIds.includes('motion')) lines.push('  pinMode(PIN_MOTION, INPUT);');
  for (const key of outputIds) {
    const pin = pins[key];
    if (RB_SERVOS.has(key)) {
      lines.push(`  servo_${key}.attach(${pin});`, `  servo_${key}.write(${outputMap[key].idle});`);
    } else {
      lines.push(`  pinMode(${pin}, OUTPUT);`, `  digitalWrite(${pin}, LOW);`);
    }
  }
  lines.push(
    '}',
    '',
    'void loop() {',
    '  const unsigned long now = millis();',
    '  if (now - lastSample < SAMPLE_MS) return;',
    '  lastSample = now;',
    ''
  );

  for (const key of inputIds) {
    let expr;
    if (key === 'distance') expr = 'readDistance()';
    else if (key === 'button' || key === 'motion') expr = `digitalRead(${pins[key]}) == ${key === 'button' ? 'LOW' : 'HIGH'} ? 1 : 0`;
    else if (key === 'temperature') expr = '(int)lround((analogRead(PIN_TEMPERATURE) * 5.0 / 1023.0 - 0.5) * 100.0)';
    else expr = `analogRead(${pins[key]})`;
    lines.push(`  const int input_${key} = ${expr};`);
  }
  lines.push('');
  lines.push('  // Varsayılan (DEĞİLSE) çıkış değerleri');
  for (const key of outputIds) {
    lines.push(`  int output_${key} = ${idle[key] ?? outputMap[key].idle};`);
  }

  rules.forEach((rule, idx) => {
    const join = rule.join === 'any' ? ' || ' : ' && ';
    const comps = (rule.conditions || []).map(c => {
      const op = c.op === '=' ? '==' : c.op;
      return `(input_${c.input} ${op} ${c.value})`;
    });
    lines.push(`  const bool match${idx} = ${comps.join(join) || 'false'};`);
    if ((rule.ticks || 1) > 1) {
      lines.push(`  streak${idx} = match${idx} ? min(${rule.ticks}, streak${idx} + 1) : 0;`);
    }
  });
  if (rules.length) lines.push('  // İlk eşleşen kuralın çıkışlarını uygula');
  rules.forEach((rule, idx) => {
    const check = (rule.ticks || 1) > 1 ? `streak${idx} >= ${rule.ticks}` : `match${idx}`;
    const branch = idx === 0 ? 'if' : 'else if';
    lines.push(`  ${branch} (${check}) {`);
    for (const [k, v] of Object.entries(rule.actions || {})) {
      lines.push(`    output_${k} = ${v};`);
    }
    lines.push('  }');
  });

  lines.push('');
  for (const key of outputIds) {
    const pin = pins[key];
    if (RB_SERVOS.has(key)) lines.push(`  servo_${key}.write(output_${key});`);
    else if (RB_MOTORS.has(key)) lines.push(`  analogWrite(${pin}, output_${key});`);
    else if (key === 'buzzer') lines.push(`  if (output_${key}) tone(${pin}, 1240);`, `  else noTone(${pin});`);
    else lines.push(`  digitalWrite(${pin}, output_${key} ? HIGH : LOW);`);
  }

  lines.push('', '  // Seri Monitör (9600 baud)');
  const logPairs = [...inputIds.map(k => [`input_${k}`, k]), ...outputIds.map(k => [`output_${k}`, k])];
  logPairs.forEach(([expr, name], idx) => {
    lines.push(`  Serial.print(F("${idx === 0 ? '' : ' | '}${name}="));`, `  Serial.print(${expr});`);
  });
  lines.push('  Serial.println();', '}', '');
  return lines.join('\n');
}

function rbHighlightCpp(code) {
  let html = esc(code);
  html = html.replace(/(\/\/[^\n]*)/g, '<span class="cpp-cmt">$1</span>');
  html = html.replace(/(&quot;[^&]*?&quot;|"[^"]*?")/g, '<span class="cpp-str">$1</span>');
  html = html.replace(/\b(#include|const|unsigned|long|int|uint8_t|bool|void|if|else|return|true|false|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP)\b/g, '<span class="cpp-kw">$1</span>');
  html = html.replace(/\b(Serial|Servo|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|tone|noTone|millis|delayMicroseconds|pulseIn|min|lround|readDistance)\b/g, '<span class="cpp-fn">$1</span>');
  html = html.replace(/\b(input_[a-zA-Z0-9_]+|output_[a-zA-Z0-9_]+|PIN_[A-Z0-9_]+)\b/g, '<span class="cpp-var">$1</span>');
  return html;
}

function rbParseConditionExpr(expr, inputMap) {
  const cleaned = expr.trim();
  const hasAnd = cleaned.includes('&&');
  const hasOr = cleaned.includes('||');
  if (hasAnd && hasOr) {
    throw new Error('Aynı kural içinde && (VE) ile || (VEYA) karıştırılamaz. Tek bağlaç kullan.');
  }
  const join = hasOr ? 'any' : 'all';
  const parts = cleaned.split(hasOr ? /\|\|/ : /&&/).map(s => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > (roboticsData?.maxConditions || 3)) {
    throw new Error(`Her kuralda 1 ile ${roboticsData?.maxConditions || 3} arasında koşul bulunmalı.`);
  }
  const conditions = [];
  for (const part of parts) {
    const stripped = part.replace(/^\(+/, '').replace(/\)+$/, '').trim();
    const m = stripped.match(/^input_([a-zA-Z0-9_]+)\s*(==|=|<=|>=|<|>)\s*(-?\d+|HIGH|LOW|true|false)$/);
    if (!m) {
      throw new Error(`Koşul anlaşılamadı: "${stripped}". Örnek: input_light < 350`);
    }
    const key = m[1];
    const spec = inputMap[key];
    if (!spec) {
      throw new Error(`Bilinmeyen sensör değişkeni: input_${key}. Kullanılabilir: ${Object.keys(inputMap).map(k => 'input_' + k).join(', ')}`);
    }
    const op = m[2] === '==' ? '=' : m[2];
    const rawVal = m[3];
    const val = (rawVal === 'HIGH' || rawVal === 'true') ? 1 : (rawVal === 'LOW' || rawVal === 'false') ? 0 : parseInt(rawVal, 10);
    if (Number.isNaN(val) || val < spec.min || val > spec.max) {
      throw new Error(`input_${key} için değer ${spec.min}–${spec.max} aralığında olmalı (yazılan: ${rawVal}).`);
    }
    conditions.push({ input: key, op, value: val });
  }
  return { conditions, join };
}

function rbParseArduinoCpp(code, mission, fallbackIdle) {
  const inputMap = Object.fromEntries(mission.inputs.map(s => [s.id, s]));
  const outputMap = Object.fromEntries(mission.outputs.map(o => [o.id, o]));
  const stripped = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  const idle = { ...Object.fromEntries(mission.outputs.map(o => [o.id, o.idle])), ...(fallbackIdle || {}) };
  const idleRe = /\bint\s+output_([a-zA-Z0-9_]+)\s*=\s*(-?\d+|HIGH|LOW|true|false)\s*;/g;
  let m;
  while ((m = idleRe.exec(stripped)) !== null) {
    const key = m[1], spec = outputMap[key];
    if (!spec) throw new Error(`Bilinmeyen çıkış değişkeni: output_${key}`);
    const val = (m[2] === 'HIGH' || m[2] === 'true') ? 1 : (m[2] === 'LOW' || m[2] === 'false') ? 0 : parseInt(m[2], 10);
    if (val < spec.min || val > spec.max) {
      throw new Error(`Varsayılan output_${key} değeri ${spec.min}–${spec.max} aralığında olmalı.`);
    }
    idle[key] = val;
  }

  // Collect named matchN expressions and streakN targets if present
  const matches = {};
  const matchRe = /\bconst\s+bool\s+(match\d+)\s*=\s*([^;]+);/g;
  while ((m = matchRe.exec(stripped)) !== null) {
    matches[m[1]] = m[2].trim();
  }
  const streaks = {};
  const streakRe = /\b(streak\d+)\s*=\s*(match\d+)\s*\?\s*min\(\s*(\d+)/g;
  while ((m = streakRe.exec(stripped)) !== null) {
    streaks[m[1]] = { matchName: m[2], ticks: parseInt(m[3], 10) };
  }

  // Extract if / else if rule blocks inside loop()
  const loopStart = stripped.indexOf('void loop');
  const body = loopStart >= 0 ? stripped.slice(loopStart) : stripped;
  const branchRe = /\b(?:else\s+)?if\s*\(([^)]+)\)\s*\{([^}]*)\}/g;
  const rules = [];
  while ((m = branchRe.exec(body)) !== null) {
    const condText = m[1].trim();
    const blockBody = m[2];
    if (condText.includes('SAMPLE_MS') || condText.includes('lastSample') || condText.startsWith('output_')) continue;
    let ticks = 1;
    let expr = condText;
    const streakCheck = condText.match(/^(streak\d+)\s*>=\s*(\d+)$/);
    if (streakCheck) {
      const info = streaks[streakCheck[1]];
      ticks = parseInt(streakCheck[2], 10);
      if (!info || !matches[info.matchName]) {
        throw new Error(`${streakCheck[1]} için eşleşen kural tanımı bulunamadı.`);
      }
      expr = matches[info.matchName];
    } else if (matches[condText]) {
      expr = matches[condText];
    }
    if (!mission.timing && ticks !== 1) {
      throw new Error('Bu görevde ardışık ölçüm sayacı (streak) kullanılmıyor.');
    }
    if (mission.timing && (ticks < 1 || ticks > 5)) {
      throw new Error('Ardışık ölçüm sayısı 1 ile 5 arasında olmalı.');
    }

    const parsed = rbParseConditionExpr(expr, inputMap);
    const actions = {};
    const actRe = /\boutput_([a-zA-Z0-9_]+)\s*=\s*(-?\d+|HIGH|LOW|true|false)\s*;/g;
    let am;
    while ((am = actRe.exec(blockBody)) !== null) {
      const key = am[1], spec = outputMap[key];
      if (!spec) throw new Error(`Kural içinde bilinmeyen çıkış: output_${key}`);
      const val = (am[2] === 'HIGH' || am[2] === 'true') ? 1 : (am[2] === 'LOW' || am[2] === 'false') ? 0 : parseInt(am[2], 10);
      if (val < spec.min || val > spec.max) {
        throw new Error(`output_${key} değeri ${spec.min}–${spec.max} aralığında olmalı (yazılan: ${val}).`);
      }
      actions[key] = val;
    }
    rules.push({ conditions: parsed.conditions, actions, ticks, join: parsed.join });
  }

  const maxRules = roboticsData?.maxRules || 7;
  if (rules.length > maxRules) {
    throw new Error(`En fazla ${maxRules} kural bloğu tanımlanabilir (bulunan: ${rules.length}).`);
  }
  return { rules, idle };
}

function rbRulesEdited(bench, message) {
  if (!bench) return;
  rbStopPlayback();
  bench.codeDirtyCpp = false;
  bench.cppError = '';
  bench.activeRuleIndex = null;
  bench.tone = '';
  bench.status = message || 'Kod blokları güncellendi. Çalıştır veya Devreyi test et düğmesine bas.';
  saveRobotDraft();
  rbRefresh();
}

function rbDefaultActionFor(mission, existingActions) {
  const nextOut = mission.outputs.find(o => !(o.id in existingActions)) || mission.outputs[0];
  if (!nextOut) return null;
  const suggested = nextOut.max === 1 ? 1 : nextOut.kind === 'servo' ? 90 : Math.round(nextOut.max * 0.6);
  return [nextOut.id, suggested];
}

function rbRuleValueControl(spec, value, attrs) {
  if (spec.max === 1) {
    const onLabel = spec.kind === 'button' ? 'Basılı (1)' : spec.kind === 'pir' ? 'Algılandı (1)' : 'Açık / Yanıyor (1)';
    const offLabel = spec.kind === 'button' ? 'Bırakıldı (0)' : spec.kind === 'pir' ? 'Yok (0)' : 'Kapalı / Sönük (0)';
    return `<select class="rb-blk-select" ${attrs}>
      <option value="1" ${value === 1 ? 'selected' : ''}>${onLabel}</option>
      <option value="0" ${value === 0 ? 'selected' : ''}>${offLabel}</option>
    </select>`;
  }
  return `<span class="rb-blk-numwrap"><input type="number" class="rb-blk-num" min="${spec.min}" max="${spec.max}" step="1" value="${value}" ${attrs}>${spec.unit ? `<small>${esc(spec.unit)}</small>` : ''}</span>`;
}

function rbRenderCodeStudio(bench) {
  const panel = $('#rbCodePanel');
  const toggle = $('#rbCodeToggle');
  if (!bench || !panel || !toggle) return;
  const { mission, draft } = bench;
  const rules = draft.rules || [];
  const idle = draft.idle || Object.fromEntries(mission.outputs.map(o => [o.id, o.idle]));
  const maxRules = roboticsData?.maxRules || 7;
  const maxConds = roboticsData?.maxConditions || 3;

  toggle.setAttribute('aria-expanded', String(bench.codeOpen));
  toggle.classList.toggle('ractive', bench.codeOpen);
  panel.hidden = !bench.codeOpen;
  if (!bench.codeOpen) return;

  const mode = bench.codeMode || 'split';
  panel.dataset.mode = mode;

  const caseResults = rbEvaluateCasesLocal(mission, draft);
  const passedCount = caseResults.filter(c => c.passed).length;

  const pinBadges = mission.wiring.map(w => {
    const p = draft.pins?.[w.id];
    const ok = typeof rbPinValid === 'function' ? rbPinValid(w, p) : p === w.pin;
    return `<span class="rb-pin-chip${ok ? ' ok' : ' warn'}" style="--wire:${w.color}"><b>${esc(p || '—')}</b> ${esc(w.terminal)}</span>`;
  }).join('');

  const ruleBlocksHtml = rules.map((rule, rIdx) => {
    const isActive = bench.activeRuleIndex === rIdx;
    const conds = rule.conditions || [];
    const actions = Object.entries(rule.actions || {});
    const condRows = conds.map((c, cIdx) => {
      const spec = mission.inputs.find(s => s.id === c.input) || mission.inputs[0];
      const joinBadge = cIdx > 0
        ? `<select class="rb-blk-join" data-rb-join="${rIdx}" aria-label="Koşul bağlacı">
            <option value="all" ${rule.join !== 'any' ? 'selected' : ''}>VE (&amp;&amp;)</option>
            <option value="any" ${rule.join === 'any' ? 'selected' : ''}>VEYA (||)</option>
           </select>`
        : '<span class="rb-blk-kw">EĞER</span>';
      return `<div class="rb-cond-row">
        ${joinBadge}
        <select class="rb-blk-select rb-blk-sensor" data-rb-cinput="${rIdx}:${cIdx}" aria-label="Sensör">
          ${mission.inputs.map(s => `<option value="${s.id}" ${s.id === c.input ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
        <select class="rb-blk-op" data-rb-cop="${rIdx}:${cIdx}" aria-label="Karşılaştırma">
          ${RB_OPS.map(([opVal, opTxt]) => `<option value="${opVal}" ${opVal === c.op ? 'selected' : ''}>${opTxt}</option>`).join('')}
        </select>
        ${rbRuleValueControl(spec, c.value, `data-rb-cval="${rIdx}:${cIdx}" aria-label="Eşik değer"`)}
        ${conds.length > 1 ? `<button type="button" class="rb-blk-icon" data-rb-cdel="${rIdx}:${cIdx}" title="Koşulu sil" aria-label="Koşulu sil">×</button>` : ''}
      </div>`;
    }).join('');

    const actionRows = actions.map(([outId, outVal]) => {
      const spec = mission.outputs.find(o => o.id === outId);
      if (!spec) return '';
      return `<div class="rb-act-row">
        <span class="rb-blk-acttag">AYARLA</span>
        <select class="rb-blk-select rb-blk-out" data-rb-aout="${rIdx}:${outId}" aria-label="Çıkış">
          ${mission.outputs.map(o => `<option value="${o.id}" ${o.id === outId ? 'selected' : ''} ${o.id !== outId && (o.id in (rule.actions || {})) ? 'disabled' : ''}>${esc(o.name)}</option>`).join('')}
        </select>
        <span class="rb-blk-eq">→</span>
        ${rbRuleValueControl(spec, outVal, `data-rb-aval="${rIdx}:${outId}" aria-label="Çıkış değeri"`)}
        <button type="button" class="rb-blk-icon" data-rb-adel="${rIdx}:${outId}" title="Çıkışı kaldır" aria-label="Çıkışı kaldır">×</button>
      </div>`;
    }).join('') || '<p class="rb-blk-empty">Henüz çıkış komutu yok — aşağıdan “+ Çıkış ekle” tıkla.</p>';

    const timingRow = mission.timing
      ? `<label class="rb-blk-timing">⏱ Art arda
          <input type="number" min="1" max="5" value="${rule.ticks || 1}" data-rb-ticks="${rIdx}" aria-label="Ardışık ölçüm sayısı">
          ölçüm boyunca doğruysa</label>`
      : '';

    return `<article class="rb-block rb-block-rule${isActive ? ' is-running' : ''}" data-rbrule-idx="${rIdx}">
      <header class="rb-block-head">
        <span class="rb-block-badge">${rIdx === 0 ? 'EĞER' : 'DEĞİLSE EĞER'} · Kural #${rIdx + 1}</span>
        ${isActive ? '<span class="rb-run-pill">● ÇALIŞIYOR</span>' : ''}
        <div class="rb-block-tools">
          <button type="button" class="rb-blk-mini" data-rb-rmove="${rIdx}:-1" ${rIdx === 0 ? 'disabled' : ''} title="Yukarı taşı" aria-label="Yukarı taşı">↑</button>
          <button type="button" class="rb-blk-mini" data-rb-rmove="${rIdx}:1" ${rIdx === rules.length - 1 ? 'disabled' : ''} title="Aşağı taşı" aria-label="Aşağı taşı">↓</button>
          <button type="button" class="rb-blk-mini danger" data-rb-rdel="${rIdx}" title="Kuralı sil" aria-label="Kuralı sil">Sil</button>
        </div>
      </header>
      <div class="rb-block-conds">
        ${condRows}
        <div class="rb-block-subbar">
          ${conds.length < maxConds ? `<button type="button" class="rb-blk-add" data-rb-cadd="${rIdx}">+ Koşul ekle</button>` : ''}
          ${timingRow}
        </div>
      </div>
      <div class="rb-block-acts">
        <span class="rb-blk-then">İSE YAP:</span>
        ${actionRows}
        ${actions.length < mission.outputs.length ? `<button type="button" class="rb-blk-add act" data-rb-aadd="${rIdx}">+ Çıkış ekle</button>` : ''}
      </div>
    </article>`;
  }).join('');

  const elseActive = bench.activeRuleIndex === -1;
  const idleRows = mission.outputs.map(spec => `
    <label class="rb-idle-field">
      <span>${esc(spec.name)}</span>
      ${rbRuleValueControl(spec, idle[spec.id] ?? spec.idle, `data-rb-idle="${spec.id}" aria-label="Varsayılan ${esc(spec.name)}"`)}
    </label>
  `).join('');

  const cppText = bench.codeDirtyCpp ? bench.cppBuffer : rbGenerateArduinoCpp(mission, draft);
  if (!bench.codeDirtyCpp) bench.cppBuffer = cppText;

  const casesHtml = caseResults.map((c, idx) => `
    <button type="button" class="rb-case-pill ${c.passed ? 'pass' : 'fail'}" data-rb-runcase="${idx}" title="Bu senaryoyu 3B sahnede oynat">
      <span>${c.passed ? '✓' : '✕'}</span> ${esc(c.name)}
    </button>
  `).join('');

  panel.innerHTML = `
    <div class="rb-code-head">
      <div class="rb-code-tabs" role="tablist" aria-label="Kodlama görünümü">
        <button type="button" role="tab" data-rbcodemode="blocks" aria-selected="${mode === 'blocks'}" class="${mode === 'blocks' ? 'ractive' : ''}">🧩 Bloklar</button>
        <button type="button" role="tab" data-rbcodemode="split" aria-selected="${mode === 'split'}" class="${mode === 'split' ? 'ractive' : ''}">⚡ Blok + C++</button>
        <button type="button" role="tab" data-rbcodemode="cpp" aria-selected="${mode === 'cpp'}" class="${mode === 'cpp' ? 'ractive' : ''}">💻 C++ Editörü</button>
      </div>
      <div class="rb-code-actions">
        <button type="button" id="rbCodeRun" class="rl-btn rl-btn-sm rl-btn-primary">▶ Kodu 3B’de Çalıştır</button>
        <button type="button" id="rbCodeChallenge" class="rl-btn rl-btn-sm rl-btn-outline" title="Eksik başlangıç bloklarını yükleyip kendin kodla">🎯 Kodlama Görevi</button>
        <button type="button" id="rbCodeDownloadIno" class="rl-btn rl-btn-sm rl-btn-ghost">⬇ .ino</button>
      </div>
    </div>

    <div class="rb-code-guide">
      <div><b>Hedef Mantık:</b> ${esc(mission.codingBrief || mission.brief)}</div>
      <div class="rb-code-cases" id="rbCodeCases">
        <span class="rb-cases-summary ${passedCount === caseResults.length ? 'ok' : ''}">Senaryolar: ${passedCount}/${caseResults.length}</span>
        ${casesHtml}
      </div>
    </div>

    <div id="rbCodeTrace" class="rb-code-trace" aria-live="polite" ${bench.lastTraceHtml ? '' : 'hidden'}>${bench.lastTraceHtml || ''}</div>

    <div class="rb-code-grid">
      <div class="rb-blocks-col" ${mode === 'cpp' ? 'hidden' : ''}>
        <div class="rb-block rb-block-setup">
          <div class="rb-block-head"><span class="rb-block-badge setup">⚙ KURULUM · setup() · Arduino Uno R3</span></div>
          <div class="rb-pin-chips">${pinBadges}</div>
        </div>
        <div class="rb-loop-wrap">
          <div class="rb-loop-label">🔁 SONSUZ DÖNGÜ · loop() · Her ${mission.scene === 'rover' || mission.scene === 'safe-rover' ? 80 : (roboticsData?.sampleMs || 500)} ms</div>
          ${ruleBlocksHtml || '<p class="rb-blk-empty">Henüz kural bloğu yok. Aşağıdan ilk EĞER bloğunu ekle.</p>'}
          ${rules.length < maxRules ? '<button type="button" id="rbAddRule" class="rb-add-rule">+ Yeni EĞER kural bloğu ekle</button>' : ''}
          <div class="rb-block rb-block-else${elseActive ? ' is-running' : ''}" data-rbrule-idx="-1">
            <div class="rb-block-head">
              <span class="rb-block-badge else">DEĞİLSE · Varsayılan çıkışlar</span>
              ${elseActive ? '<span class="rb-run-pill">● ÇALIŞIYOR</span>' : ''}
            </div>
            <div class="rb-idle-grid">${idleRows}</div>
          </div>
        </div>
      </div>

      <div class="rb-cpp-col" ${mode === 'blocks' ? 'hidden' : ''}>
        <div class="rb-cpp-bar">
          <span class="rb-cpp-file">${esc(mission.id.replace(/-/g, '_'))}.ino · Arduino C++</span>
          <div class="rb-cpp-btns">
            ${mode === 'cpp' || bench.cppEdit ? `
              <button type="button" id="rbApplyCpp" class="rl-btn rl-btn-sm rl-btn-primary">✓ C++’ı Uygula &amp; Çalıştır</button>
              <button type="button" id="rbResetCpp" class="rl-btn rl-btn-sm rl-btn-ghost">Bloklardan Yenile</button>
            ` : `
              <button type="button" id="rbToggleCppEdit" class="rl-btn rl-btn-sm rl-btn-outline">✎ C++ Düzenle</button>
            `}
            <button type="button" id="rbCopyCpp" class="rl-btn rl-btn-sm rl-btn-ghost">Kopyala</button>
          </div>
        </div>
        ${bench.cppError ? `<p class="rb-cpp-error" role="alert">⚠️ ${esc(bench.cppError)}</p>` : ''}
        ${mode === 'cpp' || bench.cppEdit
          ? `<textarea id="rbCppEditor" class="rb-cpp-editor" spellcheck="false" aria-label="Arduino C++ kod editörü">${esc(cppText)}</textarea>`
          : `<pre class="rb-cpp-preview" id="rbCppPreview"><code>${rbHighlightCpp(cppText)}</code></pre>`
        }
      </div>
    </div>
  `;

  // Bind mode tabs & actions
  panel.querySelectorAll('[data-rbcodemode]').forEach(btn => {
    btn.onclick = () => {
      bench.codeMode = btn.dataset.rbcodemode;
      if (bench.codeMode === 'cpp') bench.cppEdit = true;
      rbRenderCodeStudio(bench);
    };
  });
  on('#rbToggleCppEdit', () => { bench.cppEdit = !bench.cppEdit; rbRenderCodeStudio(bench); });
  on('#rbCopyCpp', async () => {
    try { await navigator.clipboard.writeText(bench.cppBuffer || cppText); toast('Arduino C++ kodu kopyalandı.'); }
    catch (_) { toast('Panoya kopyalanamadı.'); }
  });
  on('#rbCodeDownloadIno', () => {
    const blob = new Blob([rbGenerateArduinoCpp(mission, draft)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = mission.id.replace(/-/g, '_') + '.ino'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  on('#rbCodeChallenge', () => {
    if (!mission.starterRules) return;
    bench.draft.rules = structuredClone(mission.starterRules);
    bench.draft.idle = Object.fromEntries(mission.outputs.map(o => [o.id, o.idle]));
    bench.cppEdit = false;
    rbRulesEdited(bench, `🎯 Kodlama görevi yüklendi: ${mission.codingGuide || mission.codingBrief}`);
  });
  on('#rbCodeRun', () => rbRunLocalCode(bench, 0));

  panel.querySelectorAll('[data-rb-runcase]').forEach(btn => {
    btn.onclick = () => rbRunLocalCode(bench, Number(btn.dataset.rbRuncase));
  });

  // Bind C++ editor events
  const editor = $('#rbCppEditor');
  if (editor) {
    editor.oninput = () => {
      bench.cppBuffer = editor.value;
      bench.codeDirtyCpp = true;
    };
  }
  on('#rbResetCpp', () => {
    bench.codeDirtyCpp = false;
    bench.cppError = '';
    bench.cppEdit = false;
    if (bench.codeMode === 'cpp') bench.codeMode = 'split';
    rbRenderCodeStudio(bench);
  });
  on('#rbApplyCpp', () => {
    const src = $('#rbCppEditor')?.value ?? bench.cppBuffer;
    try {
      const parsed = rbParseArduinoCpp(src, mission, bench.draft.idle);
      bench.draft.rules = parsed.rules;
      bench.draft.idle = parsed.idle;
      bench.codeDirtyCpp = false;
      bench.cppError = '';
      toast('✓ Arduino C++ kodu ayrıştırıldı ve bloklarla senkronize edildi.');
      rbRulesEdited(bench, 'C++ kodun uygulandı ve 3B sahnede çalıştırılıyor…');
      rbRunLocalCode(bench, 0);
    } catch (err) {
      bench.cppError = err.message;
      rbRenderCodeStudio(bench);
    }
  });

  // Bind visual block editing controls
  on('#rbAddRule', () => {
    const firstIn = mission.inputs[0];
    const firstOut = rbDefaultActionFor(mission, {});
    const mid = firstIn.max === 1 ? 1 : Math.round((firstIn.min + firstIn.max) / 2);
    bench.draft.rules.push({
      conditions: [{ input: firstIn.id, op: firstIn.max === 1 ? '=' : '>=', value: mid }],
      actions: firstOut ? { [firstOut[0]]: firstOut[1] } : {},
      ticks: 1,
      join: 'all',
    });
    rbRulesEdited(bench, 'Yeni EĞER kural bloğu eklendi.');
  });

  panel.querySelectorAll('[data-rb-rmove]').forEach(btn => {
    btn.onclick = () => {
      const [idx, dir] = btn.dataset.rbRmove.split(':').map(Number);
      const next = idx + dir;
      if (next < 0 || next >= bench.draft.rules.length) return;
      [bench.draft.rules[idx], bench.draft.rules[next]] = [bench.draft.rules[next], bench.draft.rules[idx]];
      rbRulesEdited(bench, 'Kural sırası güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-rdel]').forEach(btn => {
    btn.onclick = () => {
      bench.draft.rules.splice(Number(btn.dataset.rbRdel), 1);
      rbRulesEdited(bench, 'Kural bloğu silindi.');
    };
  });
  panel.querySelectorAll('[data-rb-join]').forEach(sel => {
    sel.onchange = () => {
      bench.draft.rules[Number(sel.dataset.rbJoin)].join = sel.value;
      rbRulesEdited(bench, 'Koşul bağlacı güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-cadd]').forEach(btn => {
    btn.onclick = () => {
      const rule = bench.draft.rules[Number(btn.dataset.rbCadd)];
      const used = new Set(rule.conditions.map(c => c.input));
      const spec = mission.inputs.find(s => !used.has(s.id)) || mission.inputs[0];
      const mid = spec.max === 1 ? 1 : Math.round((spec.min + spec.max) / 2);
      rule.conditions.push({ input: spec.id, op: spec.max === 1 ? '=' : '<', value: mid });
      rbRulesEdited(bench, 'Kurala yeni sensör koşulu eklendi.');
    };
  });
  panel.querySelectorAll('[data-rb-cdel]').forEach(btn => {
    btn.onclick = () => {
      const [r, c] = btn.dataset.rbCdel.split(':').map(Number);
      bench.draft.rules[r].conditions.splice(c, 1);
      rbRulesEdited(bench, 'Koşul kaldırıldı.');
    };
  });
  panel.querySelectorAll('[data-rb-cinput]').forEach(sel => {
    sel.onchange = () => {
      const [r, c] = sel.dataset.rbCinput.split(':').map(Number);
      const spec = mission.inputs.find(s => s.id === sel.value);
      const cond = bench.draft.rules[r].conditions[c];
      cond.input = spec.id;
      cond.op = spec.max === 1 ? '=' : cond.op;
      cond.value = Math.max(spec.min, Math.min(spec.max, spec.initial));
      rbRulesEdited(bench, 'Koşul sensörü değiştirildi.');
    };
  });
  panel.querySelectorAll('[data-rb-cop]').forEach(sel => {
    sel.onchange = () => {
      const [r, c] = sel.dataset.rbCop.split(':').map(Number);
      bench.draft.rules[r].conditions[c].op = sel.value;
      rbRulesEdited(bench, 'Karşılaştırma işareti güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-cval]').forEach(el => {
    el.onchange = () => {
      const [r, c] = el.dataset.rbCval.split(':').map(Number);
      const cond = bench.draft.rules[r].conditions[c];
      const spec = mission.inputs.find(s => s.id === cond.input);
      const num = Math.max(spec.min, Math.min(spec.max, Math.round(Number(el.value) || 0)));
      cond.value = num;
      rbRulesEdited(bench, 'Koşul eşiği güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-ticks]').forEach(el => {
    el.onchange = () => {
      const r = Number(el.dataset.rbTicks);
      bench.draft.rules[r].ticks = Math.max(1, Math.min(5, Math.round(Number(el.value) || 1)));
      rbRulesEdited(bench, 'Ardışık ölçüm filtresi güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-aadd]').forEach(btn => {
    btn.onclick = () => {
      const rule = bench.draft.rules[Number(btn.dataset.rbAadd)];
      const next = rbDefaultActionFor(mission, rule.actions || {});
      if (!next) return;
      rule.actions[next[0]] = next[1];
      rbRulesEdited(bench, 'Kurala yeni çıkış komutu eklendi.');
    };
  });
  panel.querySelectorAll('[data-rb-adel]').forEach(btn => {
    btn.onclick = () => {
      const [r, key] = btn.dataset.rbAdel.split(':');
      delete bench.draft.rules[Number(r)].actions[key];
      rbRulesEdited(bench, 'Çıkış komutu kaldırıldı.');
    };
  });
  panel.querySelectorAll('[data-rb-aout]').forEach(sel => {
    sel.onchange = () => {
      const [r, oldKey] = sel.dataset.rbAout.split(':');
      const rule = bench.draft.rules[Number(r)];
      const newKey = sel.value;
      const spec = mission.outputs.find(o => o.id === newKey);
      delete rule.actions[oldKey];
      rule.actions[newKey] = spec.max === 1 ? 1 : spec.kind === 'servo' ? 90 : Math.round(spec.max * 0.6);
      rbRulesEdited(bench, 'Çıkış hedefi değiştirildi.');
    };
  });
  panel.querySelectorAll('[data-rb-aval]').forEach(el => {
    el.onchange = () => {
      const [r, key] = el.dataset.rbAval.split(':');
      const spec = mission.outputs.find(o => o.id === key);
      const num = Math.max(spec.min, Math.min(spec.max, Math.round(Number(el.value) || 0)));
      bench.draft.rules[Number(r)].actions[key] = num;
      rbRulesEdited(bench, 'Çıkış değeri güncellendi.');
    };
  });
  panel.querySelectorAll('[data-rb-idle]').forEach(el => {
    el.onchange = () => {
      const key = el.dataset.rbIdle;
      const spec = mission.outputs.find(o => o.id === key);
      const num = Math.max(spec.min, Math.min(spec.max, Math.round(Number(el.value) || 0)));
      bench.draft.idle[key] = num;
      rbRulesEdited(bench, 'Varsayılan (DEĞİLSE) çıkış güncellendi.');
    };
  });
}

function rbUpdateCodeTrace(bench, frame) {
  if (!bench || !frame) return;
  const { mission, draft } = bench;
  const activeIdx = typeof frame.rule === 'number' ? frame.rule : -1;
  bench.activeRuleIndex = activeIdx;

  const pinOf = dev => {
    const wire = mission.wiring.find(w => w.device === dev);
    return wire ? (draft.pins?.[wire.id] || wire.pin) : '';
  };
  const inParts = mission.inputs.map(s => {
    const p = pinOf(s.id);
    return `<span><b>${esc(p || s.id)}</b> ${esc(s.name)}=${esc(robotFieldValue(s, frame.inputs[s.id]))}</span>`;
  }).join(' · ');
  const ruleLabel = activeIdx >= 0 ? `⚡ Kural #${activeIdx + 1} tuttu` : '↩ DEĞİLSE (Varsayılan)';
  const outParts = mission.outputs.map(o => {
    const p = pinOf(o.id);
    return `<span><b>${esc(p || o.id)}</b> ${esc(o.name)}=${esc(robotFieldValue(o, frame.outputs[o.id]))}</span>`;
  }).join(' · ');

  bench.lastTraceHtml = `<span class="rb-trace-step">📡 ${inParts}</span><span class="rb-trace-arrow">➔</span><span class="rb-trace-rule">${ruleLabel}</span><span class="rb-trace-arrow">➔</span><span class="rb-trace-step">⚙️ ${outParts}</span>`;

  const traceEl = $('#rbCodeTrace');
  if (traceEl) {
    traceEl.hidden = false;
    traceEl.innerHTML = bench.lastTraceHtml;
  }
  const panel = $('#rbCodePanel');
  if (panel && !panel.hidden) {
    panel.querySelectorAll('[data-rbrule-idx]').forEach(el => {
      const match = Number(el.dataset.rbruleIdx) === activeIdx;
      el.classList.toggle('is-running', match);
      let pill = el.querySelector('.rb-run-pill');
      if (match && !pill) {
        el.querySelector('.rb-block-head')?.insertAdjacentHTML('beforeend', '<span class="rb-run-pill">● ÇALIŞIYOR</span>');
      } else if (!match && pill) {
        pill.remove();
      }
    });
  }
}

function rbRunLocalCode(bench, caseIndex = 0) {
  if (!bench) return;
  const { mission, draft } = bench;
  const targetCase = (mission.cases || [])[caseIndex] || mission.cases?.[0];
  if (!targetCase) return;
  const frames = rbSimulateLocal(mission, draft, targetCase.frames.map(f => f.inputs));
  const results = rbEvaluateCasesLocal(mission, draft);
  const allOk = results.every(r => r.passed);
  rbSerialAppend(null, `[YEREL ÇALIŞTIRMA] ${targetCase.name} (${allOk ? 'tüm senaryolar geçiyor' : 'bazı senaryolarda fark var'})`);
  bench.tone = allOk ? 'good' : '';
  bench.status = allOk
    ? `▶ Kodun "${targetCase.name}" senaryosunda çalıştırılıyor! Tüm testlerden geçiyor — kaydetmek için "Devreyi test et" düğmesine bas.`
    : `▶ Kodun "${targetCase.name}" senaryosunda çalıştırılıyor. Senaryo rozetlerini ve adım izleyiciyi kontrol et.`;
  rbPlayFrames(frames);
  rbRefresh();
}
