// نقطة البداية: التنقل بين الصفحات، الرئيسية، المفضلة، الوضع الليلي، تسجيل الـservice worker
import { $, $$, esc, load, save, toArabicDigits, copyText, dayIndex } from "./util.js";
import { state, persist } from "./store.js";
import { VERSES, HADITHS } from "../data/content.js";
import { initQuran, openSurah, resume, lastReadHTML, getSurahMeta, loadQuran } from "./quran.js";
import { initPrayer } from "./prayer.js";
import { initDhikr } from "./dhikr.js";
import { initListen } from "./listen.js";
import { initQibla } from "./qibla.js";
import { initWird, renderWird } from "./wird.js";
import { initNotify } from "./notify.js";
import { initDownloads } from "./downloads.js";

/* ---------- التنقل ---------- */
const PAGES = ["home", "quran", "listen", "prayer", "adhkar", "names", "qibla", "favorites", "about", "more"];
const IN_MORE = ["names", "qibla", "favorites", "about"];

function route() {
  const hash = location.hash.replace("#", "");
  const page = PAGES.includes(hash) ? hash : "home";
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${page}`));
  $$("[data-page]").forEach((a) => {
    const on = a.dataset.page === page || (a.dataset.page === "more" && IN_MORE.includes(page));
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  if (page === "favorites") renderFavorites();
  if (page === "home") renderContinue();
  if (page === "listen") window.dispatchEvent(new CustomEvent("rawda:listenopen"));
  document.body.classList.toggle("on-listen", page === "listen");
}
window.addEventListener("hashchange", route);

/* ---------- الوضع الليلي ---------- */
function setTheme(dark) {
  document.body.classList.toggle("dark", dark);
  $("#themeBtn").setAttribute("aria-pressed", String(dark));
  document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#1f0a14" : "#3a1020");
  save("rawda-theme", dark ? "dark" : "light");
}
const savedTheme = load("rawda-theme", null);
setTheme(savedTheme ? savedTheme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
$("#themeBtn").addEventListener("click", () => setTheme(!document.body.classList.contains("dark")));

/* ---------- شاشة البداية ---------- */
(function splash() {
  const el = $("#splash");
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const seen = sessionStorage.getItem("rawda-splash");
  if (seen || reduce) { el.classList.add("hide"); return; }
  sessionStorage.setItem("rawda-splash", "1");
  const hide = () => { el.classList.add("hide"); setTimeout(() => el.remove(), 800); };
  const t = setTimeout(hide, 1500);
  window.addEventListener("load", () => setTimeout(hide, 400), { once: true });
  setTimeout(() => { clearTimeout(t); hide(); }, 2600);
})();

/* ---------- الرئيسية ---------- */
function renderHome() {
  const now = new Date();
  const greeting = $("#greeting");
  if (greeting) greeting.textContent = `السلام عليكم، ${now.getHours() < 12 ? "صباح الخير" : "مساء الخير"}`;
  const opts = { day: "numeric", month: "long", year: "numeric" };
  const hijri = $("#hijriDate");
  if (hijri) {
    try { hijri.textContent = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", opts).format(now); } catch { hijri.textContent = ""; }
  }
  const greg = $("#gregDate");
  if (greg) greg.textContent = now.toLocaleDateString("ar-EG", { weekday: "long", ...opts });
  const v = VERSES[dayIndex(VERSES.length)];
  const h = HADITHS[dayIndex(HADITHS.length)];
  if ($("#verseText")) { $("#verseText").textContent = v.text; $("#verseRef").textContent = v.ref; }
  if ($("#hadithText")) { $("#hadithText").textContent = h.text; $("#hadithRef").textContent = h.ref; }
}
$$("[data-copy]").forEach((b) => b.addEventListener("click", () => {
  const p = b.dataset.copy;
  copyText(`${$(`#${p}Text`).textContent}\n— ${$(`#${p}Ref`).textContent}`);
}));

function renderContinue() {
  const box = $("#continueCard");
  if (!box) return;
  const html = lastReadHTML();
  if (!html) { box.classList.add("hidden"); return; }
  box.innerHTML = html;
  box.classList.remove("hidden");
}
$("#continueCard").addEventListener("click", (e) => { if (e.target.closest("[data-resume]")) resume(); });

/* ---------- المفضلة ---------- */
async function renderFavorites() {
  const box = $("#favContent");
  if (!box) return;
  if (!state.favSurahs.length && !state.favAyahs.length) {
    box.innerHTML = '<p class="message">لا توجد مفضلات بعد. افتح سورة واضغط على النجمة، أو اضغط على آية واختر «مفضلة».</p>';
    return;
  }
  try { await loadQuran(); } catch { box.innerHTML = '<p class="message">تعذّر تحميل المصحف.</p>'; return; }
  const surahs = state.favSurahs.map((n) => getSurahMeta(n)).filter(Boolean);
  const ayahs = state.favAyahs;
  box.innerHTML =
    (surahs.length ? `<h2 class="section-title">السور</h2><div class="surah-grid">${surahs.map((s) =>
      `<button type="button" class="surah-card" data-num="${s.n}"><span class="surah-emblem"><span>${toArabicDigits(s.n)}</span></span>
       <span class="surah-names"><strong>${esc(s.name)}</strong><small>${s.type} · ${toArabicDigits(s.count)} آية</small></span></button>`).join("")}</div>` : "") +
    (ayahs.length ? `<h2 class="section-title">الآيات</h2><div class="results">${ayahs.map((f) => {
      const s = getSurahMeta(f.s);
      return `<button type="button" class="result" data-s="${f.s}" data-a="${f.a}"><span class="result-ref">${esc(s.name)} · الآية ${toArabicDigits(f.a)}</span></button>`;
    }).join("")}</div>` : "");
}
$("#favContent").addEventListener("click", (e) => {
  const sc = e.target.closest("[data-num]");
  if (sc) return openSurah(Number(sc.dataset.num));
  const r = e.target.closest("[data-s]");
  if (r) return openSurah(Number(r.dataset.s), Number(r.dataset.a));
});
window.addEventListener("rawda:state", () => { renderContinue(); renderWird(); if (location.hash === "#favorites") renderFavorites(); });

/* ---------- التشغيل ---------- */
renderHome();
initQuran();
initPrayer();
initDhikr();
initListen();
initQibla();
initWird();
initNotify();
initDownloads();
route();
loadQuran().then(renderContinue).catch(() => {});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
