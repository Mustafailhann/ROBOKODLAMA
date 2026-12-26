/* Kahoot-style Live Classroom Quiz & Solo Practice Arena. */
let quizState = null;

const QUIZ_SHAPES = ['▲', '◆', '●', '■'];
const QUIZ_COLORS = ['red', 'blue', 'amber', 'green'];
const QUIZ_LETTERS = ['A', 'B', 'C', 'D'];

function leaveQuiz() {
  if (!quizState) return;
  clearInterval(quizState.pollTimer);
  clearInterval(quizState.tickTimer);
  quizState = null;
}

function formatCode(code) {
  const s = String(code || '');
  return s.length === 6 ? s.slice(0, 3) + ' ' + s.slice(3) : s;
}

/* ==================== STUDENT VIEW ==================== */
async function showQuiz() {
  leaveQuiz();
  const session = csrfToken;
  const data = await api('quiz');
  if (page !== 'quiz' || csrfToken !== session) return;
  quizState = {
    mode: 'home',
    categories: data.categories || [],
    tests: data.tests || [],
    stats: data.stats || {games: 0, podiums: 0, bestScore: 0, bestPct: 0, totalCorrect: 0},
    activeCode: data.activeCode || null,
    room: null,
    solo: null,
    pollTimer: 0,
    tickTimer: 0
  };
  renderQuizHome();
}

function renderQuizHome(errorMsg = '') {
  const st = quizState;
  if (!st) return;
  clearInterval(st.pollTimer);
  clearInterval(st.tickTimer);
  st.mode = 'home';
  const s = st.stats;
  app.innerHTML = `<div class="quiz-shell">
    <section class="qz-hero">
      <div class="qz-hero-copy">
        <p class="qz-kicker">ROBOLAB · BİLGİ YARIŞMASI</p>
        <h1>Canlı Sınıf Yarışması</h1>
        <p>Öğretmeninin tahtada paylaştığı <b>6 haneli sınıf kodunu</b> gir ve arkadaşlarınla canlı yarış!</p>
        <form id="qzJoinForm" class="qz-join-form">
          <input name="code" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="Örn: 482 917" aria-label="6 haneli sınıf kodu" required>
          <button type="submit" class="qz-btn-mint">Sınıfa Katıl →</button>
        </form>
        ${errorMsg ? `<p class="qz-error" role="alert">${esc(errorMsg)}</p>` : ''}
        ${st.activeCode ? `<button type="button" id="qzResumeRoom" class="qz-btn-ghost">Aktif odana geri dön (${formatCode(st.activeCode)}) →</button>` : ''}
      </div>
      <div class="qz-stats-card">
        <p class="qz-kicker">SENİN İSTATİSTİKLERİN</p>
        <div class="qz-stat-grid">
          <div><b>${s.games}</b><span>Yarışma</span></div>
          <div><b>${s.podiums}</b><span>Podyum</span></div>
          <div><b>${s.bestScore}</b><span>En iyi puan</span></div>
          <div><b>%${s.bestPct}</b><span>En iyi oran</span></div>
        </div>
      </div>
    </section>

    <section class="qz-section">
      <div class="qz-section-head">
        <div>
          <h2>Hazır Testler (4 × 15 Soru)</h2>
          <p>Her biri 15 özgün sorudan oluşan 4 seviye testi — şıklar her denemede otomatik karışır!</p>
        </div>
      </div>
      <div class="qz-test-grid">
        ${(st.tests || []).map(t => `<button type="button" class="qz-test-card" data-qztest="${esc(t.id)}">
          <div class="qz-test-top"><span class="qz-cat-icon" aria-hidden="true">${t.icon}</span><span class="qz-pill">${t.count} soru</span></div>
          <b>${esc(t.name)}</b>
          <small>${esc(t.subtitle)}</small>
        </button>`).join('')}
      </div>
    </section>

    <section class="qz-section">
      <div class="qz-section-head">
        <div>
          <h2>Konu Bazlı Hızlı Yarışma</h2>
          <p>İstediğin kategoriden karışık sorularla süreye karşı rekor kır!</p>
        </div>
      </div>
      <div class="qz-cat-grid">
        <button type="button" class="qz-cat-card qz-cat-featured" data-qzcat="algoritma" data-qzcount="20">
          <span class="qz-cat-icon" aria-hidden="true">🏆</span>
          <b>20 Soruluk Algoritma Yarışması</b>
          <small>Sadece algoritma, mantık & dikkat · 20 soru</small>
        </button>
        ${st.categories.map(c => `<button type="button" class="qz-cat-card" data-qzcat="${esc(c.id)}" ${c.count === 0 ? 'disabled' : ''}>
          <span class="qz-cat-icon" aria-hidden="true">${c.icon}</span>
          <b>${esc(c.name)}</b>
          <small>${c.count > 0 ? `${c.count} soru` : 'Öğretmen soru ekledikçe açılır'}</small>
        </button>`).join('')}
      </div>
    </section>
  </div>`;

  $('#qzJoinForm').onsubmit = run(async e => {
    e.preventDefault();
    const raw = new FormData(e.target).get('code');
    await joinQuizRoom(raw);
  });
  if ($('#qzResumeRoom')) {
    $('#qzResumeRoom').onclick = run(() => joinQuizRoom(st.activeCode));
  }
  app.querySelectorAll('[data-qztest]').forEach(btn => {
    btn.onclick = run(() => startSoloTest(btn.dataset.qztest));
  });
  app.querySelectorAll('[data-qzcat]').forEach(btn => {
    btn.onclick = run(() => startSoloQuiz(btn.dataset.qzcat, Number(btn.dataset.qzcount || 8)));
  });
}

