/* =====================================================
   لعبة الأمان على الإنترنت — نسخة مطورة
   المستويات والأسئلة في questions.js
   ===================================================== */

/* ---------- الإعدادات ---------- */
const CONFIG = {
  BASE_POINTS: 10,
  MAX_TIME_BONUS: 5,
  STREAK_BONUS: 2,
  MAX_STREAK_BONUS: 10,
  SCAN_COST: 3,          // خصم استخدام الكشّاف لو جاوبت صح
  SCANS: 2,              // عدد مرات الكشّاف في الجولة
  FREEZES: 1,            // عدد مرات تجميد الوقت
  FREEZE_SECONDS: 8,
  UNLOCK_PERCENT: 60,
  UNLOCK_ALL: false,     // true = افتح كل المستويات للتجربة
  TYPE_SPEED: 14         // سرعة كتابة الموقف (ملي ثانية للحرف)
};

const LEVELS = [
  { name: "مبتدئ",         sub: "أساسيات الأمان",              icon: "🌱", color: "#2ee59d", lives: 4, time: 25, size: 8,  mult: 1,   pool: POOL_BEGINNER },
  { name: "متوسط",         sub: "الاحتيال والخداع",            icon: "🎣", color: "#4fc3f7", lives: 3, time: 22, size: 8,  mult: 1.5, pool: POOL_INTERMEDIATE },
  { name: "متقدم",         sub: "البرمجيات الخبيثة والشبكات",  icon: "🦠", color: "#ffd166", lives: 3, time: 20, size: 8,  mult: 2,   pool: POOL_ADVANCED },
  { name: "خبير",          sub: "هجمات متطورة",                icon: "🕵️", color: "#ff9f43", lives: 3, time: 18, size: 8,  mult: 2.5, pool: POOL_EXPERT },
  { name: "مواجهة الهاكر", sub: "المعركة الأخيرة",             icon: "👾", color: "#ff4d6d", lives: 3, time: 15, size: 12, mult: 3,
    pool: [...POOL_BOSS, ...POOL_ADVANCED, ...POOL_EXPERT], boss: true }
];

const RANKS = [
  { min: 0,  name: "مستجد 🌱" },
  { min: 3,  name: "متيقظ 👀" },
  { min: 6,  name: "حارس 🛡️" },
  { min: 10, name: "خبير أمن 🔐" },
  { min: 14, name: "هاكر أخلاقي 🕶️" }
];

/* ---------- أدوات ---------- */
const $ = id => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- التقدم المحفوظ ---------- */
const STORAGE_KEY = "securitygame_v2";

function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { levels: {}, muted: false }; }
  catch (e) { return { levels: {}, muted: false }; }
}
function saveProgress() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (e) {}
}
let progress = loadProgress();

const levelData = id => progress.levels[id] || { best: 0, stars: 0, completed: false };
const isUnlocked = id => CONFIG.UNLOCK_ALL || id === 0 || levelData(id - 1).completed;

function totals() {
  let stars = 0, total = 0;
  LEVELS.forEach((_, i) => { stars += levelData(i).stars; total += levelData(i).best; });
  return { stars, total };
}
function rankFor(stars) {
  return [...RANKS].reverse().find(r => stars >= r.min).name;
}

/* ---------- الصوت ---------- */
let audioCtx = null;
function tone(freq, dur, type = "sine", delay = 0, vol = 0.1) {
  if (progress.muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0); osc.stop(t0 + dur);
  } catch (e) {}
}
const sfx = {
  click:   () => tone(500, 0.05, "triangle", 0, 0.05),
  correct: () => { tone(660, 0.12); tone(880, 0.2, "sine", 0.1); },
  wrong:   () => { tone(200, 0.3, "sawtooth", 0, 0.07); tone(150, 0.3, "sawtooth", 0.12, 0.06); },
  tick:    () => tone(1000, 0.04, "square", 0, 0.03),
  heart:   () => tone(120, 0.4, "sine", 0, 0.12),
  freeze:  () => { tone(1200, 0.15, "sine"); tone(1600, 0.2, "sine", 0.1); },
  scan:    () => tone(900, 0.12, "triangle"),
  type:    () => tone(1400 + Math.random() * 300, 0.015, "square", 0, 0.012),
  win:     () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "triangle", i * 0.12)),
  lose:    () => [400, 300, 200, 120].forEach((f, i) => tone(f, 0.3, "sawtooth", i * 0.16, 0.07)),
  level:   () => [392, 523, 659].forEach((f, i) => tone(f, 0.18, "triangle", i * 0.09))
};
const updateSoundIcon = () => { $("sound-btn").textContent = progress.muted ? "🔇" : "🔊"; };

