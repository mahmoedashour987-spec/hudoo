// ورد اليوم: بالصفحات (ربع/صفحة/٥ صفحات)، خطة ختمة، ورد الجمعة (الكهف)، ويتراكم بدل ما يتصفّر
import { $, $$, esc, load, save, toArabicDigits, toast } from "./util.js";
import { loadQuran, openSurah, renderLastRead } from "./quran.js";
import { state, persist } from "./store.js";
import { shareAyah } from "./share.js";
import { PAGE_FIRST } from "../data/pages.js";

const KEY = "rawda-wird2";
const PAGES = 604;      // صفحات المصحف
const KAHF = 18;        // سورة الكهف
const MAX_OWED = 30;    // أقصى تراكم للورد (صفحات)
const UNITS = [1, 2, 5];   // اختيارات سريعة
const MIN_UNIT = 1;
const MAX_UNIT = 20;       // أقصى عدد صفحات في الورد اليومي
const clampUnit = (n) => Math.min(MAX_UNIT, Math.max(MIN_UNIT, Math.round(Number(n) || 0) || 2));

const pad = (n) => String(n).padStart(2, "0");
const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function keyOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayKey(d);
}
function arNum(n) {
  if (!Number.isFinite(n)) return "٠";
  const t = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return toArabicDigits(t.replace(".", "٫"));
}
const pagesLabel = (n) => (n === 1 ? "صفحة" : n === 2 ? "صفحتين" : n >= 3 && n <= 10 ? `${arNum(n)} صفحات` : `${arNum(n)} صفحة`);
function monthsLabel(m) {
  return m === 1 ? "شهر" : m === 2 ? "شهرين" : m === 12 ? "سنة" : `${arNum(m)} شهور`;
}

/* ---------- الحالة ---------- */
let s = load(KEY, null);
if (!s || typeof s !== "object") s = { unit: 2, pos: 0, plan: null, owed: 0, days: {}, streak: 0, best: 0, settled: null, doneTotal: 0, init: true };
if (!s.days) s.days = {};
if (!Number.isInteger(s.unit) || s.unit < MIN_UNIT || s.unit > MAX_UNIT) s.unit = 2;
if (typeof s.pos !== "number") s.pos = 0;
if (typeof s.owed !== "number") s.owed = 0;

let qdata = null;
const saveState = () => save(KEY, s);

/* ---------- صفحات المصحف ---------- */
function pageOfGlobal(g) {
  let lo = 0, hi = PAGES - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (PAGE_FIRST[mid] <= g) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}
const surahFirst = (n) => qdata.s[n - 1].first;
const surahLast = (n) => qdata.s[n - 1].first + qdata.s[n - 1].count - 1;
const surahName = (n) => qdata.s[n - 1].name;
const ayahText = (n, a) => (qdata.q[n - 1] && qdata.q[n - 1][a - 1]) || "";

function ayahOfGlobal(g) {
  let lo = 0, hi = 113;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (surahFirst(mid + 1) <= g) lo = mid; else hi = mid - 1;
  }
  const n = lo + 1;
  return { s: n, a: g - surahFirst(n) + 1 };
}

// موضع رقمي (صفحات) → أول آية في الموضع ده
function ayahAtPos(pos) {
  const p0 = Math.min(PAGES - 1, Math.max(0, Math.floor(pos)));
  const frac = Math.min(0.999, Math.max(0, pos - p0));
  const g0 = PAGE_FIRST[p0];
  const g1 = p0 + 1 < PAGES ? PAGE_FIRST[p0 + 1] : surahLast(114) + 1;
  const len = Math.max(1, g1 - g0);
  const g = g0 + Math.min(len - 1, Math.floor(frac * len));
  return { ...ayahOfGlobal(g), page: p0 + 1 };
}

// آخر مكان وقف فيه القراءة فعلاً (علامة آخر قراءة في المصحف)
function lastReadInfo() {
  const lr = state.lastRead;
  if (!lr || !lr.s || !qdata) return null;
  const g = surahFirst(lr.s) + (lr.a || 1) - 1;
  return { s: lr.s, a: lr.a || 1, page: pageOfGlobal(g) };
}

