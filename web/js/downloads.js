// التحميلات: حفظ صوت السور على الجهاز للاستماع بدون إنترنت
import { $, $$, esc, load, save, toArabicDigits, toast } from "./util.js";
import { getSurahMeta } from "./quran.js";

const CACHE = "hudoo-audio-1";          // نفس الاسم المستخدم في sw.js
const META_KEY = "rawda-audio-downloads"; // { url: { surah, name, reciter, size, ts } }

let meta = load(META_KEY, null);
if (!meta || typeof meta !== "object") meta = {};

const jobs = new Map(); // url -> { ctrl, received, total }

const ar = (n) => toArabicDigits(n);

const DL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5v10.5"/><path d="M8 10.5 12 14.5 16 10.5"/><path d="M4.5 19h15"/></svg>';
const OK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7"/></svg>';
const TRASH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.8a.8.8 0 0 1 .8-.8h4.4a.8.8 0 0 1 .8.8V7M6.6 7l.8 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.4 7"/><path d="M10 11v6M14 11v6"/></svg>';

/* ---------- أدوات ---------- */
function fmtMB(bytes) {
  const mb = bytes / (1024 * 1024);
  const txt = mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
  return `${ar(txt.replace(".", "٫"))} م.ب`;
}

function surahName(n) {
  const m = getSurahMeta(n);
  return m ? m.name : `سورة ${ar(n)}`;
}
function surahCount(n) {
  const m = getSurahMeta(n);
  return m ? m.count : 0;
}

export const isSaved = (url) => !!meta[url];
export const savedCount = () => Object.keys(meta).length;
export const savedBytes = () => Object.values(meta).reduce((sum, m) => sum + (m.size || 0), 0);