/* ---------- الخلفية المتحركة (Matrix) ---------- */
(function matrixBackground() {
  const canvas = $("bg");
  const ctx = canvas.getContext("2d");
  const chars = "01{}<>/;#$%&*+=ABCDEF";
  let w, h, cols, drops;

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    cols = Math.ceil(w / 22);
    drops = Array.from({ length: cols }, () => Math.random() * -50);
  }
  resize();
  window.addEventListener("resize", resize);

  if (reduceMotion) return;

  let last = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (t - last < 70) return;   // ~14fps كفاية وخفيفة على الجهاز
    last = t;
    ctx.fillStyle = "rgba(6, 10, 20, 0.14)";
    ctx.fillRect(0, 0, w, h);
    ctx.font = "16px monospace";
    for (let i = 0; i < cols; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)];
      ctx.fillStyle = Math.random() > 0.97 ? "#d6fbff" : "rgba(0, 229, 255, 0.55)";
      ctx.fillText(ch, i * 22, drops[i] * 22);
      if (drops[i] * 22 > h && Math.random() > 0.975) drops[i] = 0;
      drops[i] += 0.6;
    }
  }
  requestAnimationFrame(frame);
})();

/* ---------- الشاشات ---------- */
function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({ top: 0 });
}

function goHome() { stopTimer(); renderHome(); showScreen("home-screen"); }
function showLevels() { stopTimer(); renderLevels(); showScreen("levels-screen"); }

function renderHome() {
  const t = totals();
  $("stat-stars").textContent = t.stars;
  $("stat-total").textContent = t.total;
  $("stat-rank").textContent = rankFor(t.stars);
  updateSoundIcon();
}

const starsText = n => "⭐".repeat(n) + "☆".repeat(3 - n);

function renderLevels() {
  const grid = $("levels-grid");
  grid.innerHTML = "";
  LEVELS.forEach((lv, i) => {
    const d = levelData(i);
    const open = isUnlocked(i);
    const card = document.createElement("button");
    card.className = "level-card" + (open ? "" : " locked") + (lv.boss ? " boss" : "");
    card.style.setProperty("--lv", lv.color);
    card.style.animationDelay = i * 80 + "ms";
    card.disabled = !open;

    const ic = document.createElement("span"); ic.className = "lv-icon"; ic.textContent = open ? lv.icon : "🔒";
    const num = document.createElement("small"); num.className = "lv-num"; num.textContent = lv.boss ? "المستوى الأخير" : `المستوى ${i + 1}`;
    const h = document.createElement("h3"); h.textContent = lv.name;
    const sub = document.createElement("p"); sub.textContent = lv.sub;
    const meta = document.createElement("small"); meta.className = "lv-meta";
    meta.textContent = open
      ? (d.best ? `${starsText(d.stars)} • أفضل نتيجة: ${d.best}` : "لسه ماتلعبش")
      : `اجمع ${CONFIG.UNLOCK_PERCENT}% في المستوى السابق`;

    card.append(ic, num, h, sub, meta);
    card.addEventListener("click", () => { sfx.click(); startLevel(i); });
    grid.appendChild(card);
  });
}

/* ---------- حالة الجولة ---------- */
let levelIdx = 0, lv = null;
let qIndex = 0, score = 0, streak = 0, bestStreak = 0;
let lives = 3, maxLives = 3;
let questions = [], results = [];
let answered = false, ready = false, runId = 0;
let scans = 0, freezes = 0, scansUsedThisQ = 0;
let timeLeft = 0, timerId = null, frozen = false, freezeTimeout = null;