// محتوى صفحة: السور والآيات اللي فيها
function pageSegments(p) {
  const g0 = PAGE_FIRST[p - 1];
  const g1 = p < PAGES ? PAGE_FIRST[p] : surahLast(114) + 1;
  const parts = [];
  let g = g0;
  while (g < g1) {
    const at = ayahOfGlobal(g);
    const segEnd = Math.min(g1 - 1, surahLast(at.s));
    parts.push({ name: surahName(at.s), a1: at.a, a2: segEnd - surahFirst(at.s) + 1 });
    g = segEnd + 1;
  }
  return parts;
}

const ayahRangeLabel = (a1, a2) =>
  a1 === a2 ? toArabicDigits(a1) : `<bdi dir="ltr">${toArabicDigits(a1)}–${toArabicDigits(a2)}</bdi>`;

function renderPages(startPage, count) {
  const box = $("#wirdPages");
  if (!box) return;
  const shown = Math.min(count, 6);
  const rows = [];
  for (let i = 0; i < shown; i++) {
    const p = startPage + i;
    if (p > PAGES) break;
    const segs = pageSegments(p)
      .map((sg) => `${esc(sg.name)} ${ayahRangeLabel(sg.a1, sg.a2)}`)
      .join(" · ");
    rows.push(`<div class="wird-page"><span class="wp-num">${toArabicDigits(p)}</span><span class="wp-ref">${segs}</span></div>`);
  }
  if (count > shown) {
    const endPage = Math.min(PAGES, startPage + count - 1);
    rows.push(`<div class="wird-page more"><span class="wp-num">+${toArabicDigits(count - shown)}</span><span class="wp-ref">صفحة كمان لحد الصفحة ${toArabicDigits(endPage)}</span></div>`);
  }
  box.innerHTML = rows.join("");
}

/* ---------- خطة الختمة ---------- */
function planDaysLeft() {
  if (!s.plan || !s.plan.end) return 0;
  const end = new Date(`${s.plan.end}T00:00:00`);
  const now = new Date(`${todayKey()}T00:00:00`);
  return Math.max(0, Math.round((end - now) / 86400000));
}
function planDaily() {
  const left = Math.max(1, PAGES - Math.floor(s.pos));
  return Math.max(1, Math.ceil(left / Math.max(1, planDaysLeft())));
}
function planBehind() {
  if (!s.plan) return 0;
  const start = new Date(`${s.plan.start}T00:00:00`);
  const end = new Date(`${s.plan.end}T00:00:00`);
  const total = Math.max(1, Math.round((end - start) / 86400000));
  const now = new Date(`${todayKey()}T00:00:00`);
  const elapsed = Math.min(total, Math.max(0, Math.round((now - start) / 86400000)));
  const planned = Math.ceil((PAGES * elapsed) / total);
  return Math.max(0, planned - Math.floor(s.pos));
}

export function setPlan(months) {
  const m = Number(months) || 0;
  if (!m) {
    s.plan = null;
    saveState();
    renderWird();
    toast("تم إلغاء خطة الختمة");
    return;
  }
  const start = new Date(`${todayKey()}T00:00:00`);
  const end = new Date(start);
  end.setMonth(end.getMonth() + m);
  s.plan = { months: m, start: todayKey(), end: todayKey(end) };
  s.owed = 0;
  saveState();
  renderWird();
  toast(`خطة ختمة في ${monthsLabel(m)} · ${pagesLabel(planDaily())} في اليوم`);
}

/* ---------- التراكم ---------- */
function settle() {
  const t = todayKey();
  if (!s.settled) { s.settled = t; saveState(); return; }
  if (s.settled === t) return;
  const cur = new Date(`${s.settled}T00:00:00`);
  cur.setDate(cur.getDate() + 1);
  const today = new Date(`${t}T00:00:00`);
  let missed = 0;
  while (cur < today) {
    if (!s.days[todayKey(cur)]) missed++;
    cur.setDate(cur.getDate() + 1);
  }
  if (missed > 0 && !s.plan) s.owed = Math.min(MAX_OWED, s.owed + missed * s.unit);
  s.settled = t;
  saveState();
}

