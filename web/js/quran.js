// القرآن: تحميل البيانات، قائمة السور، البحث، القارئ، التلاوة، العلامات
import { $, $$, esc, toArabicDigits, normalize, sameReciter, toast, copyText, cachedAudioSrc } from "./util.js";
import { state, persist } from "./store.js";
import { RECITERS } from "../data/content.js";
import { shareAyah } from "./share.js";

/* ---------- البيانات ---------- */
let data = null;          // { s: [...], q: [[...]], t: [[...]] }
let playingIdx = -1;      // فهرس القارئ اللي شغّال دلوقتي
let searchIndex = null;   // نصوص الآيات بعد التطبيع
let loading = null;

export function loadQuran() {
  if (data) return Promise.resolve(data);
  if (!loading) {
    loading = fetch(new URL("../data/quran.json", import.meta.url))
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => (data = d))
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}
async function loadSearchIndex() {
  if (searchIndex) return searchIndex;
  const r = await fetch(new URL("../data/search.json", import.meta.url));
  if (!r.ok) throw new Error("HTTP " + r.status);
  searchIndex = await r.json();
  return searchIndex;
}
export const getSurahMeta = (n) => (data ? data.s[n - 1] : null);
export const surahLabel = (n) => (data ? `سورة ${data.s[n - 1].name}` : `سورة ${toArabicDigits(n)}`);

/* ---------- قائمة السور والبحث ---------- */
let filter = "all";
let searchToken = 0;

const EMBLEM = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="10" y="10" width="28" height="28" rx="3" fill="currentColor" fill-opacity="0.08"/><rect x="10" y="10" width="28" height="28" rx="3" transform="rotate(45 24 24)" fill="currentColor" fill-opacity="0.08"/></svg>';

function surahCard(s) {
  const fav = state.favSurahs.includes(s.n);
  return `<button type="button" class="surah-card" data-num="${s.n}" aria-label="سورة ${esc(s.name)}، ${s.type}، ${s.count} آية">
    <span class="surah-emblem">${EMBLEM}<span>${toArabicDigits(s.n)}</span></span>
    <span class="surah-names"><strong>${esc(s.name)}</strong><small>${s.type} · ${toArabicDigits(s.count)} آية</small></span>
    ${fav ? '<span class="surah-fav" aria-hidden="true">★</span>' : ""}
  </button>`;
}

export function renderSurahGrid() {
  if (!data) return;
  const q = normalize($("#quranSearch").value.trim());
  const list = data.s.filter((s) =>
    (filter === "all" || s.type === filter) &&
    (!q || normalize(s.name).includes(q) || String(s.n) === q)
  );
  $("#surahGrid").innerHTML = list.length ? list.map(surahCard).join("") : '<p class="message">لا توجد سورة بهذا الاسم</p>';
}

async function runAyahSearch() {
  const box = $("#ayahResults");
  const raw = $("#quranSearch").value.trim();
  const q = normalize(raw);
  const token = ++searchToken;
  if (q.length < 3 || /^\d+$/.test(q)) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  try {
    const [idx] = await Promise.all([loadSearchIndex(), loadQuran()]);
    if (token !== searchToken) return;
    const words = q.split(/\s+/).filter(Boolean);
    const hits = [];
    for (let i = 0; i < idx.length; i++) {
      const t = idx[i];
      if (words.every((w) => t.includes(w))) hits.push(i + 1); // رقم الآية العام
    }
    if (!hits.length) { box.classList.remove("hidden"); box.innerHTML = '<p class="message">لا توجد آيات تحتوي هذه الكلمات</p>'; return; }
    const shown = hits.slice(0, 40).map((g) => {
      const si = data.s.findIndex((s, k) => g >= s.first && (k === 113 || g < data.s[k + 1].first));
      const s = data.s[si];
      const a = g - s.first + 1;
      const text = data.q[si][a - 1] || "";
      return `<button type="button" class="result" data-s="${s.n}" data-a="${a}">
        <span class="result-ref">${esc(s.name)} · الآية ${toArabicDigits(a)}</span>
        <span class="quran-text result-text">${esc(text || "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ")}</span></button>`;
    }).join("");
    box.classList.remove("hidden");
    box.innerHTML = `<h3 class="results-title">نتائج البحث في الآيات: ${toArabicDigits(hits.length)}${hits.length > 40 ? " (أول ٤٠)" : ""}</h3>${shown}`;
  } catch {
    box.classList.remove("hidden");
    box.innerHTML = '<p class="message">تعذّر البحث. حاول مرة أخرى.</p>';
  }
}