async function joinQuizRoom(code) {
  const st = quizState;
  if (!st) return;
  try {
    const res = await api('quiz', {action: 'join', code: String(code || '')});
    if (quizState !== st) return;
    st.mode = 'live';
    st.room = res.room;
    st.activeCode = res.room.code;
    renderStudentRoom();
    startStudentPolling();
  } catch (err) {
    renderQuizHome(err.message);
  }
}

function startStudentPolling() {
  const st = quizState;
  clearInterval(st.pollTimer);
  clearInterval(st.tickTimer);
  st.pollTimer = setInterval(async () => {
    if (quizState !== st || st.mode !== 'live' || !st.room) return;
    try {
      const res = await api('quiz/room/' + st.room.code);
      if (quizState !== st || st.mode !== 'live') return;
      if (!res.room || res.closed) {
        toast('Yarışma odası kapatıldı.');
        await showQuiz();
        return;
      }
      const prevPhase = st.room.phase;
      const prevQ = st.room.qIndex;
      const prevKey = JSON.stringify([prevPhase, prevQ, st.room.playerCount, st.room.answeredCount, st.room.me?.answered, st.room.me?.score]);
      st.room = res.room;
      const nextKey = JSON.stringify([res.room.phase, res.room.qIndex, res.room.playerCount, res.room.answeredCount, res.room.me?.answered, res.room.me?.score]);
      if (prevPhase !== 'podium' && res.room.phase === 'podium') {
        playCitySound([523, 659, 784, 1046]);
      } else if (prevPhase !== 'reveal' && res.room.phase === 'reveal' && res.room.me?.isCorrect) {
        playCitySound([587, 880]);
      }
      if (prevKey !== nextKey) renderStudentRoom();
      else updateLiveTimerEl(res.room.remaining, res.room.question?.seconds || 20);
    } catch (_) { /* retry next tick */ }
  }, 1200);
}

function updateLiveTimerEl(remaining, total) {
  const num = $('#qzTimerNum'), bar = $('#qzTimerFill');
  if (num) num.textContent = remaining + ' sn';
  if (bar) bar.style.width = Math.max(0, Math.min(100, (remaining / Math.max(1, total)) * 100)) + '%';
}