function computeStreak() {
  let n = 0;
  let i = s.days[todayKey()] ? 0 : -1;
  while (s.days[keyOffset(i)]) { n++; i--; if (n > 4000) break; }
  return n;
}

/* ---------- ورد اليوم ---------- */
const isFriday = () => new Date().getDay() === 5;
const kahfPages = () => pageOfGlobal(surahLast(KAHF)) - pageOfGlobal(surahFirst(KAHF)) + 1;

function todayTarget() {
  if (s.pos >= PAGES) return { kind: "khatm", pages: 0, pos: 0 };
  if (isFriday()) return { kind: "kahf", pages: kahfPages(), pos: pageOfGlobal(surahFirst(KAHF)) - 1 };
  if (s.plan) return { kind: "plan", pages: planDaily(), pos: s.pos };
  return { kind: "unit", pages: s.unit + s.owed, pos: s.pos };
}

export function isDoneToday() { return !!s.days[todayKey()]; }

export async function getDailyWird() {
  try {
    if (!qdata) qdata = await loadQuran();
    const t = todayTarget();
    const at = t.kind === "kahf" ? { s: KAHF, a: 1 } : ayahAtPos(t.pos);
    return { s: at.s, a: at.a, text: ayahText(at.s, at.a), name: surahName(at.s) };
  } catch {
    return null;
  }
}

export function renderWird() {
  const pagesBox = $("#wirdPages");
  if (!pagesBox) return;
  if (!qdata) { pagesBox.innerHTML = '<div class="wird-page"><span class="wp-ref">…</span></div>'; return; }

  const target = todayTarget();
  const done = isDoneToday();
  const count = Math.max(1, Math.round(target.pages));
  const startPage = Math.min(PAGES, Math.floor(target.pos) + 1);
  const endPage = Math.min(PAGES, startPage + count - 1);

  renderPages(startPage, count);
  const rangeText = count === 1
    ? `الصفحة ${toArabicDigits(startPage)}`
    : `من الصفحة ${toArabicDigits(startPage)} إلى الصفحة ${toArabicDigits(endPage)}`;
  $("#wirdRef").textContent = done ? `التالي: ${rangeText}` : rangeText;

  const title = $("#wirdTitle");
  if (title) title.textContent = target.kind === "kahf" ? "ورد الجمعة" : target.kind === "khatm" ? "ختمت القرآن" : "ورد اليوم";

  let sub;
  if (target.kind === "kahf") sub = `سورة الكهف · ${pagesLabel(count)} · كل جمعة`;
  else if (target.kind === "khatm") sub = "اضغط لتبدأ ختمة جديدة من أول المصحف";
  else if (s.plan) sub = `خطة ${monthsLabel(s.plan.months)} · ${pagesLabel(count)} اليوم`;
  else sub = pagesLabel(count);
  if (target.kind === "unit" && s.owed > 0) sub += ` (منها ${arNum(s.owed)} متأخرة)`;
  const didPages = s.days[todayKey()] || count;
  $("#wirdSub").textContent = done ? `أتممت ورد اليوم (${pagesLabel(Math.round(didPages))})، تقبّل الله` : sub;

  const badgeNum = $("#wirdStreakNum");
  const badgeLabel = $("#wirdBadgeLabel");
  if (badgeNum && badgeLabel) {
    const owed = target.kind === "unit" ? s.owed : 0;
    if (owed > 0) { badgeNum.textContent = arNum(owed); badgeLabel.textContent = "صفحة متأخرة"; }
    else { badgeNum.textContent = toArabicDigits(s.streak || 0); badgeLabel.textContent = "يوم متتابع"; }
  }

  const btn = $("#wirdDone");
  btn.disabled = done && target.kind !== "khatm";
  btn.classList.toggle("done", done && target.kind !== "khatm");
  btn.textContent = target.kind === "khatm" ? "ابدأ ختمة جديدة" : target.kind === "kahf" ? "تم ورد الجمعة ✓" : "تم الورد ✓";

  const lr = lastReadInfo();
  const parts = [lr
    ? `واقف عند صفحة ${toArabicDigits(lr.page)} من ${toArabicDigits(PAGES)} (${surahName(lr.s)} ${toArabicDigits(lr.a)})`
    : `أنت في الصفحة ${toArabicDigits(Math.min(PAGES, Math.floor(s.pos) + 1))} من ${toArabicDigits(PAGES)}`];
  if (s.plan) {
    parts.push(`باقي ${toArabicDigits(Math.max(0, PAGES - Math.floor(s.pos)))} صفحة في ${toArabicDigits(planDaysLeft())} يوم`);
    const behind = planBehind();
    if (behind > 0) parts.push(`متأخر ${toArabicDigits(behind)} صفحة عن الجدول`);
  }
  if (s.streak > 1) parts.push(`تتابع ${toArabicDigits(s.streak)} يوم`);
  $("#wirdProgress").textContent = parts.join(" · ");

  $$("[data-wird-unit]").forEach((b) => {
    const on = Number(b.dataset.wirdUnit) === s.unit;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const custom = $("#wirdUnitCustom");
  if (custom) custom.value = String(s.unit);
  const sel = $("#wirdMonths");
  if (sel) sel.value = s.plan ? String(s.plan.months) : "0";

  const resumeBtn = $("#wirdResume");
  if (resumeBtn) {
    resumeBtn.classList.toggle("hidden", !lr);
    if (lr) {
      resumeBtn.textContent = `كمّل من صفحة ${toArabicDigits(lr.page)}`;
      resumeBtn.setAttribute("aria-label", `كمّل القراءة من ${surahName(lr.s)} الآية ${toArabicDigits(lr.a)}، الصفحة ${toArabicDigits(lr.page)}`);
    }
  }
}

/* ---------- قراءة ورد اليوم: صفحات الورد بس ---------- */
const QFONTS = ["1.3rem", "1.5rem", "1.7rem", "1.95rem", "2.25rem"];
let wscope = null;   // { p1, p2, kind }
const lastGlobal = () => surahLast(114);
// أسماء السور من غير تشكيل في سطر العنوان
const plainName = (t) => String(t).replace(/\u0671/g, "ا").replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, "");

function globalToAyah(g) {
  let lo = 0, hi = 113;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (surahFirst(mid + 1) <= g) lo = mid; else hi = mid - 1;
  }
  const n = lo + 1;
  return { s: n, a: g - surahFirst(n) + 1 };
}