/* ---------- القارئ ---------- */
const FONT_SIZES = ["1.3rem", "1.5rem", "1.7rem", "1.95rem", "2.25rem"];
const audio = new Audio();
let cur = null;        // { n, meta, ayahs, tafsir }
let selected = null;   // رقم الآية المحددة (1-based)
let playing = null;    // رقم الآية قيد التشغيل
let repeat = false;
let lastFocus = null;

const isFavAyah = (s, a) => state.favAyahs.some((f) => f.s === s && f.a === a);

export async function openSurah(n, ayah = null) {
  lastFocus = document.activeElement;
  stopAudio();
  const reader = $("#reader");
  reader.classList.remove("hidden");
  document.body.classList.add("no-scroll");
  $("#readerBody").innerHTML = '<div class="spinner" role="status" aria-label="جاري التحميل"></div>';
  $("#readerTitle").textContent = `سورة ${toArabicDigits(n)}`;
  try {
    await loadQuran();
  } catch {
    $("#readerBody").innerHTML = '<div class="error"><p>تعذّر تحميل المصحف. تأكد من الاتصال بالإنترنت لأول مرة.</p><button class="btn-outline" type="button" id="retryReader">إعادة المحاولة</button></div>';
    $("#retryReader").addEventListener("click", () => openSurah(n, ayah));
    return;
  }
  const meta = data.s[n - 1];
  cur = { n, meta, ayahs: data.q[n - 1], tafsir: data.t[n - 1] };
  selected = null;
  $("#readerTitle").textContent = `سورة ${meta.name}`;
  $("#readerMeta").textContent = `${meta.type} · ${toArabicDigits(meta.count)} آية`;
  // آخر قراءة: لو فتح سورة جديدة نبدأها من الآية 1
  if (!state.lastRead || state.lastRead.s !== n) {
    state.lastRead = { s: n, a: 1 };
    persist("lastRead");
    renderLastRead();
  }
  updateReaderFav();
  renderReader();
  hideAyahBar();
  if (ayah) {
    selectAyah(ayah, true);
  } else {
    $("#readerBody").scrollTop = 0;
  }
  $("#readerClose").focus();
}

export function closeReader() {
  stopAudio();
  $("#reader").classList.add("hidden");
  document.body.classList.remove("no-scroll");
  cur = null;
  selected = null;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
  renderSurahGrid();
  window.dispatchEvent(new CustomEvent("rawda:state"));
}