/* ---------- لافتة بداية المستوى ---------- */
async function showBanner(level, idx) {
  const b = $("banner");
  $("banner-sub").textContent = level.boss ? "⚠️ تحذير" : `المستوى ${idx + 1}`;
  $("banner-icon").textContent = level.icon;
  $("banner-title").textContent = level.name;
  b.style.setProperty("--lv", level.color);
  b.classList.add("show");
  sfx.level();
  await sleep(reduceMotion ? 600 : 1500);
  b.classList.remove("show");
  await sleep(reduceMotion ? 0 : 300);
}

/* ---------- بدء المستوى ---------- */
async function startLevel(idx) {
  const myRun = ++runId;
  levelIdx = idx;
  lv = LEVELS[idx];
  qIndex = 0; score = 0; streak = 0; bestStreak = 0;
  results = [];
  maxLives = lv.lives; lives = lv.lives;
  scans = CONFIG.SCANS; freezes = CONFIG.FREEZES;

  // اختيار مواقف مختلفة بدون تكرار نفس النص
  const seen = new Set();
  questions = shuffle(lv.pool).filter(q => !seen.has(q.situation) && seen.add(q.situation)).slice(0, lv.size)
    .map(q => ({ ...q, correctText: q.options[0], shuffled: shuffle(q.options) }));

  $("card").style.setProperty("--accent", lv.color);
  $("level-pill").textContent = `${lv.icon} ${lv.name}`;
  $("score").textContent = 0;
  updateStreakUI();
  renderHearts();
  showScreen("game-screen");
  $("scenario").classList.add("hidden-soft");
  $("options").innerHTML = "";
  $("result").textContent = "";
  $("next-btn").classList.add("hidden");

  await showBanner(lv, idx);
  if (myRun !== runId) return;
  loadQuestion();
}

/* ---------- الأرواح ---------- */
function renderHearts() {
  const box = $("hearts");
  box.innerHTML = "";
  for (let i = 0; i < maxLives; i++) {
    const s = document.createElement("span");
    s.className = "heart" + (i >= lives ? " lost" : "");
    s.textContent = "❤️";
    box.appendChild(s);
  }
}
function loseHeart() {
  lives = Math.max(0, lives - 1);
  const hearts = document.querySelectorAll(".heart");
  const h = hearts[lives];
  if (h) h.classList.add("breaking");
  sfx.heart();
  setTimeout(() => { if (h) { h.classList.remove("breaking"); h.classList.add("lost"); } }, 500);
}

function updateStreakUI() {
  const box = $("streak-box");
  $("streak").textContent = streak;
  const show = streak >= 2;
  box.classList.toggle("hidden", !show);
  if (show) { box.classList.remove("pop"); void box.offsetWidth; box.classList.add("pop"); }
}

/* ---------- المؤقت ---------- */
const RING_LEN = 2 * Math.PI * 18;
function stopTimer() {
  if (timerId) { clearInterval(timerId); timerId = null; }
  if (freezeTimeout) { clearTimeout(freezeTimeout); freezeTimeout = null; }
  frozen = false;
  $("timer-text") && $("t-fg").parentElement.parentElement.classList.remove("frozen");
}
function startTimer() {
  stopTimer();
  timeLeft = lv.time;
  renderTimer();
  let lastWhole = Math.ceil(timeLeft);
  timerId = setInterval(() => {
    if (!frozen) timeLeft = Math.max(0, timeLeft - 0.1);
    renderTimer();
    const w = Math.ceil(timeLeft);
    if (!frozen && w !== lastWhole && w <= 5 && w > 0) sfx.tick();
    lastWhole = w;
    if (timeLeft <= 0) onTimeout();
  }, 100);
}
function renderTimer() {
  const fg = $("t-fg");
  fg.style.strokeDasharray = RING_LEN;
  fg.style.strokeDashoffset = RING_LEN * (1 - timeLeft / lv.time);
  const t = fg.parentElement.parentElement;
  t.classList.toggle("danger", timeLeft <= 5 && !frozen);
  $("timer-text").textContent = Math.ceil(timeLeft);
}