// صفحات ورد النهارده (نفس حساب كارت الورد)
function wirdPageRange() {
  const target = todayTarget();
  if (target.kind === "khatm") return null;
  const count = Math.max(1, Math.round(target.pages));
  const p1 = target.kind === "kahf" ? pageOfGlobal(surahFirst(KAHF)) : Math.min(PAGES, Math.floor(target.pos) + 1);
  return { p1, p2: Math.min(PAGES, p1 + count - 1), count, kind: target.kind };
}

function renderWirdReader() {
  if (!qdata || !wscope) return;
  const { p1, p2, kind } = wscope;
  const body = $("#wirdReaderBody");
  body.style.setProperty("--qsize", QFONTS[state.fontStep] || QFONTS[2]);

  const g0 = PAGE_FIRST[p1 - 1];
  const gEnd = p2 < PAGES ? PAGE_FIRST[p2] - 1 : lastGlobal();
  const lr = state.lastRead;
  const out = [];

  for (let p = p1; p <= p2; p++) {
    const pageStart = PAGE_FIRST[p - 1];
    const pageEnd = p < PAGES ? PAGE_FIRST[p] - 1 : lastGlobal();
    out.push(`<div class="wr-page-mark"><span>صفحة ${toArabicDigits(p)}</span></div>`);
    let g = pageStart;
    while (g <= pageEnd) {
      const at = ayahOfGlobal(g);
      const meta = qdata.s[at.s - 1];
      if (at.a === 1) {
        out.push(`<div class="cartouche"><span aria-hidden="true">◆ ۞ ◆</span><h3>سورة ${esc(meta.name)}</h3><span aria-hidden="true">◆ ۞ ◆</span></div>`);
        if (meta.basmala) out.push('<p class="basmala quran-text">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</p>');
      }
      const segEnd = Math.min(pageEnd, surahLast(at.s));
      const spans = [];
      for (let gg = g; gg <= segEnd; gg++) {
        const a = gg - surahFirst(at.s) + 1;
        const marked = lr && lr.s === at.s && lr.a === a ? " marked" : "";
        spans.push(`<span class="ayah${marked}" data-s="${at.s}" data-a="${a}" tabindex="0" role="button" aria-label="الآية ${toArabicDigits(a)}">${esc(ayahText(at.s, a))} <span class="ayah-num" aria-hidden="true">﴿${toArabicDigits(a)}﴾</span></span>`);
      }
      out.push(`<div class="mushaf quran-text">${spans.join(" ")}</div>`);
      g = segEnd + 1;
    }
  }

  body.innerHTML = out.join("");

  // لو مكان الوقف جوه ورد النهارده، ننزّل عليه على طول
  if (lr && lr.s) {
    const g = surahFirst(lr.s) + (lr.a || 1) - 1;
    if (g >= g0 && g <= gEnd) {
      const el = body.querySelector(`.ayah[data-s="${lr.s}"][data-a="${lr.a || 1}"]`);
      if (el) { el.classList.add("selected"); el.scrollIntoView({ block: "center" }); }
    }
  }

  const at1 = globalToAyah(g0);
  const at2 = globalToAyah(gEnd);
  const names = [];
  for (let n = at1.s; n <= at2.s; n++) names.push(plainName(qdata.s[n - 1].name));
  const surahText = names.length === 1 ? `سورة ${names[0]}` : names.length === 2 ? `سورتي ${names[0]} و${names[1]}` : `من ${names[0]} إلى ${names[names.length - 1]}`;
  const rangeText = p1 === p2 ? `صفحة ${toArabicDigits(p1)}` : `من صفحة ${toArabicDigits(p1)} إلى ${toArabicDigits(p2)}`;
  $("#wirdReaderTitle").textContent = kind === "kahf" ? "ورد الجمعة" : "ورد اليوم";
  $("#wirdReaderMeta").textContent = `${rangeText} · ${surahText}`;

  const btn = $("#wirdReaderDone");
  const done = isDoneToday();
  btn.disabled = done;
  btn.classList.toggle("done", done);
  btn.textContent = done ? "أتممت ورد اليوم ✓" : kind === "kahf" ? "تم ورد الجمعة ✓" : "تم الورد ✓";
}