/* ---------- زر التحميل في صف السورة ---------- */
export function dlButtonHTML({ url, surah, reciter }) {
  const job = jobs.get(url);
  const saved = !!meta[url];
  const cls = saved ? " is-saved" : job ? " is-busy" : "";
  const inner = saved ? OK_ICON : job ? `<span class="ls-dl-pct">${ar(jobPct(job))}٪</span>` : DL_ICON;
  const label = saved ? `سورة ${surahName(surah)} محفوظة على الجهاز` : `تحميل سورة ${surahName(surah)} للاستماع بدون إنترنت`;
  return `<button type="button" class="ls-dl${cls}" data-dl="${esc(url)}" data-surah="${surah}" data-reciter="${esc(reciter || "")}" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
}

const jobPct = (job) => (job && job.total ? Math.min(99, Math.round((job.received / job.total) * 100)) : 0);

function subText(n, url) {
  const job = jobs.get(url);
  const base = `${ar(surahCount(n))} آية`;
  if (job) {
    const pct = jobPct(job);
    const sizes = job.total
      ? ` · ${fmtMB(job.received)} من ${fmtMB(job.total)}`
      : job.received ? ` · ${fmtMB(job.received)}` : "";
    return `جارٍ التحميل ${ar(pct)}٪${sizes}`;
  }
  if (meta[url]) return `${base} · محفوظة ${fmtMB(meta[url].size || 0)}`;
  return base;
}

function paintRow(row) {
  const url = row.dataset.url;
  const n = Number(row.dataset.surah);
  if (!url || !n) return;
  const btn = row.querySelector("[data-dl]");
  const job = jobs.get(url);
  const saved = !!meta[url];
  if (btn) {
    const cls = saved ? " is-saved" : job ? " is-busy" : "";
    btn.className = `ls-dl${cls}`;
    btn.innerHTML = saved ? OK_ICON : job ? `<span class="ls-dl-pct">${ar(jobPct(job))}٪</span>` : DL_ICON;
    const label = saved ? `سورة ${surahName(n)} محفوظة على الجهاز` : `تحميل سورة ${surahName(n)} للاستماع بدون إنترنت`;
    btn.setAttribute("aria-label", label);
    btn.title = label;
  }
  const small = row.querySelector(".ls-names small");
  if (small) small.textContent = subText(n, url);
}

function refreshByUrl(url) {
  $$("#listenList [data-surah]").forEach((row) => { if (row.dataset.url === url) paintRow(row); });
}

export function refreshRows() {
  $$("#listenList [data-surah]").forEach(paintRow);
}

/* ---------- لوحة التحميلات ---------- */
function renderPanel() {
  const list = $("#dlList");
  const summary = $("#dlSummary");
  const clearBtn = $("#dlClear");
  if (!list || !summary) return;

  const entries = Object.entries(meta).sort((a, b) => (a[1].surah || 0) - (b[1].surah || 0) || String(a[1].reciter).localeCompare(String(b[1].reciter)));
  const total = savedBytes();

  list.innerHTML = entries.length
    ? entries.map(([url, m]) => `<div class="dl-item">
        <span class="ls-num">${ar(m.surah)}</span>
        <div class="dl-info">
          <strong>سورة ${esc(m.name || surahName(m.surah))}</strong>
          <small>${esc(m.reciter || "")} · ${fmtMB(m.size || 0)}</small>
        </div>
        <button type="button" class="dl-del" data-del="${esc(url)}" aria-label="حذف سورة ${esc(m.name || surahName(m.surah))} من الجهاز">${TRASH_ICON}</button>
      </div>`).join("")
    : '<p class="dl-empty">لسه مفيش سور محمّلة. اضغط علامة التحميل ⤓ جنب أي سورة في تاب «السور».</p>';

  summary.textContent = entries.length
    ? `${ar(entries.length)} سورة محفوظة · ${fmtMB(total)} على جهازك`
    : "حمّل السور اللي بتسمعها كتير واسمَعها بدون إنترنت.";

  if (clearBtn) clearBtn.classList.toggle("hidden", !entries.length);

}

/* ---------- التحميل والحذف ---------- */
async function startDownload(url, surah, reciter) {
  if (!url || meta[url] || jobs.has(url)) return;
  if (navigator.onLine === false) { toast("محتاج اتصال بالإنترنت عشان تحمّل السورة"); return; }

  const job = { ctrl: new AbortController(), received: 0, total: 0 };
  jobs.set(url, job);
  refreshByUrl(url);

  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const res = await fetch(url, { signal: job.ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    job.total = Number(res.headers.get("content-length")) || 0;

    let blob;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      const chunks = [];
      let lastPaint = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        job.received += value.length;
        const now = Date.now();
        if (now - lastPaint > 150) { lastPaint = now; refreshByUrl(url); }
      }
      blob = new Blob(chunks, { type: "audio/mpeg" });
    } else {
      blob = await res.blob();
      job.received = blob.size;
    }
    if (!blob.size) throw new Error("empty");

    const cache = await caches.open(CACHE);
    await cache.put(url, new Response(blob, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(blob.size),
        "Accept-Ranges": "bytes"
      }
    }));

    meta[url] = { surah, name: surahName(surah), reciter: reciter || "", size: blob.size, ts: Date.now() };
    save(META_KEY, meta);
    toast(`تم تحميل سورة ${surahName(surah)} · ${fmtMB(blob.size)}`);
  } catch (err) {
    if (err && err.name === "AbortError") toast("تم إلغاء التحميل");
    else toast("تعذّر تحميل السورة، جرّب تاني");
  } finally {
    jobs.delete(url);
    refreshByUrl(url);
    renderPanel();
  }
}

async function removeOne(url) {
  const m = meta[url];
  try {
    const cache = await caches.open(CACHE);
    await cache.delete(url);
  } catch { /* الكاش غير متاح */ }
  delete meta[url];
  save(META_KEY, meta);
  refreshByUrl(url);
  renderPanel();
  if (m) toast(`تم حذف سورة ${m.name || surahName(m.surah)} من الجهاز`);
}

async function clearAll() {
  const urls = Object.keys(meta);
  if (!urls.length) return;
  try {
    const cache = await caches.open(CACHE);
    await Promise.all(urls.map((u) => cache.delete(u)));
  } catch { /* الكاش غير متاح */ }
  meta = {};
  save(META_KEY, meta);
  refreshRows();
  renderPanel();
  toast("تم مسح كل السور المحمّلة");
}

// لو المتصفح مسح الملفات من نفسه (ضغط مساحة)، نشيلها من القائمة كمان
async function prune() {
  if (!("caches" in window)) return;
  try {
    const cache = await caches.open(CACHE);
    const keys = await cache.keys();
    const have = new Set(keys.map((r) => r.url));
    let changed = false;
    for (const url of Object.keys(meta)) {
      if (!have.has(url)) { delete meta[url]; changed = true; }
    }
    if (changed) { save(META_KEY, meta); refreshRows(); renderPanel(); }
  } catch { /* تجاهل */ }
}

/* ---------- التشغيل ---------- */
export function initDownloads() {
  if (!$("#downloadsPanel")) return;

  document.addEventListener("click", (e) => {
    const dl = e.target.closest("[data-dl]");
    if (dl) {
      e.preventDefault();
      const url = dl.dataset.dl;
      const job = jobs.get(url);
      if (job) { job.ctrl.abort(); return; }
      if (meta[url]) { toast("السورة محفوظة — تحذفها من تاب «التحميلات»"); return; }
      startDownload(url, Number(dl.dataset.surah), dl.dataset.reciter || "");
      return;
    }
    const del = e.target.closest("[data-del]");
    if (del) { e.preventDefault(); removeOne(del.dataset.del); }
  });

  const clearBtn = $("#dlClear");
  if (clearBtn) clearBtn.addEventListener("click", clearAll);

  window.addEventListener("rawda:reciterchange", refreshRows);
  window.addEventListener("rawda:listenopen", () => { refreshRows(); renderPanel(); });
  window.addEventListener("online", refreshRows);

  refreshRows();
  renderPanel();
  prune();
}