function renderReader() {
  if (!cur) return;
  const { n, meta, ayahs, tafsir } = cur;
  $$("#reader [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
  $("#readerBody").style.setProperty("--qsize", FONT_SIZES[state.fontStep]);
  const mark = (i) => `<span class="ayah-num" aria-hidden="true">﴿${toArabicDigits(i)}﴾</span>`;
  const basmala = meta.basmala ? '<p class="basmala quran-text">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</p>' : "";
  const head = `<div class="cartouche"><span aria-hidden="true">◆ ۞ ◆</span><h3>سورة ${esc(meta.name)}</h3><span aria-hidden="true">◆ ۞ ◆</span></div>${basmala}`;
  let body;
  if (state.view === "mushaf") {
    body = `<div class="mushaf quran-text">${ayahs.map((t, i) => {
      const a = i + 1;
      const cls = "ayah" + (isFavAyah(n, a) ? " faved" : "") + (state.lastRead && state.lastRead.s === n && state.lastRead.a === a && a > 1 ? " marked" : "");
      return `<span class="${cls}" data-a="${a}" tabindex="0" role="button" aria-label="الآية ${a}">${esc(t)} ${mark(a)}</span>`;
    }).join(" ")}</div>`;
  } else {
    body = ayahs.map((t, i) => {
      const a = i + 1;
      const cls = "ayah-block" + (isFavAyah(n, a) ? " faved" : "");
      return `<div class="${cls}" data-a="${a}"><span class="ayah-badge">الآية ${toArabicDigits(a)}</span>
        <span class="ayah quran-text" data-a="${a}" tabindex="0" role="button" aria-label="الآية ${a}">${esc(t)} ${mark(a)}</span>
        <p class="tafsir">${esc(tafsir[i] || "")}</p></div>`;
    }).join("");
  }
  const prev = n > 1 ? data.s[n - 2] : null;
  const next = n < 114 ? data.s[n] : null;
  const nav = `<div class="surah-nav">
    <button type="button" data-surah="${n - 1}" ${prev ? "" : "disabled"}>→ ${prev ? "السابقة: " + esc(prev.name) : ""}</button>
    <button type="button" data-surah="${n + 1}" ${next ? "" : "disabled"}>${next ? "التالية: " + esc(next.name) : ""} ←</button></div>`;
  $("#readerBody").innerHTML = head + body + nav;
  if (selected) applySelection();
  if (playing) applyPlaying(false);
}

function updateReaderFav() {
  if (!cur) return;
  const fav = state.favSurahs.includes(cur.n);
  const b = $("#readerFav");
  b.classList.toggle("on", fav);
  b.setAttribute("aria-pressed", String(fav));
  b.setAttribute("aria-label", fav ? "إزالة السورة من المفضلة" : "إضافة السورة للمفضلة");
}

/* ---------- تحديد آية ---------- */
function selectAyah(a, scroll = false) {
  selected = a;
  applySelection(scroll);
  showAyahBar();
  // مكان الوقف يتبع آخر آية وقف عندها فعلاً (تحديث «آخر قراءة»)
  if (cur && (!state.lastRead || state.lastRead.s !== cur.n || state.lastRead.a !== a)) {
    state.lastRead = { s: cur.n, a };
    persist("lastRead");
    renderLastRead();
  }
}
function applySelection(scroll = false) {
  $$("#readerBody .ayah.selected").forEach((el) => el.classList.remove("selected"));
  if (!selected) return;
  const el = $(`#readerBody .ayah[data-a="${selected}"]`);
  if (el) {
    el.classList.add("selected");
    if (scroll) el.scrollIntoView({ block: "center" });
  }
}
function showAyahBar() {
  if (!cur || !selected) return;
  const bar = $("#ayahBar");
  bar.classList.remove("hidden");
  $("#ayahBarLabel").textContent = `الآية ${toArabicDigits(selected)}`;
  const fav = isFavAyah(cur.n, selected);
  $("#abFav").setAttribute("aria-pressed", String(fav));
  $("#abFav").textContent = fav ? "إزالة المفضلة" : "مفضلة";
  $("#abRepeat").setAttribute("aria-pressed", String(repeat));
  $("#abPlay").textContent = playing === selected && !audio.paused ? "إيقاف" : "استماع";
}
function hideAyahBar() { $("#ayahBar").classList.add("hidden"); }

/* ---------- التلاوة ---------- */
// القارئ المختار: الاسم المشترك أولًا، وإلا الفهرس المحفوظ في القراءة
function reciterIndex() {
  const i = RECITERS.findIndex((r) => sameReciter(r.name, state.reciterName));
  if (i >= 0) return i;
  return RECITERS[state.reciter] ? state.reciter : 0;
}
function audioUrl(n, a) {
  const r = RECITERS[reciterIndex()] || RECITERS[0];
  const global = data.s[n - 1].first + a - 1;
  return `https://cdn.islamic.network/quran/audio/${r.bitrate}/${r.id}/${global}.mp3`;
}
function playAyah(a) {
  if (!cur || a < 1 || a > cur.meta.count) return stopAudio();
  playing = a;
  playingIdx = reciterIndex();
  window.dispatchEvent(new CustomEvent("rawda:ayaudio"));
  const url = audioUrl(cur.n, a);
  cachedAudioSrc(url).then((src) => {
    audio.src = src;
    audio.play().catch(() => {
      toast("التلاوة تحتاج إلى اتصال بالإنترنت");
      stopAudio();
    });
  });
  applyPlaying(true);
  showAyahBar();
}
function applyPlaying(scroll) {
  $$("#readerBody .ayah.playing").forEach((el) => el.classList.remove("playing"));
  $$("#readerBody .ayah-block.playing").forEach((el) => el.classList.remove("playing"));
  if (!playing) return;
  const el = $(`#readerBody .ayah[data-a="${playing}"]`);
  if (el) {
    el.classList.add("playing");
    const block = el.closest(".ayah-block");
    if (block) block.classList.add("playing");
    if (scroll) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}
export function stopAudio() {
  audio.pause();
  audio.removeAttribute("src");
  playing = null;
  $$("#readerBody .ayah.playing").forEach((el) => el.classList.remove("playing"));
  if (!$("#ayahBar").classList.contains("hidden")) showAyahBar();
}
audio.addEventListener("ended", () => {
  if (!cur || !playing) return;
  playAyah(repeat ? playing : playing + 1);
});
audio.addEventListener("error", () => { if (playing) { toast("تعذّر تشغيل التلاوة. تأكد من الإنترنت"); stopAudio(); } });

/* ---------- المتابعة (آخر قراءة) ---------- */
export function lastReadHTML(extraClass = "") {
  const l = state.lastRead;
  if (!l || !data) return "";
  const m = data.s[l.s - 1];
  return `<div class="continue-info ${extraClass}"><span class="continue-label">متابعة القراءة</span>
    <strong>سورة ${esc(m.name)} · الآية ${toArabicDigits(l.a)}</strong></div>
    <button class="btn" type="button" data-resume="1">أكمل القراءة ←</button>`;
}
export function renderLastRead() {
  const bar = $("#lastReadBar");
  if (!state.lastRead || !data) { bar.classList.add("hidden"); return; }
  bar.innerHTML = lastReadHTML();
  bar.classList.remove("hidden");
}
export function resume() {
  if (state.lastRead) openSurah(state.lastRead.s, state.lastRead.a > 1 ? state.lastRead.a : null);
}

/* ---------- ربط الأحداث ---------- */
export function initQuran() {
  $("#reciterSelect").innerHTML = RECITERS.map((r, i) => `<option value="${i}">${esc(r.name)}</option>`).join("");
  $("#reciterSelect").value = String(reciterIndex());

  $("#quranSearch").addEventListener("input", () => { renderSurahGrid(); runAyahSearch(); });
  $$(".chip[data-filter]").forEach((c) => c.addEventListener("click", () => {
    filter = c.dataset.filter;
    $$(".chip[data-filter]").forEach((x) => { x.classList.toggle("active", x === c); x.setAttribute("aria-pressed", String(x === c)); });
    renderSurahGrid();
  }));
  $("#surahGrid").addEventListener("click", (e) => { const c = e.target.closest("[data-num]"); if (c) openSurah(Number(c.dataset.num)); });
  $("#quickSurahs").addEventListener("click", (e) => { const c = e.target.closest("[data-num]"); if (c) openSurah(Number(c.dataset.num)); });
  $("#ayahResults").addEventListener("click", (e) => { const c = e.target.closest("[data-s]"); if (c) openSurah(Number(c.dataset.s), Number(c.dataset.a)); });
  $("#lastReadBar").addEventListener("click", (e) => { if (e.target.closest("[data-resume]")) resume(); });

  $("#readerClose").addEventListener("click", closeReader);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#reader").classList.contains("hidden")) closeReader();
    // إبقاء التركيز داخل القارئ
    if (e.key === "Tab" && !$("#reader").classList.contains("hidden")) {
      const f = $$("#reader button:not([disabled]), #reader select, #reader [tabindex='0']").filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $("#readerFav").addEventListener("click", () => {
    if (!cur) return;
    const i = state.favSurahs.indexOf(cur.n);
    if (i >= 0) state.favSurahs.splice(i, 1); else state.favSurahs.push(cur.n);
    persist("favSurahs");
    updateReaderFav();
    toast(i >= 0 ? "أُزيلت من المفضلة" : "أُضيفت إلى المفضلة ★");
  });
  $$("#reader [data-view]").forEach((b) => b.addEventListener("click", () => { state.view = b.dataset.view; persist("view"); const top = $("#readerBody").scrollTop; renderReader(); $("#readerBody").scrollTop = top; }));
  $("#fontPlus").addEventListener("click", () => { state.fontStep = Math.min(4, state.fontStep + 1); persist("fontStep"); renderReader(); });
  $("#fontMinus").addEventListener("click", () => { state.fontStep = Math.max(0, state.fontStep - 1); persist("fontStep"); renderReader(); });
  $("#reciterSelect").addEventListener("change", () => {
    const i = Number($("#reciterSelect").value);
    state.reciter = i;
    state.reciterName = (RECITERS[i] || RECITERS[0]).name;
    persist("reciter"); persist("reciterName");
    window.dispatchEvent(new CustomEvent("rawda:reciterchange"));
  });

  // لو اتغيّر القارئ من صفحة الاستماع، نحدّث الاختيار هنا برضه
  window.addEventListener("rawda:reciterchange", () => {
    const i = reciterIndex();
    const sel = $("#reciterSelect");
    if (sel && sel.value !== String(i)) sel.value = String(i);
    if (playing && playingIdx !== i) playAyah(playing); // نفس الآية بالصوت الجديد
  });

  $("#rdSpeed").addEventListener("change", () => {
    audio.playbackRate = Number($("#rdSpeed").value) || 1;
  });
  $("#rdPlayAll").addEventListener("click", () => {
    if (!cur) return;
    playAyah(selected || 1);
    applyPlaying(true);
  });
  $("#rdToListen").addEventListener("click", () => {
    if (!cur) return;
    window.dispatchEvent(new CustomEvent("rawda:tolisten", { detail: { surah: cur.n } }));
  });

  $("#readerBody").addEventListener("click", (e) => {
    const nav = e.target.closest("[data-surah]");
    if (nav && !nav.disabled) return openSurah(Number(nav.dataset.surah));
    const ay = e.target.closest(".ayah[data-a]");
    if (ay) selectAyah(Number(ay.dataset.a));
  });
  $("#readerBody").addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".ayah[data-a]")) { e.preventDefault(); selectAyah(Number(e.target.dataset.a)); }
  });

  $("#abPlay").addEventListener("click", () => {
    if (!selected) return;
    if (playing === selected && !audio.paused) stopAudio(); else playAyah(selected);
  });
  $("#abRepeat").addEventListener("click", () => { repeat = !repeat; $("#abRepeat").setAttribute("aria-pressed", String(repeat)); toast(repeat ? "تكرار الآية" : "إلغاء التكرار"); });
  $("#abCopy").addEventListener("click", () => {
    if (!cur || !selected) return;
    copyText(`${cur.ayahs[selected - 1] || "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"} ﴿${toArabicDigits(selected)}﴾ — سورة ${cur.meta.name}`);
  });
  $("#abShare").addEventListener("click", () => {
    if (!cur || !selected) return;
    shareAyah({ text: cur.ayahs[selected - 1] || "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ", surahName: cur.meta.name, ayahNum: selected });
  });
  $("#abMark").addEventListener("click", () => {
    if (!cur || !selected) return;
    state.lastRead = { s: cur.n, a: selected };
    persist("lastRead");
    renderLastRead();
    renderReader();
    toast(`تم حفظ مكان القراءة: الآية ${toArabicDigits(selected)}`);
  });
  $("#abFav").addEventListener("click", () => {
    if (!cur || !selected) return;
    const i = state.favAyahs.findIndex((f) => f.s === cur.n && f.a === selected);
    if (i >= 0) state.favAyahs.splice(i, 1); else state.favAyahs.push({ s: cur.n, a: selected });
    persist("favAyahs");
    renderReader();
    showAyahBar();
    toast(i >= 0 ? "أُزيلت الآية من المفضلة" : "أُضيفت الآية إلى المفضلة ★");
  });

  // تحميل المصحف في الخلفية بعد أول رسم
  const warm = () => {
    $("#quranStatus").innerHTML = '<div class="spinner" role="status" aria-label="جاري تحميل المصحف"></div>';
    loadQuran().then(() => {
      $("#quranStatus").innerHTML = "";
      renderSurahGrid();
      renderLastRead();
      window.dispatchEvent(new CustomEvent("rawda:state"));
    }).catch(() => {
      $("#quranStatus").innerHTML = '<div class="error"><p>تعذّر تحميل المصحف. تأكد من الاتصال بالإنترنت لأول مرة فقط.</p><button class="btn-outline" type="button" id="retryQuran">إعادة المحاولة</button></div>';
      $("#retryQuran").addEventListener("click", warm);
    });
  };
  warm();
}