function renderStudentRoom() {
  const st = quizState;
  const r = st?.room;
  if (!r) return;
  const me = r.me || {};

  if (r.phase === 'lobby') {
    app.innerHTML = `<div class="quiz-shell qz-live-wrap">
      <div class="qz-topbar">
        <div><span class="qz-pill">Sınıf Kodu: <b>${formatCode(r.code)}</b></span> <b>${esc(r.title)}</b></div>
        <button type="button" id="qzLeave" class="qz-btn-outline">Odadan çık</button>
      </div>
      <section class="qz-lobby-card">
        <p class="qz-kicker">BEKLEME SALONU</p>
        <h1>Odaya katıldın! 🎉</h1>
        <p>Öğretmenin yarışmayı başlattığında ilk soru otomatik açılacak.</p>
        <div class="qz-count-badge">${r.playerCount} öğrenci hazır</div>
        <div class="qz-player-chips">
          ${r.leaderboard.map(p => `<span class="qz-player-chip" style="--p:${esc(p.paint)}"><i></i>${esc(p.name)}</span>`).join('')}
        </div>
      </section>
    </div>`;
    $('#qzLeave').onclick = run(() => showQuiz());
    return;
  }

  if (r.phase === 'question' && r.question) {
    const q = r.question;
    app.innerHTML = `<div class="quiz-shell qz-live-wrap">
      <div class="qz-topbar">
        <span class="qz-pill">Soru ${q.index + 1} / ${q.total}</span>
        <span class="qz-score-pill">⭐ ${me.score} puan ${me.streak >= 2 ? `· 🔥 ${me.streak}x` : ''}</span>
        <span class="qz-timer-pill" id="qzTimerNum">${r.remaining} sn</span>
      </div>
      <div class="qz-timer-track"><div class="qz-timer-fill" id="qzTimerFill" style="width:${Math.min(100, (r.remaining / q.seconds) * 100)}%"></div></div>
      <section class="qz-question-box">
        <h2>${esc(q.prompt)}</h2>
      </section>
      ${me.answered ? `<section class="qz-waiting-box">
        <div class="qz-check">✓</div>
        <h3>Cevabın gönderildi!</h3>
        <p>Diğer arkadaşların cevaplayınca sonuç ve sıralama görünecek… (${r.answeredCount}/${r.playerCount})</p>
      </section>` : `<div class="qz-options-grid">
        ${q.options.map((opt, i) => `<button type="button" class="qz-opt qz-opt-${QUIZ_COLORS[i]}" data-qzans="${i}">
          <span class="qz-opt-shape" aria-hidden="true">${QUIZ_SHAPES[i]}</span>
          <span class="qz-opt-text">${esc(opt)}</span>
        </button>`).join('')}
      </div>`}
    </div>`;
    app.querySelectorAll('[data-qzans]').forEach(btn => {
      btn.onclick = run(async () => {
        const choice = Number(btn.dataset.qzans);
        app.querySelectorAll('[data-qzans]').forEach(b => b.disabled = true);
        const res = await api('quiz', {action: 'answer', code: r.code, choice});
        if (quizState === st && res.room) {
          st.room = res.room;
          playCitySound([520]);
          renderStudentRoom();
        }
      });
    });
    return;
  }

  if (r.phase === 'reveal' && r.question) {
    const q = r.question;
    const verdict = !me.answered
      ? {cls: 'miss', title: 'Süre doldu!', sub: 'Bir sonraki soruda hızlanabilirsin.'}
      : me.isCorrect
      ? {cls: 'ok', title: `Doğru! +${me.points} puan`, sub: me.streak >= 2 ? `🔥 ${me.streak}x doğru serisi!` : 'Harika gidiyorsun!'}
      : {cls: 'bad', title: 'Yanlış cevap', sub: `Doğru cevap: ${QUIZ_LETTERS[q.answer]}) ${q.options[q.answer]}`};
    app.innerHTML = `<div class="quiz-shell qz-live-wrap">
      <div class="qz-topbar">
        <span class="qz-pill">Soru ${q.index + 1} / ${q.total} · Sonuç</span>
        <span class="qz-score-pill">⭐ ${me.score} puan · #${me.rank || '-'} sıra</span>
      </div>
      <section class="qz-verdict qz-verdict-${verdict.cls}">
        <h2>${esc(verdict.title)}</h2>
        <p>${esc(verdict.sub)}</p>
        ${q.explanation ? `<small>💡 ${esc(q.explanation)}</small>` : ''}
      </section>
      ${renderDistributionBars(q, r.counts)}
      ${renderLeaderboardCard(r.leaderboard.slice(0, 5), 'İlk 5 Liderlik Tablosu')}
      <p class="qz-wait-note">Öğretmenin sonraki soruya geçmesi bekleniyor…</p>
    </div>`;
    return;
  }

  if (r.phase === 'podium') {
    app.innerHTML = `<div class="quiz-shell qz-live-wrap">
      <section class="qz-podium-hero">
        <p class="qz-kicker">YARIŞMA TAMAMLANDI</p>
        <h1>🏆 ${esc(r.title)} · Podyum</h1>
        <p>Sıran: <b>#${me.rank || '-'}</b> · Puanın: <b>${me.score}</b> · Doğru: <b>${me.correct}/${r.total}</b></p>
      </section>
      ${renderPodium(r.leaderboard)}
      ${renderLeaderboardCard(r.leaderboard, 'Sınıf Sıralaması')}
      <div class="qz-actions-center">
        <button type="button" id="qzBackHome" class="qz-btn-mint">Yarışma ekranına dön</button>
      </div>
    </div>`;
    $('#qzBackHome').onclick = run(() => showQuiz());
  }
}

/* ==================== SOLO PRACTICE MODE ==================== */
async function startSoloTest(testId) {
  const st = quizState;
  if (!st) return;
  const res = await api('quiz', {action: 'solo-start', testId});
  if (quizState !== st) return;
  st.mode = 'solo';
  st.solo = {
    category: testId,
    testId,
    requestedCount: res.questions.length,
    questions: res.questions,
    index: 0,
    score: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    answered: false,
    choice: null,
    lastPoints: 0,
    remaining: res.questions[0].seconds,
    startedAt: Date.now()
  };
  renderSoloQuestion();
  startSoloTimer();
}

async function startSoloQuiz(category, count = 8) {
  const st = quizState;
  if (!st) return;
  const res = await api('quiz', {action: 'solo-start', category, count});
  if (quizState !== st) return;
  st.mode = 'solo';
  st.solo = {
    category,
    requestedCount: count,
    questions: res.questions,
    index: 0,
    score: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    answered: false,
    choice: null,
    lastPoints: 0,
    remaining: res.questions[0].seconds,
    startedAt: Date.now()
  };
  renderSoloQuestion();
  startSoloTimer();
}