export function openWirdPages() {
  if (!qdata) { toast("المصحف لسه بيحمّل، جرّب بعد لحظة"); return; }
  const range = wirdPageRange();
  if (!range) { toast("ابدأ ختمة جديدة الأول"); return; }
  wscope = range;
  const view = $("#wirdReader");
  view.classList.remove("hidden");
  document.body.classList.add("no-scroll");
  $("#wirdReaderBody").scrollTop = 0;
  renderWirdReader();
  $("#wirdReaderClose").focus();
}

function closeWirdPages() {
  $("#wirdReader").classList.add("hidden");
  document.body.classList.remove("no-scroll");
  wscope = null;
  renderWird();
  window.dispatchEvent(new CustomEvent("rawda:state"));
}

/* ---------- تسجيل الإتمام ---------- */
export function markWirdDone() {
  if (!qdata) return;
  const t = todayKey();
  const target = todayTarget();

  if (target.kind === "khatm") {
    s.pos = 0;
    s.plan = null;
    s.owed = 0;
    s.settled = t;
    saveState();
    renderWird();
    toast("بدأت ختمة جديدة من أول المصحف");
    return;
  }
  if (s.days[t]) return;

  s.days[t] = target.pages;
  if (target.kind !== "kahf") s.pos = Math.min(PAGES, s.pos + target.pages);
  if (target.kind === "unit") s.owed = 0;
  s.doneTotal = (s.doneTotal || 0) + target.pages;
  s.settled = t;
  s.streak = computeStreak();
  s.best = Math.max(s.best || 0, s.streak);
  saveState();
  renderWird();
  toast(target.kind === "kahf" ? "تم تسجيل ورد الجمعة ✓" : "تم تسجيل ورد اليوم ✓");
  window.dispatchEvent(new CustomEvent("rawda:state"));
  if (s.pos >= PAGES) setTimeout(() => toast("ختمت القرآن كاملًا، تقبّل الله منك"), 2000);
}