/* ---------- عرض الموقف ---------- */
function optionButtons() { return [...document.querySelectorAll(".option")]; }

let typeToken = 0;
async function typeText(el, text, token) {
  el.textContent = "";
  if (reduceMotion) { el.textContent = text; return; }
  el.classList.add("typing");
  for (let i = 1; i <= text.length; i++) {
    if (token !== typeToken) return;                // اتلغى أو اتخطى
    el.textContent = text.slice(0, i);
    if (i % 3 === 0) sfx.type();
    await sleep(CONFIG.TYPE_SPEED);
  }
  el.classList.remove("typing");
}

async function loadQuestion() {
  const myRun = runId;
  const q = questions[qIndex];
  answered = false; ready = false; scansUsedThisQ = 0;

  $("q-number").textContent = `الموقف ${qIndex + 1}`;
  $("q-progress").textContent = `${qIndex + 1} / ${questions.length}`;
  $("progress-fill").style.width = `${((qIndex + 1) / questions.length) * 100}%`;
  $("result").textContent = ""; $("result").className = "result";
  $("next-btn").classList.add("hidden");
  $("next-btn").textContent = qIndex === questions.length - 1 ? "عرض النتيجة 🏆" : "التالي ➜";
  $("scan-btn").disabled = true; $("freeze-btn").disabled = true;
  updateTools();

  const ch = CHANNELS[q.channel] || CHANNELS.web;
  $("chan-icon").textContent = ch.icon;
  $("chan-name").textContent = ch.name;

  const sc = $("scenario");
  sc.classList.remove("hidden-soft", "enter");
  void sc.offsetWidth; sc.classList.add("enter");

  $("options").innerHTML = "";
  stopTimer();
  $("timer-text").textContent = lv.time;

  const token = ++typeToken;
  await typeText($("situation"), q.situation, token);
  if (token !== typeToken || myRun !== runId) return;
  $("situation").classList.remove("typing");

  // الاختيارات تظهر واحد ورا التاني
  const box = $("options");
  q.shuffled.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.dataset.answer = opt;
    btn.style.animationDelay = reduceMotion ? "0ms" : i * 90 + "ms";
    const n = document.createElement("span"); n.className = "opt-num"; n.textContent = i + 1;
    const t = document.createElement("span"); t.className = "opt-text"; t.textContent = opt;
    btn.append(n, t);
    btn.addEventListener("click", e => checkAnswer(btn, e));
    box.appendChild(btn);
  });

  await sleep(reduceMotion ? 0 : q.shuffled.length * 90 + 150);
  if (token !== typeToken || myRun !== runId) return;
  ready = true;
  updateTools();
  startTimer();
}

function updateTools() {
  const canUse = ready && !answered;
  $("scan-btn").disabled = !(canUse && scans > 0);
  $("freeze-btn").disabled = !(canUse && freezes > 0 && !frozen);
  $("scan-count").textContent = "×" + scans;
  $("freeze-count").textContent = "×" + freezes;
}

/* ---------- الأدوات ---------- */
function useScan() {
  if (!ready || answered || scans <= 0) return;
  const q = questions[qIndex];
  const wrong = optionButtons().filter(b => !b.disabled && b.dataset.answer !== q.correctText);
  if (wrong.length <= 1) return;       // سيب اختيارين على الأقل
  scans--; scansUsedThisQ++;
  const b = shuffle(wrong)[0];
  b.disabled = true; b.classList.add("eliminated");
  sfx.scan();
  updateTools();
}
function useFreeze() {
  if (!ready || answered || freezes <= 0 || frozen) return;
  freezes--; frozen = true;
  $("t-fg").parentElement.parentElement.classList.add("frozen");
  sfx.freeze();
  updateTools();
  freezeTimeout = setTimeout(() => {
    frozen = false;
    $("t-fg").parentElement.parentElement.classList.remove("frozen");
  }, CONFIG.FREEZE_SECONDS * 1000);
}