function startSoloTimer() {
  const st = quizState;
  clearInterval(st.tickTimer);
  st.tickTimer = setInterval(() => {
    if (quizState !== st || st.mode !== 'solo' || !st.solo || st.solo.answered) return;
    const cur = st.solo.questions[st.solo.index];
    const elapsed = (Date.now() - st.solo.startedAt) / 1000;
    const rem = Math.max(0, Math.ceil(cur.seconds - elapsed));
    st.solo.remaining = rem;
    updateLiveTimerEl(rem, cur.seconds);
    if (rem <= 0) {
      answerSolo(-1);
    }
  }, 200);
}

function answerSolo(choice) {
  const st = quizState;
  if (!st?.solo || st.solo.answered) return;
  clearInterval(st.tickTimer);
  const solo = st.solo;
  const cur = solo.questions[solo.index];
  solo.answered = true;
  solo.choice = choice;
  const elapsed = Math.min(cur.seconds, (Date.now() - solo.startedAt) / 1000);
  const ok = choice === cur.answer;
  if (ok) {
    solo.correct++;
    solo.streak++;
    solo.bestStreak = Math.max(solo.bestStreak, solo.streak);
    const ratio = Math.max(0, (cur.seconds - elapsed) / Math.max(1, cur.seconds));
    const pts = 500 + Math.round(500 * ratio) + 100 * Math.min(solo.streak - 1, 3);
    solo.score += pts;
    solo.lastPoints = pts;
    playCitySound([587, 880]);
  } else {
    solo.streak = 0;
    solo.lastPoints = 0;
    playCitySound([260]);
  }
  renderSoloQuestion();
}

function renderSoloQuestion() {
  const st = quizState;
  const solo = st?.solo;
  if (!solo) return;
  const cur = solo.questions[solo.index];
  const isLast = solo.index + 1 >= solo.questions.length;

  app.innerHTML = `<div class="quiz-shell qz-live-wrap">
    <div class="qz-topbar">
      <button type="button" id="qzSoloExit" class="qz-btn-outline">← Çık</button>
      <span class="qz-pill">Soru ${solo.index + 1} / ${solo.questions.length}</span>
      <span class="qz-score-pill">⭐ ${solo.score} puan ${solo.streak >= 2 ? `· 🔥 ${solo.streak}x` : ''}</span>
      <span class="qz-timer-pill" id="qzTimerNum">${solo.remaining} sn</span>
    </div>
    <div class="qz-timer-track"><div class="qz-timer-fill" id="qzTimerFill" style="width:${Math.min(100, (solo.remaining / cur.seconds) * 100)}%"></div></div>
    <section class="qz-question-box">
      <h2>${esc(cur.prompt)}</h2>
    </section>
    <div class="qz-options-grid">
      ${cur.options.map((opt, i) => {
        let extra = '';
        if (solo.answered) {
          if (i === cur.answer) extra = ' is-correct';
          else if (i === solo.choice) extra = ' is-wrong';
          else extra = ' is-dim';
        }
        return `<button type="button" class="qz-opt qz-opt-${QUIZ_COLORS[i]}${extra}" data-qzsolo="${i}" ${solo.answered ? 'disabled' : ''}>
          <span class="qz-opt-shape" aria-hidden="true">${QUIZ_SHAPES[i]}</span>
          <span class="qz-opt-text">${esc(opt)}</span>
        </button>`;
      }).join('')}
    </div>
    ${solo.answered ? `<section class="qz-verdict qz-verdict-${solo.choice === cur.answer ? 'ok' : solo.choice === -1 ? 'miss' : 'bad'}">
      <h3>${solo.choice === cur.answer ? `Doğru! +${solo.lastPoints} puan` : solo.choice === -1 ? 'Süre doldu!' : 'Yanlış cevap'}</h3>
      ${cur.explanation ? `<p>💡 ${esc(cur.explanation)}</p>` : ''}
      <button type="button" id="qzSoloNext" class="qz-btn-mint">${isLast ? 'Sonucu Gör 🏆' : 'Sonraki Soru →'}</button>
    </section>` : ''}
  </div>`;

  $('#qzSoloExit').onclick = run(() => showQuiz());
  app.querySelectorAll('[data-qzsolo]').forEach(btn => {
    btn.onclick = () => answerSolo(Number(btn.dataset.qzsolo));
  });
  if ($('#qzSoloNext')) {
    $('#qzSoloNext').onclick = run(async () => {
      if (isLast) {
        await finishSoloQuiz();
      } else {
        solo.index++;
        solo.answered = false;
        solo.choice = null;
        solo.remaining = solo.questions[solo.index].seconds;
        solo.startedAt = Date.now();
        renderSoloQuestion();
        startSoloTimer();
      }
    });
  }
}