/* ---------- التشغيل ---------- */
export function initWird() {
  settle();

  loadQuran().then((d) => {
    qdata = d;
    if (s.init) {
      s.init = false;
      // نبدأ من آخر قراءة محفوظة عند المستخدم
      if (state.lastRead && state.lastRead.s) {
        const g = surahFirst(state.lastRead.s) + (state.lastRead.a || 1) - 1;
        s.pos = Math.max(0, pageOfGlobal(g) - 1);
      }
      saveState();
    }
    renderWird();
  }).catch(() => renderWird());

  $("#wirdDone").addEventListener("click", () => markWirdDone());

  // ابدأ الورد: يفتح صفحات ورد النهارده بس
  $("#wirdStart").addEventListener("click", () => openWirdPages());

  /* ---- شاشة قراءة ورد اليوم ---- */
  $("#wirdReaderClose").addEventListener("click", closeWirdPages);

  $("#wirdReaderBody").addEventListener("click", (e) => {
    const ay = e.target.closest(".ayah[data-s][data-a]");
    if (!ay) return;
    const s2 = Number(ay.dataset.s), a2 = Number(ay.dataset.a);
    $$("#wirdReaderBody .ayah.selected").forEach((el) => el.classList.remove("selected"));
    ay.classList.add("selected");
    // مكان الوقف يتبع آخر آية وقف عندها
    if (!state.lastRead || state.lastRead.s !== s2 || state.lastRead.a !== a2) {
      state.lastRead = { s: s2, a: a2 };
      persist("lastRead");
      renderLastRead();
    }
  });

  $("#wirdReaderDone").addEventListener("click", () => {
    markWirdDone();
    if (wscope) renderWirdReader();
  });

  // المصحف كامل: يقفل شاشة الورد ويفتح المصحف على نفس المكان
  $("#wirdReaderFull").addEventListener("click", () => {
    const at = wscope ? globalToAyah(PAGE_FIRST[wscope.p1 - 1]) : null;
    closeWirdPages();
    if (at) openSurah(at.s, at.a > 1 ? at.a : null);
  });

  const fontStep = (d) => {
    state.fontStep = Math.min(4, Math.max(0, state.fontStep + d));
    persist("fontStep");
    if (!wscope) return;
    const top = $("#wirdReaderBody").scrollTop;
    renderWirdReader();
    $("#wirdReaderBody").scrollTop = top;
  };
  $("#wirdReaderPlus").addEventListener("click", () => fontStep(1));
  $("#wirdReaderMinus").addEventListener("click", () => fontStep(-1));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#wirdReader").classList.contains("hidden")) closeWirdPages();
  });

  // كمّل من مكانك: آخر مكان وقف فيه فعلاً
  $("#wirdResume").addEventListener("click", () => {
    if (!qdata) return;
    const lr = lastReadInfo();
    if (!lr) return;
    openSurah(lr.s, lr.a);
  });

  $("#wirdShare").addEventListener("click", () => {
    if (!qdata) return;
    const target = todayTarget();
    const at = target.kind === "kahf" ? { s: KAHF, a: 1 } : ayahAtPos(target.kind === "khatm" ? 0 : target.pos);
    shareAyah({ text: ayahText(at.s, at.a), surahName: surahName(at.s), ayahNum: at.a });
  });

  const setUnit = (n) => {
    const u = clampUnit(n);
    s.unit = u;
    saveState();
    renderWird();
    toast(s.plan ? `مقدار الورد اتسجّل، وخطة الختمة هي اللي بتحسب اليومي` : `وردك اليومي بقى ${pagesLabel(u)}`);
  };

  $$("[data-wird-unit]").forEach((b) => b.addEventListener("click", () => setUnit(b.dataset.wirdUnit)));

  const custom = $("#wirdUnitCustom");
  if (custom) {
    const commit = () => {
      const u = clampUnit(custom.value);
      custom.value = String(u);
      if (u !== s.unit) setUnit(u);
    };
    custom.addEventListener("change", commit);
    custom.addEventListener("blur", commit);
  }

  const sel = $("#wirdMonths");
  if (sel) sel.addEventListener("change", (e) => setPlan(e.target.value));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    settle();
    renderWird();
  });
}
