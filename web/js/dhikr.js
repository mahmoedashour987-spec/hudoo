// الأذكار والمسبحة وأسماء الله الحسنى
import { $, $$, esc, load, save, normalize, toArabicDigits, vibrate } from "./util.js";
import { state, persist } from "./store.js";
import { ADHKAR, NAMES_OF_ALLAH, TASBIH_PHRASES } from "../data/content.js";

let type = "morning";
let left = [];

function resetAdhkar() {
  left = ADHKAR[type].map((d) => d.count || 1);
  renderAdhkar();
}

function renderAdhkar() {
  const list = ADHKAR[type];
  $("#adhkarList").innerHTML = list.map((d, i) => {
    const done = left[i] <= 0;
    const title = d.title ? `<span class="dhikr-title">${esc(d.title)}</span>` : "";
    return `<button type="button" class="dhikr${done ? " done" : ""}" data-i="${i}" ${done ? 'aria-label="تم هذا الذكر"' : ""}>
      ${title}
      <span class="quran-text dhikr-text">${esc(d.text)}</span>
      <span class="dhikr-count">${done ? "✓ تم" : `المتبقي ${toArabicDigits(left[i])} من ${toArabicDigits(d.count || 1)}`}</span>
    </button>`;
  }).join("");
  const doneCount = left.filter((x) => x <= 0).length;
  $("#adhkarProgress").textContent = `${toArabicDigits(doneCount)} من ${toArabicDigits(list.length)} أذكار`;
}

/* ---------- المسبحة: عدّاد لكل ذكر ---------- */
const TKEY = "rawda-tasbih-counts";
let counts = load(TKEY, []);
if (!Array.isArray(counts)) counts = [];
const saveCounts = () => save(TKEY, counts);

function renderTasbih() {
  const box = $("#tasbihList");
  if (!box) return;
  box.innerHTML = TASBIH_PHRASES.map((p, i) => {
    const n = Number(counts[i]) || 0;
    const target = Number(p.target) || 0;
    const done = target > 0 && n >= target;
    const num = target > 0
      ? `${toArabicDigits(n)}<small>من ${toArabicDigits(target)}</small>`
      : toArabicDigits(n);
    const label = target > 0
      ? `${esc(p.text)}، ${toArabicDigits(n)} من ${toArabicDigits(target)}`
      : `${esc(p.text)}، ${toArabicDigits(n)}`;
    return `<div class="tasbih-item${done ? " done" : ""}">
      <button class="tasbih-tap" type="button" data-tap="${i}" aria-label="سبّح: ${label}">
        <span class="quran-text tasbih-text">${esc(p.text)}</span>
        <span class="tasbih-num">${num}</span>
      </button>
      <div class="tasbih-foot">
        <span class="tasbih-note">${esc(p.note || "")}</span>
        <button class="link-btn" type="button" data-reset="${i}">تصفير</button>
      </div>
    </div>`;
  }).join("");
}

function bump(i) {
  const p = TASBIH_PHRASES[i];
  if (!p) return;
  const target = Number(p.target) || 0;
  const n = (Number(counts[i]) || 0) + 1;
  counts[i] = n;
  saveCounts();
  // نحدّث الرقم مكانه بدل ما نعيد رسم القايمة كلها (أسرع وأثبت تحت الإصبع)
  const tap = document.querySelector(`#tasbihList [data-tap="${i}"]`);
  if (tap) {
    const num = tap.querySelector(".tasbih-num");
    if (num) num.innerHTML = target > 0 ? `${toArabicDigits(n)}<small>من ${toArabicDigits(target)}</small>` : toArabicDigits(n);
    if (target > 0 && n >= target) tap.closest(".tasbih-item").classList.add("done");
  }
  vibrate(target > 0 && n === target ? [30, 40, 30] : 10);
}

function renderNames() {
  const q = normalize($("#namesSearch").value.trim());
  const list = NAMES_OF_ALLAH.map((n, i) => ({ n, i })).filter(({ n }) => !q || normalize(n[0]).includes(q) || normalize(n[1]).includes(q));
  $("#namesGrid").innerHTML = list.length
    ? list.map(({ n, i }) => `<div class="name-card"><span class="name-num">${toArabicDigits(i + 1)}</span><strong class="quran-text">${esc(n[0])}</strong><p>${esc(n[1])}</p></div>`).join("")
    : '<p class="message">لا توجد نتائج</p>';
}

export function initDhikr() {
  $$("[data-adhkar]").forEach((b) => b.addEventListener("click", () => {
    type = b.dataset.adhkar;
    $$("[data-adhkar]").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-selected", String(x === b)); });
    resetAdhkar();
  }));
  $("#adhkarList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const i = Number(b.dataset.i);
    if (left[i] > 0) { left[i]--; vibrate(left[i] === 0 ? [20, 40, 20] : 15); renderAdhkar(); }
  });
  $("#adhkarReset").addEventListener("click", resetAdhkar);
  resetAdhkar();

  if ($("#tasbihList")) {
    $("#tasbihList").addEventListener("click", (e) => {
      const tap = e.target.closest("[data-tap]");
      if (tap) return bump(Number(tap.dataset.tap));
      const rs = e.target.closest("[data-reset]");
      if (rs) {
        counts[Number(rs.dataset.reset)] = 0;
        saveCounts();
        renderTasbih();
      }
    });
    const all = $("#tasbihResetAll");
    if (all) all.addEventListener("click", () => { counts = []; saveCounts(); renderTasbih(); });
    renderTasbih();
  }

  $("#namesSearch").addEventListener("input", renderNames);
  renderNames();
}