async function finishSoloQuiz() {
  const st = quizState;
  const solo = st?.solo;
  if (!solo) return;
  const res = await api('quiz', {
    action: 'solo-finish',
    score: solo.score,
    correct: solo.correct,
    total: solo.questions.length
  });
  if (quizState !== st) return;
  st.stats = res.stats;
  playCitySound([523, 659, 784, 1046]);
  const pct = res.pct;
  const medal = pct >= 80 ? '🏆 Bilgi Şampiyonu Performansı!' : pct >= 50 ? '⭐ Güzel İlerleme!' : '💡 Tekrar Deneyip Gelişebilirsin!';
  app.innerHTML = `<div class="quiz-shell qz-live-wrap">
    <section class="qz-podium-hero">
      <p class="qz-kicker">HIZLI YARIŞMA TAMAMLANDI</p>
      <h1>${medal}</h1>
      <div class="qz-final-stats">
        <div><b>${solo.score}</b><span>Toplam Puan</span></div>
        <div><b>${solo.correct} / ${solo.questions.length}</b><span>Doğru</span></div>
        <div><b>%${pct}</b><span>Başarı</span></div>
        <div><b>${solo.bestStreak}x</b><span>En Uzun Seri</span></div>
      </div>
      <p>${pct >= 80 ? 'Mucitler Şehri’nde Bilgi Şampiyonu rozetin açıldı!' : 'Yarışma tamamlandı! Mucitler Şehri’nde Bilgi Kaşifi rozetin hazır.'}</p>
      <div class="qz-actions-center">
        <button type="button" id="qzAgain" class="qz-btn-mint">Aynı konuda tekrar oyna</button>
        <button type="button" id="qzHome" class="qz-btn-ghost">Yarışma ana ekranı</button>
      </div>
    </section>
  </div>`;
  $('#qzAgain').onclick = run(() => solo.testId ? startSoloTest(solo.testId) : startSoloQuiz(solo.category, solo.requestedCount || 8));
  $('#qzHome').onclick = run(() => showQuiz());
}

/* ==================== SHARED CHARTS & PODIUM ==================== */
function renderDistributionBars(q, counts) {
  if (!counts) return '';
  const maxVal = Math.max(1, ...counts);
  return `<div class="qz-bars">
    ${q.options.map((opt, i) => {
      const h = Math.round((counts[i] / maxVal) * 100);
      const isRight = i === q.answer;
      return `<div class="qz-bar-col${isRight ? ' right' : ''}">
        <span class="qz-bar-count">${counts[i]}</span>
        <div class="qz-bar-track"><div class="qz-bar-fill qz-opt-${QUIZ_COLORS[i]}" style="height:${Math.max(10, h)}%"></div></div>
        <span class="qz-bar-label">${QUIZ_SHAPES[i]} ${isRight ? '✓' : ''}</span>
      </div>`;
    }).join('')}
  </div>`;
}

function renderLeaderboardCard(players, heading) {
  return `<section class="qz-board">
    <h3>${esc(heading)}</h3>
    ${players.length ? `<ol class="qz-rank-list">
      ${players.map((p, i) => `<li>
        <span class="qz-rank-num">${i + 1}</span>
        <span class="qz-rank-name">${esc(p.name)} <small>${esc(p.classroom)}</small></span>
        <span class="qz-rank-score">${p.score} puan</span>
      </li>`).join('')}
    </ol>` : '<p class="qz-muted">Henüz katılımcı yok.</p>'}
  </section>`;
}

function renderPodium(players) {
  const top = [players[1], players[0], players[2]];
  const medals = ['🥈 2.', '🥇 1.', '🥉 3.'];
  const heights = ['second', 'first', 'third'];
  return `<div class="qz-podium">
    ${top.map((p, idx) => p ? `<div class="qz-podium-step qz-step-${heights[idx]}">
      <div class="qz-podium-medal">${medals[idx]}</div>
      <b>${esc(p.name)}</b>
      <small>${p.score} puan</small>
      <div class="qz-podium-block"></div>
    </div>` : '').join('')}
  </div>`;
}

/* ==================== TEACHER HOST & QUESTION BANK ==================== */
async function openTeacherQuiz(tab = 'live') {
  leaveQuiz();
  const data = await api('quiz');
  if (role !== 'teacher') return;
  quizState = {
    mode: 'teacher',
    tab,
    categories: data.categories || [],
    tests: data.tests || [],
    customQuestions: data.customQuestions || [],
    room: data.room || null,
    pollTimer: 0,
    tickTimer: 0
  };
  renderTeacherQuiz();
  if (quizState.room && quizState.tab === 'live') startTeacherPolling();
}

