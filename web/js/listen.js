// الاستماع: المصحف كاملًا بصوت المشايخ + الإذاعات القرآنية المباشرة
import { $, $$, esc, load, save, toArabicDigits, sameReciter, toast, cachedAudioSrc } from "./util.js";
import { state, persist } from "./store.js";
import { loadQuran, getSurahMeta, openSurah } from "./quran.js";
import { RECITERS_FULL } from "../data/reciters.js";
import { RADIOS } from "../data/radios.js";
import { dlButtonHTML, isSaved } from "./downloads.js";

const LS = "rawda-listen";
const audio = new Audio();
audio.preload = "none";

let reciters = RECITERS_FULL.slice();
let idx = 0;
let mode = "surah";
let surah = 1;
let radioIdx = -1;
let playing = false;
let search = "";
let metaReady = false;

const pad3 = (n) => String(n).padStart(3, "0");
const ar = (n) => toArabicDigits(n);
const mmss = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) return "٠:٠٠";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${ar(m)}:${String(s).padStart(2, "0").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])}`;
};

const reciter = () => reciters[idx] || reciters[0];

// القارئ المشترك: نختاره بالاسم، وبالسيرفر كخطة تانية للبيانات القديمة
function resolveIdx() {
  if (state.reciterName) {
    const i = reciters.findIndex((r) => sameReciter(r.name, state.reciterName));
    if (i >= 0) return i;
  }
  if (state.reciterServer) {
    const j = reciters.findIndex((r) => r.server === state.reciterServer);
    if (j >= 0) return j;
  }
  return -1;
}

// نحفظ الاسم المشترك بعد ما نعرف القارئ
function commitReciter() {
  const r = reciter();
  if (!r) return;
  state.reciterName = r.name;
  state.reciterServer = r.server;
  persist("reciterName"); persist("reciterServer");
  save(LS, { server: r.server, surah, name: r.name });
}
const surahUrl = (n) => `${reciter().server}${pad3(n)}.mp3`;

function surahName(n) {
  const m = getSurahMeta(n);
  return m ? m.name : `سورة ${ar(n)}`;
}
function surahCount(n) {
  const m = getSurahMeta(n);
  return m ? m.count : 0;
}

/* ---------- بناء القوائم ---------- */
function fillReciters() {
  const sel = $("#reciterPick");
  sel.innerHTML = reciters.map((r, i) => `<option value="${i}">${esc(r.name)}</option>`).join("");
  sel.value = String(idx);
  const r = reciter();
  $("#reciterMeta").textContent = `${(r.rewaya || "حفص عن عاصم").replace(/\s+-\s+/g, " · ")} · ${ar(114)} سورة`;
  const c = $("#listenCount");
  if (c) c.textContent = ar(reciters.length);
}

function renderSurahs() {
  const q = search.trim();
  const items = [];
  for (let n = 1; n <= 114; n++) {
    const name = surahName(n);
    if (q && !name.includes(q) && String(n) !== q) continue;
    items.push(n);
  }
  const box = $("#listenList");
  if (!items.length) { box.innerHTML = '<p class="message">لا توجد سورة بهذا الاسم</p>'; return; }
  box.innerHTML = items.map((n) => {
    const isCur = mode === "surah" && surah === n && playing;
    const url = surahUrl(n);
    return `<div class="ls-item${isCur ? " playing" : ""}" data-surah="${n}" data-url="${esc(url)}">
      <span class="ls-num">${ar(n)}</span>
      <button type="button" class="ls-names" data-open="${n}" style="background:none;border:none;padding:0;text-align:start;color:inherit;cursor:pointer">
        <strong>${esc(surahName(n))}</strong><small>${ar(surahCount(n))} آية</small>
      </button>
      ${dlButtonHTML({ url, surah: n, reciter: reciter().name })}
      <button type="button" class="ls-play" data-play="${n}" aria-label="تشغيل ${esc(surahName(n))}">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
      </button>
    </div>`;
  }).join("");
}

function renderRadios() {
  const box = $("#radioList");
  box.innerHTML = RADIOS.map((r, i) => {
    const isCur = mode === "radio" && radioIdx === i && playing;
    return `<div class="ls-item${isCur ? " playing" : ""}" data-radio="${i}">
      <span class="ls-num">۞</span>
      <div class="ls-names"><strong style="font-family:var(--font-ui);font-size:1rem">${esc(r.name)}</strong><small><span class="ls-live">بث مباشر</span></small></div>
      <button type="button" class="ls-play" data-play-radio="${i}" aria-label="تشغيل إذاعة ${esc(r.name)}">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
      </button>
    </div>`;
  }).join("");
}

/* ---------- المشغل ---------- */
function setToggleIcon() {
  const b = $("#pbToggle");
  b.innerHTML = playing
    ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  b.setAttribute("aria-label", playing ? "إيقاف مؤقت" : "تشغيل");
}

// شريط التشغيل بيعرض اسم القارئ، فنحدّثه لما الاختيار يتغيّر وهو ظاهر
function refreshPlayerLabel() {
  if ($("#playerBar") && !$("#playerBar").classList.contains("hidden")) updatePlayerText();
}

function showPlayer() { $("#playerBar").classList.remove("hidden"); document.body.classList.add("has-player"); }

function updatePlayerText() {
  if (mode === "radio") {
    const r = RADIOS[radioIdx];
    $("#pbCover").textContent = "۞";
    $("#pbTitle").textContent = r ? r.name : "إذاعة";
    $("#pbSub").textContent = "بث مباشر · mp3quran.net";
    $("#pbSeek").disabled = true;
    $("#pbSeek").value = 0;
    $("#pbTime").textContent = "مباشر";
  } else {
    $("#pbCover").textContent = ar(surah);
    $("#pbTitle").textContent = `سورة ${surahName(surah)}`;
    $("#pbSub").textContent = isSaved(surahUrl(surah)) ? `${reciter().name} · محفوظة على الجهاز` : reciter().name;
    $("#pbSeek").disabled = false;
  }
}

function markPlaying() {
  $$("#listenList .ls-item").forEach((el) => el.classList.toggle("playing", mode === "surah" && Number(el.dataset.surah) === surah && playing));
  $$("#radioList .ls-item").forEach((el) => el.classList.toggle("playing", mode === "radio" && Number(el.dataset.radio) === radioIdx && playing));
}

function setMediaSession() {
  if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
  try {
    if (mode === "radio") {
      navigator.mediaSession.metadata = new MediaMetadata({ title: RADIOS[radioIdx]?.name || "إذاعة قرآنية", artist: "هدوء", album: "إذاعات قرآنية" });
    } else {
      navigator.mediaSession.metadata = new MediaMetadata({ title: `سورة ${surahName(surah)}`, artist: reciter().name, album: "القرآن الكريم" });
    }
  } catch { /* غير مدعوم */ }
}

export function playSurah(n) {
  mode = "surah";
  surah = Math.min(114, Math.max(1, n));
  const r = reciter();
  const url = surahUrl(surah);
  showPlayer();
  updatePlayerText();
  setMediaSession();
  save(LS, { server: r.server, surah, name: r.name });
  cachedAudioSrc(url).then((src) => {
    audio.src = src;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {
      toast(isSaved(url) ? "تعذّر تشغيل التلاوة" : "التلاوة تحتاج اتصالًا بالإنترنت — حمّل السورة للاستماع بدون نت");
      playing = false; setToggleIcon(); markPlaying();
    });
  });
}

export function playRadio(i) {
  mode = "radio";
  radioIdx = i;
  const r = RADIOS[i];
  if (!r) return;
  showPlayer();
  updatePlayerText();
  setMediaSession();
  cachedAudioSrc(r.url).then((src) => {
    audio.src = src;
    const p = audio.play();
    if (p && p.catch) p.catch(() => { toast("تعذّر تشغيل الإذاعة"); playing = false; setToggleIcon(); });
  });
}

export function pauseListen() {
  if (!audio.paused) audio.pause();
}

export function openListenAndPlay(n) {
  if (location.hash !== "#listen") location.hash = "#listen";
  setTimeout(() => playSurah(n), 60);
}

/* ---------- تحميل قائمة القراء الكاملة ---------- */
function applyReciters(list) {
  const seen = new Set(reciters.map((r) => r.server));
  const merged = reciters.slice();
  for (const r of list) if (!seen.has(r.server)) merged.push(r);
  reciters = merged;
  const cur = load(LS, null);
  let keep = resolveIdx();
  if (keep < 0 && cur && cur.server) keep = reciters.findIndex((r) => r.server === cur.server);
  idx = keep >= 0 ? keep : Math.min(idx, reciters.length - 1);
  commitReciter();
  fillReciters();
}

async function refreshReciters() {
  const cached = load("rawda-reciters", null);
  const WEEK = 7 * 86400000;
  if (cached && cached.list && Date.now() - cached.ts < WEEK) { applyReciters(cached.list); return; }
  try {
    const res = await fetch("https://mp3quran.net/api/v3/reciters?language=ar");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const json = await res.json();
    const list = [];
    for (const rec of json.reciters || []) {
      const mos = (rec.moshaf || []).filter((m) => m.surah_total === 114);
      if (!mos.length) continue;
      const pick = mos.find((m) => m.name.includes("حفص") && m.name.includes("مرتل")) || mos.find((m) => m.name.includes("حفص")) || mos[0];
      list.push({ name: rec.name, server: pick.server, rewaya: pick.name, list: pick.surah_list });
    }
    if (list.length) {
      save("rawda-reciters", { ts: Date.now(), list });
      applyReciters(list);
    }
  } catch { /* نكمل بالقائمة المضمّنة */ }
}

/* ---------- الأحداث ---------- */
export async function initListen() {
  const saved = load(LS, null);
  if (saved && saved.surah) surah = saved.surah;
  const shared = resolveIdx();
  if (shared >= 0) idx = shared;
  else if (saved && saved.server) {
    const i = reciters.findIndex((r) => r.server === saved.server);
    if (i >= 0) idx = i;
  }
  commitReciter(); // نحوّل أي بيانات قديمة (سيرفر بس) لاسم مشترك
  fillReciters();
  renderSurahs();
  renderRadios();

  loadQuran().then(() => {
    metaReady = true;
    renderSurahs();
    updatePlayerText();
  }).catch(() => {});

  $("#reciterPick").addEventListener("change", (e) => {
    idx = Number(e.target.value);
    fillReciters();
    commitReciter();
    renderSurahs();
    refreshPlayerLabel();
    window.dispatchEvent(new CustomEvent("rawda:reciterchange"));
    if (playing && mode === "surah") playSurah(surah);
  });

  // لو اتغيّر القارئ من القارئ (صفحة القراءة)، نمشي عليه هنا كمان
  window.addEventListener("rawda:reciterchange", () => {
    const i = resolveIdx();
    if (i < 0 || i === idx) return;
    idx = i;
    fillReciters();
    renderSurahs();
    refreshPlayerLabel();
    if (playing && mode === "surah") playSurah(surah);
  });

  $("#listenSearch").addEventListener("input", (e) => { search = e.target.value; renderSurahs(); });

  $$("[data-listen-tab]").forEach((b) => b.addEventListener("click", () => {
    const tab = b.dataset.listenTab;
    $$("[data-listen-tab]").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); x.setAttribute("aria-selected", String(x === b)); });
    const isRadio = tab === "radio";
    const isDownloads = tab === "downloads";
    $("#listenList").classList.toggle("hidden", isRadio || isDownloads);
    $("#radioList").classList.toggle("hidden", !isRadio);
    $("#reciterPanel").classList.toggle("hidden", isRadio || isDownloads);
    $("#downloadsPanel").classList.toggle("hidden", !isDownloads);
  }));

  $("#listenList").addEventListener("click", (e) => {
    const play = e.target.closest("[data-play]");
    if (play) return playSurah(Number(play.dataset.play));
    const open = e.target.closest("[data-open]");
    if (open) return openSurah(Number(open.dataset.open));
  });

  $("#radioList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-play-radio]");
    if (b) return playRadio(Number(b.dataset.playRadio));
    const row = e.target.closest("[data-radio]");
    if (row) return playRadio(Number(row.dataset.radio));
  });

  $("#listenPlayAll").addEventListener("click", () => playSurah(1));

  $("#pbToggle").addEventListener("click", () => {
    if (audio.paused) { const p = audio.play(); if (p && p.catch) p.catch(() => {}); }
    else audio.pause();
  });
  $("#pbNext").addEventListener("click", () => {
    if (mode === "surah") playSurah(surah < 114 ? surah + 1 : 1);
    else playRadio((radioIdx + 1) % RADIOS.length);
  });
  $("#pbClose").addEventListener("click", () => {
    audio.pause();
    audio.removeAttribute("src");
    $("#playerBar").classList.add("hidden");
    document.body.classList.remove("has-player");
  });
  $("#pbSeek").addEventListener("input", (e) => {
    if (mode !== "surah" || !Number.isFinite(audio.duration)) return;
    audio.currentTime = (Number(e.target.value) / 1000) * audio.duration;
  });

  audio.addEventListener("play", () => { playing = true; setToggleIcon(); markPlaying(); updatePlayerText(); });
  audio.addEventListener("pause", () => { playing = false; setToggleIcon(); markPlaying(); });
  audio.addEventListener("ended", () => {
    if (mode === "surah" && surah < 114) playSurah(surah + 1);
    else { playing = false; setToggleIcon(); markPlaying(); }
  });
  audio.addEventListener("error", () => { if (audio.src) { playing = false; setToggleIcon(); markPlaying(); } });
  audio.addEventListener("timeupdate", () => {
    if (mode !== "surah") return;
    const d = audio.duration;
    if (Number.isFinite(d) && d > 0) {
      $("#pbSeek").value = String(Math.round((audio.currentTime / d) * 1000));
      $("#pbTime").textContent = `${mmss(audio.currentTime)} / ${mmss(d)}`;
    }
  });
  audio.addEventListener("durationchange", () => {
    if (mode !== "surah") return;
    const d = audio.duration;
    if (Number.isFinite(d) && d > 0) $("#pbTime").textContent = `${mmss(audio.currentTime)} / ${mmss(d)}`;
  });

  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => { audio.play(); });
      navigator.mediaSession.setActionHandler("pause", () => audio.pause());
      navigator.mediaSession.setActionHandler("nexttrack", () => { if (mode === "surah") playSurah(surah < 114 ? surah + 1 : 1); });
      navigator.mediaSession.setActionHandler("previoustrack", () => { if (mode === "surah") playSurah(surah > 1 ? surah - 1 : 1); });
    } catch { /* غير مدعوم */ }
  }

  // لو القارئ شغّل تلاوة آية، نوقف مشغل الاستماع
  window.addEventListener("rawda:ayaudio", () => pauseListen());
  window.addEventListener("rawda:tolisten", (e) => openListenAndPlay(e.detail && e.detail.surah ? e.detail.surah : 1));

  // نحدّث قائمة القراء من الشبكة أول مرة تُفتح فيها صفحة الاستماع فقط
  let opened = false;
  window.addEventListener("rawda:listenopen", () => {
    if (opened) return;
    opened = true;
    refreshReciters();
  });
}