/* ---------- المؤثرات ---------- */
function burst(x, y, color, n = 16) {
  if (reduceMotion) return;
  const layer = $("fx-layer");
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    p.className = "spark";
    const ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const dist = 50 + Math.random() * 70;
    p.style.left = x + "px"; p.style.top = y + "px";
    p.style.background = color;
    p.style.setProperty("--dx", Math.cos(ang) * dist + "px");
    p.style.setProperty("--dy", Math.sin(ang) * dist + "px");
    layer.appendChild(p);
    setTimeout(() => p.remove(), 800);
  }
}
function flash(kind) {
  const f = $("flash");
  f.className = "";
  void f.offsetWidth;
  f.className = kind;
}
function shakeCard() {
  const c = $("card");
  c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake");
}
function floatPoints(text, good) {
  const el = $("float-pts");
  el.textContent = text;
  el.className = "float-pts " + (good ? "good" : "bad");
  void el.offsetWidth;
  el.classList.add("go");
}
function bumpScore() {
  const box = $("score").parentElement;
  box.classList.remove("bump"); void box.offsetWidth; box.classList.add("bump");
}

/* ---------- حساب النقاط ---------- */
function calcPoints() {
  const timeBonus = Math.ceil((timeLeft / lv.time) * CONFIG.MAX_TIME_BONUS);
  const streakBonus = Math.min(CONFIG.MAX_STREAK_BONUS, Math.max(0, streak - 1) * CONFIG.STREAK_BONUS);
  const raw = Math.round((CONFIG.BASE_POINTS + timeBonus) * lv.mult) + streakBonus - scansUsedThisQ * CONFIG.SCAN_COST;
  return { timeBonus, streakBonus, total: Math.max(2, raw) };
}

/* ---------- فحص الإجابة ---------- */
function checkAnswer(btn, ev) {
  if (!ready || answered) return;
  answered = true; ready = false;
  stopTimer();

  const q = questions[qIndex];
  const ok = btn.dataset.answer === q.correctText;
  const rect = btn.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;

  optionButtons().forEach(b => b.disabled = true);
  const res = $("result");

  if (ok) {
    streak++; bestStreak = Math.max(bestStreak, streak);
    const p = calcPoints();
    score += p.total;
    btn.classList.add("correct");
    burst(cx, cy, "#2ee59d");
    flash("good");
    sfx.correct();
    let msg = `✅ برافو! إجابة صحيحة (+${p.total})`;
    const ex = [];
    if (p.timeBonus > 0) ex.push(`⚡ سرعة +${p.timeBonus}`);
    if (p.streakBonus > 0) ex.push(`🔥 سلسلة +${p.streakBonus}`);
    if (ex.length) msg += ` — ${ex.join(" • ")}`;
    res.textContent = msg + "\n" + q.why;
    res.className = "result good";
    floatPoints("+" + p.total, true);
    results.push({ q, status: "correct" });
  } else {
    streak = 0;
    btn.classList.add("wrong");
    revealCorrect();
    burst(cx, cy, "#ff4d6d", 10);
    flash("bad"); shakeCard(); sfx.wrong();
    loseHeart();
    res.textContent = "❌ إجابة غير صحيحة.\n" + q.why;
    res.className = "result bad";
    floatPoints("-❤️", false);
    results.push({ q, status: "wrong" });
  }

  $("score").textContent = score; bumpScore();
  updateStreakUI();
  afterAnswer();
}

function revealCorrect() {
  const q = questions[qIndex];
  optionButtons().forEach(b => {
    b.disabled = true;
    if (b.dataset.answer === q.correctText) b.classList.add("correct");
  });
}