function startTeacherPolling() {
  const st = quizState;
  clearInterval(st.pollTimer);
  st.pollTimer = setInterval(async () => {
    if (quizState !== st || st.mode !== 'teacher' || !st.room || st.tab !== 'live') return;
    try {
      const res = await api('quiz/room/' + st.room.code);
      if (quizState !== st || !res.room) return;
      const prevKey = JSON.stringify([st.room.phase, st.room.qIndex, st.room.playerCount, st.room.answeredCount]);
      st.room = res.room;
      const nextKey = JSON.stringify([res.room.phase, res.room.qIndex, res.room.playerCount, res.room.answeredCount]);
      if (prevKey !== nextKey) renderTeacherQuiz();
      else updateLiveTimerEl(res.room.remaining, res.room.question?.seconds || 20);
    } catch (_) { /* ignore transient network blip */ }
  }, 1200);
}

function renderTeacherQuiz() {
  const st = quizState;
  if (!st || st.mode !== 'teacher') return;
  app.innerHTML = `<div class="quiz-shell qz-teacher-shell">
    <div class="qz-topbar">
      <div><b>🏆 Bilgi Yarışması · Öğretmen Kontrolü</b></div>
      <div class="qz-teacher-tabs">
        <button type="button" id="qzTabLive" class="${st.tab === 'live' ? 'qz-btn-mint' : 'qz-btn-outline'}">Canlı Yarışma (Tahta)</button>
        <button type="button" id="qzTabBank" class="${st.tab === 'bank' ? 'qz-btn-mint' : 'qz-btn-outline'}">Soru Bankam (${st.customQuestions.length})</button>
        <button type="button" id="qzTeacherBack" class="qz-btn-outline">← Öğretmen Paneli</button>
      </div>
    </div>
    <div id="qzTeacherBody"></div>
  </div>`;
  $('#qzTabLive').onclick = () => { st.tab = 'live'; renderTeacherQuiz(); if (st.room) startTeacherPolling(); };
  $('#qzTabBank').onclick = () => { clearInterval(st.pollTimer); st.tab = 'bank'; renderTeacherQuiz(); };
  $('#qzTeacherBack').onclick = run(() => { leaveQuiz(); return admin(); });

  if (st.tab === 'bank') renderTeacherBank($('#qzTeacherBody'));
  else renderTeacherLive($('#qzTeacherBody'));
}