function onTimeout() {
  if (answered || !ready) return;
  answered = true; ready = false;
  stopTimer();
  streak = 0; updateStreakUI();
  revealCorrect();
  results.push({ q: questions[qIndex], status: "timeout" });
  flash("bad"); shakeCard(); sfx.wrong();
  loseHeart();
  $("result").textContent = "⏰ الوقت خلص!\n" + questions[qIndex].why;
  $("result").className = "result bad";
  floatPoints("-❤️", false);
  afterAnswer();
}

function afterAnswer() {
  updateTools();
  const dead = lives <= 0;
  const btn = $("next-btn");
  btn.classList.remove("hidden");
  btn.textContent = dead ? "💀 كمّل" : (qIndex === questions.length - 1 ? "عرض النتيجة 🏆" : "التالي ➜");
  btn.focus({ preventScroll: true });
}

function nextQuestion() {
  if (!answered) return;
  if (lives <= 0) return finishLevel(true);
  qIndex++;
  if (qIndex < questions.length) loadQuestion();
  else finishLevel(false);
}

/* ---------- النتيجة ---------- */
function starsFor(acc) {
  if (acc >= 90) return 3;
  if (acc >= 75) return 2;
  if (acc >= CONFIG.UNLOCK_PERCENT) return 1;
  return 0;
}

function countUp(el, to) {
  if (reduceMotion || to === 0) { el.textContent = to; return; }
  const start = performance.now(), dur = 900;
  (function step(t) {
    const p = Math.min(1, (t - start) / dur);
    el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  })(start);
}

async function finishLevel(failed) {
  stopTimer();
  typeToken++;
  const total = questions.length;
  const answeredCount = results.length;
  const correct = results.filter(r => r.status === "correct").length;
  const acc = Math.round((correct / total) * 100);
  const passed = !failed && acc >= CONFIG.UNLOCK_PERCENT;
  const stars = failed ? 0 : starsFor(acc);

  const old = levelData(levelIdx);
  const isNewBest = score > old.best && old.best > 0;
  progress.levels[levelIdx] = {
    best: Math.max(old.best, score),
    stars: Math.max(old.stars, stars),
    completed: old.completed || passed
  };
  saveProgress();

  // الأسئلة اللي ماتلعبتش بعد الخسارة تتحسب ضمن المراجعة
  const missed = results.filter(r => r.status !== "correct");

  const screen = $("result-screen");
  screen.classList.toggle("failed", failed);

  $("result-icon").textContent = failed ? "💀" : stars === 3 ? "🏆" : stars === 2 ? "🥈" : stars === 1 ? "🥉" : "💪";
  const title = $("result-title");
  title.textContent = failed ? "تم اختراقك!" : (lv.boss && passed ? "هزمت الهاكر! 👑" : "خلصت المستوى!");
  title.dataset.text = title.textContent;
  title.classList.toggle("glitch", failed);

  $("result-rank").textContent = failed ? "" : `الرتبة: ${rankFor(totals().stars)}`;

  let msg;
  if (failed) msg = "خلصت أرواحك قبل ما تكمل. راجع المواقف اللي غلطت فيها وجرب تاني، المرة الجاية هتبقى أقوى! 💪";
  else if (acc >= 90) msg = "🌟 ممتاز جدًا! انت حارس أمن حقيقي.";
  else if (acc >= 75) msg = "👏 شغل جامد! معلوماتك كويسة جدًا.";
  else if (passed) msg = "💪 بداية حلوة! جرب تاني عشان تاخد نجوم أكتر.";
  else msg = "🚀 ماتستسلمش! راجع الإجابات وحاول تاني.";

  const hasNext = levelIdx < LEVELS.length - 1;
  if (passed && hasNext && !levelData(levelIdx + 1).best && !CONFIG.UNLOCK_ALL)
    msg += `\n🔓 اتفتح: ${LEVELS[levelIdx + 1].name}`;
  $("result-message").textContent = msg;

  $("new-best").classList.toggle("hidden", !isNewBest);
  $("res-correct").textContent = `${correct} / ${failed ? answeredCount : total}`;
  $("res-acc").textContent = acc + "%";
  $("res-streak").textContent = bestStreak;
  $("next-level-btn").classList.toggle("hidden", !(hasNext && isUnlocked(levelIdx + 1)));

  renderReview(missed);
  showScreen("result-screen");
  countUp($("final-score"), score);
  animateStars(stars);

  if (failed) { sfx.lose(); flash("bad"); }
  else if (stars >= 2) { sfx.win(); launchConfetti(); }
  else if (passed) sfx.correct();
  else sfx.wrong();
}