function renderTeacherLive(container) {
  const st = quizState;
  const r = st.room;
  if (!r) {
    container.innerHTML = `<section class="qz-setup-card">
      <p class="qz-kicker">AKILLI TAHTA · KAHOOT MODU</p>
      <h1>Yeni Canlı Sınıf Yarışması Başlat</h1>
      <p>Konuyu ve soru sayısını seç; sistem öğrencilerin giriş yapması için 6 haneli sınıf kodu üretsin.</p>
      <form id="qzCreateRoom" class="qz-form-grid">
        <label>Kategori
          <select name="category">
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${c.count === 0 ? 'disabled' : ''}>${c.icon} ${esc(c.name)} (${c.count} soru)</option>`).join('')}
          </select>
        </label>
        <label>Soru sayısı
          <select name="count">
            <option value="5">5 soru (Hızlı)</option>
            <option value="8" selected>8 soru (Standart)</option>
            <option value="10">10 soru</option>
            <option value="15">15 soru</option>
            <option value="20">20 soru (Tam Maraton)</option>
          </select>
        </label>
        <label class="qz-wide">Yarışma başlığı (isteğe bağlı)
          <input name="title" maxlength="70" placeholder="Örn: 6-A Robotik & Algoritma Yarışması">
        </label>
        <button type="submit" class="qz-btn-mint qz-wide">6 Haneli Sınıf Kodu Oluştur →</button>
        <button type="button" id="qzQuickAlg20" class="qz-btn-outline qz-wide">🧩 Tek Tıkla 20 Soruluk Algoritma Yarışması Başlat</button>
      </form>
      <div class="qz-host-tests">
        <h3>Hazır 15 Soruluk Testlerden Canlı Oda Aç</h3>
        <div class="qz-test-grid">
          ${(st.tests || []).map(t => `<button type="button" class="qz-test-card" data-qzhosttest="${esc(t.id)}">
            <div class="qz-test-top"><span class="qz-cat-icon" aria-hidden="true">${t.icon}</span><span class="qz-pill">${t.count} soru</span></div>
            <b>${esc(t.name)}</b>
            <small>${esc(t.subtitle)}</small>
          </button>`).join('')}
        </div>
      </div>
    </section>`;
    $('#qzCreateRoom').onsubmit = run(async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const res = await api('quiz', {action: 'create-room', category: fd.category, count: Number(fd.count), title: fd.title});
      st.room = res.room;
      renderTeacherQuiz();
      startTeacherPolling();
    });
    $('#qzQuickAlg20').onclick = run(async () => {
      const res = await api('quiz', {action: 'create-room', category: 'algoritma', count: 20, title: '20 Soruluk Algoritma Yarışması'});
      st.room = res.room;
      renderTeacherQuiz();
      startTeacherPolling();
    });
    container.querySelectorAll('[data-qzhosttest]').forEach(btn => {
      btn.onclick = run(async () => {
        const res = await api('quiz', {action: 'create-room', testId: btn.dataset.qzhosttest});
        st.room = res.room;
        renderTeacherQuiz();
        startTeacherPolling();
      });
    });
    return;
  }

  const sendRoom = async action => {
    const res = await api('quiz', {action, code: r.code});
    st.room = res.room;
    if (!st.room) clearInterval(st.pollTimer);
    renderTeacherQuiz();
  };

  if (r.phase === 'lobby') {
    container.innerHTML = `<section class="qz-host-lobby">
      <p class="qz-kicker">ÖĞRENCİLER YARIŞMA SEKMESİNDEN BU KODU GİRSİN</p>
      <div class="qz-big-code" aria-label="Sınıf kodu">${formatCode(r.code)}</div>
      <h2>${esc(r.title)} · ${r.total} soru</h2>
      <div class="qz-count-badge">${r.playerCount} öğrenci odaya katıldı</div>
      <div class="qz-player-chips">
        ${r.leaderboard.map(p => `<span class="qz-player-chip" style="--p:${esc(p.paint)}"><i></i>${esc(p.name)} <small>${esc(p.classroom)}</small></span>`).join('') || '<p class="qz-muted">Öğrenciler katıldıkça burada canlı görünecek…</p>'}
      </div>
      <div class="qz-actions-center">
        <button type="button" id="qzStartGame" class="qz-btn-mint" ${r.playerCount === 0 ? '' : ''}>Yarışmayı Başlat ▶</button>
        <button type="button" id="qzCloseRoom" class="qz-btn-outline">Odayı Kapat</button>
      </div>
    </section>`;
    $('#qzStartGame').onclick = run(() => sendRoom('start-room'));
    $('#qzCloseRoom').onclick = run(() => { if (confirm('Yarışma odası kapatılsın mı?')) return sendRoom('close-room'); });
    return;
  }

  if (r.phase === 'question' && r.question) {
    const q = r.question;
    container.innerHTML = `<div class="qz-host-stage">
      <div class="qz-topbar">
        <span class="qz-pill">Kod: <b>${formatCode(r.code)}</b> · Soru ${q.index + 1} / ${q.total}</span>
        <span class="qz-score-pill">Cevaplayan: <b>${r.answeredCount} / ${r.playerCount}</b></span>
        <span class="qz-timer-pill" id="qzTimerNum">${r.remaining} sn</span>
      </div>
      <div class="qz-timer-track"><div class="qz-timer-fill" id="qzTimerFill" style="width:${Math.min(100, (r.remaining / q.seconds) * 100)}%"></div></div>
      <section class="qz-question-box qz-host-q"><h1>${esc(q.prompt)}</h1></section>
      <div class="qz-options-grid qz-host-opts">
        ${q.options.map((opt, i) => `<div class="qz-opt qz-opt-${QUIZ_COLORS[i]}">
          <span class="qz-opt-shape" aria-hidden="true">${QUIZ_SHAPES[i]}</span>
          <span class="qz-opt-text">${esc(opt)}</span>
        </div>`).join('')}
      </div>
      <div class="qz-actions-center">
        <button type="button" id="qzReveal" class="qz-btn-mint">Cevabı ve Sıralamayı Göster →</button>
        <button type="button" id="qzCloseRoom" class="qz-btn-outline">Yarışmayı Bitir</button>
      </div>
    </div>`;
    $('#qzReveal').onclick = run(() => sendRoom('reveal'));
    $('#qzCloseRoom').onclick = run(() => { if (confirm('Yarışma sonlandırılsın mı?')) return sendRoom('close-room'); });
    return;
  }

  if (r.phase === 'reveal' && r.question) {
    const q = r.question;
    const isLast = q.index + 1 >= q.total;
    container.innerHTML = `<div class="qz-host-stage">
      <div class="qz-topbar">
        <span class="qz-pill">Soru ${q.index + 1} / ${q.total} · Doğru Cevap</span>
        <span class="qz-score-pill">Cevaplayan: ${r.answeredCount} / ${r.playerCount}</span>
      </div>
      <section class="qz-verdict qz-verdict-ok">
        <h2>✓ Doğru Cevap: ${QUIZ_SHAPES[q.answer]} ${esc(q.options[q.answer])}</h2>
        ${q.explanation ? `<p>💡 ${esc(q.explanation)}</p>` : ''}
      </section>
      ${renderDistributionBars(q, r.counts)}
      ${renderLeaderboardCard(r.leaderboard.slice(0, 5), 'İlk 5 Liderlik Tablosu')}
      <div class="qz-actions-center">
        <button type="button" id="qzNextQ" class="qz-btn-mint">${isLast ? 'Final Podyumunu Göster 🏆' : 'Sonraki Soru →'}</button>
      </div>
    </div>`;
    $('#qzNextQ').onclick = run(() => sendRoom('next'));
    return;
  }

  if (r.phase === 'podium') {
    container.innerHTML = `<div class="qz-host-stage">
      <section class="qz-podium-hero">
        <p class="qz-kicker">CANLI YARIŞMA SONA ERDİ</p>
        <h1>🏆 ${esc(r.title)} · Şampiyonlar Podyumu</h1>
      </section>
      ${renderPodium(r.leaderboard)}
      ${renderLeaderboardCard(r.leaderboard, 'Tüm Sınıf Sıralaması')}
      <div class="qz-actions-center">
        <button type="button" id="qzNewGame" class="qz-btn-mint">Yeni Yarışma Başlat</button>
      </div>
    </div>`;
    $('#qzNewGame').onclick = run(() => sendRoom('close-room'));
  }
}

function renderTeacherBank(container) {
  const st = quizState;
  const selectableCats = st.categories.filter(c => c.id !== 'all');
  container.innerHTML = `<div class="qz-bank-grid">
    <section class="qz-setup-card">
      <h2>Yeni Soru Ekle</h2>
      <p>Eklediğiniz sorular hem <b>Öğretmen Soruları</b> kategorisinde hem de seçtiğiniz konu başlığında anında kullanılabilir.</p>
      <form id="qzAddQ" class="qz-form-grid">
        <label>Kategori
          <select name="category">
            ${selectableCats.map(c => `<option value="${esc(c.id)}" ${c.id === 'custom' ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}
          </select>
        </label>
        <label>Süre (saniye)
          <select name="seconds">
            <option value="10">10 saniye</option>
            <option value="15">15 saniye</option>
            <option value="20" selected>20 saniye</option>
            <option value="30">30 saniye</option>
          </select>
        </label>
        <label class="qz-wide">Soru metni
          <textarea name="prompt" required minlength="6" maxlength="260" rows="2" placeholder="Örn: Arduino Uno’da hangi pin analog giriş okur?"></textarea>
        </label>
        <label>▲ A şıkkı<input name="opt0" required maxlength="140"></label>
        <label>◆ B şıkkı<input name="opt1" required maxlength="140"></label>
        <label>● C şıkkı<input name="opt2" required maxlength="140"></label>
        <label>■ D şıkkı<input name="opt3" required maxlength="140"></label>
        <label>Doğru şık
          <select name="answer">
            <option value="0">▲ A şıkkı</option>
            <option value="1">◆ B şıkkı</option>
            <option value="2">● C şıkkı</option>
            <option value="3">■ D şıkkı</option>
          </select>
        </label>
        <label>Kısa açıklama (isteğe bağlı)
          <input name="explanation" maxlength="240" placeholder="Doğru cevabın kısa açıklaması">
        </label>
        <button type="submit" class="qz-btn-mint qz-wide">+ Soruyu Kaydet</button>
      </form>
    </section>

    <section class="qz-setup-card">
      <h2>Eklediğiniz Sorular (${st.customQuestions.length})</h2>
      <div class="qz-custom-list">
        ${st.customQuestions.map(q => `<article class="qz-custom-item">
          <div class="qz-custom-head">
            <span class="qz-pill">${esc(q.category)} · ${q.seconds} sn</span>
            <button type="button" class="qz-btn-del" data-qzdel="${esc(q.id)}">Sil</button>
          </div>
          <b>${esc(q.prompt)}</b>
          <ul>${q.options.map((o, i) => `<li class="${i === q.answer ? 'correct' : ''}">${QUIZ_LETTERS[i]}) ${esc(o)} ${i === q.answer ? '✓' : ''}</li>`).join('')}</ul>
        </article>`).join('') || '<p class="qz-muted">Henüz özel soru eklemediniz. Soldaki formdan ekleyebilirsiniz.</p>'}
      </div>
    </section>
  </div>`;

  $('#qzAddQ').onsubmit = run(async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const res = await api('quiz', {
      action: 'add-question',
      category: fd.category,
      seconds: Number(fd.seconds),
      prompt: fd.prompt,
      options: [fd.opt0, fd.opt1, fd.opt2, fd.opt3],
      answer: Number(fd.answer),
      explanation: fd.explanation
    });
    st.customQuestions = res.customQuestions;
    st.categories = res.categories;
    toast('Soru bankanıza eklendi!');
    renderTeacherQuiz();
  });

  container.querySelectorAll('[data-qzdel]').forEach(btn => {
    btn.onclick = run(async () => {
      if (!confirm('Bu soru silinsin mi?')) return;
      const res = await api('quiz', {action: 'delete-question', id: btn.dataset.qzdel});
      st.customQuestions = res.customQuestions;
      st.categories = res.categories;
      toast('Soru silindi.');
      renderTeacherQuiz();
    });
  });
}