async function animateStars(n) {
  const box = $("result-stars");
  box.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const s = document.createElement("span");
    s.className = "star" + (i < n ? " on" : "");
    s.textContent = i < n ? "⭐" : "☆";
    s.style.animationDelay = (reduceMotion ? 0 : 300 + i * 250) + "ms";
    box.appendChild(s);
  }
}

function renderReview(missed) {
  const box = $("review"), list = $("review-list");
  list.innerHTML = "";
  box.classList.toggle("hidden", missed.length === 0);
  const labels = { wrong: "❌ إجابة خاطئة", timeout: "⏰ الوقت خلص" };
  missed.forEach(r => {
    const item = document.createElement("div"); item.className = "review-item";
    const tag = document.createElement("span"); tag.className = "review-tag"; tag.textContent = labels[r.status] || "";
    const q = document.createElement("p"); q.className = "review-q"; q.textContent = r.q.situation;
    const a = document.createElement("p"); a.className = "review-a"; a.textContent = "✅ " + r.q.correctText;
    const w = document.createElement("p"); w.className = "review-why"; w.textContent = r.q.why;
    item.append(tag, q, a, w);
    list.appendChild(item);
  });
}

function launchConfetti() {
  if (reduceMotion) return;
  const layer = $("fx-layer");
  const colors = ["#00e5ff", "#2ee59d", "#ffd166", "#ff4d6d", "#b388ff"];
  for (let i = 0; i < 80; i++) {
    const p = document.createElement("i");
    p.className = "confetti";
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 2 + Math.random() * 2 + "s";
    p.style.animationDelay = Math.random() * 0.6 + "s";
    layer.appendChild(p);
    setTimeout(() => p.remove(), 5000);
  }
}

/* ---------- الأحداث ---------- */
$("start-btn").addEventListener("click", () => { sfx.click(); showLevels(); });
$("levels-back").addEventListener("click", goHome);
$("exit-btn").addEventListener("click", () => { runId++; typeToken++; showLevels(); });
$("scan-btn").addEventListener("click", useScan);
$("freeze-btn").addEventListener("click", useFreeze);
$("next-btn").addEventListener("click", nextQuestion);
$("retry-btn").addEventListener("click", () => startLevel(levelIdx));
$("next-level-btn").addEventListener("click", () => startLevel(levelIdx + 1));
$("result-levels").addEventListener("click", showLevels);
$("result-home").addEventListener("click", goHome);

// الضغط على الموقف أثناء الكتابة بيكمّله فورًا
$("scenario").addEventListener("click", () => {
  if (!ready && !answered && questions[qIndex]) {
    typeToken++;
    $("situation").textContent = questions[qIndex].situation;
    $("situation").classList.remove("typing");
  }
});

$("sound-btn").addEventListener("click", () => {
  progress.muted = !progress.muted; saveProgress(); updateSoundIcon(); sfx.click();
});
$("reset-btn").addEventListener("click", () => {
  if (confirm("متأكد إنك عايز تمسح كل التقدم؟")) {
    progress = { levels: {}, muted: progress.muted };
    saveProgress(); renderHome();
  }
});

document.addEventListener("keydown", e => {
  if (!$("game-screen").classList.contains("active")) return;
  if (["1", "2", "3", "4"].includes(e.key)) {
    const b = optionButtons()[Number(e.key) - 1];
    if (b && !b.disabled && ready) b.click();
  } else if (e.key.toLowerCase() === "h" || e.key === "ح") {
    useScan();
  } else if (e.key === "Enter" && answered) {
    e.preventDefault(); nextQuestion();
  }
});

renderHome();
