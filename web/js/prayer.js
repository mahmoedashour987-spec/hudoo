// مواقيت الصلاة: مدن أو موقع الجهاز، حفظ الشهر كامل ليعمل بدون إنترنت
import { $, esc, load, save, toArabicDigits } from "./util.js";
import { state, persist } from "./store.js";
import { CITIES, METHODS } from "../data/cities.js";

const PRAYERS = [
  { key: "Fajr", name: "الفجر" },
  { key: "Sunrise", name: "الشروق", info: true },
  { key: "Dhuhr", name: "الظهر" },
  { key: "Asr", name: "العصر" },
  { key: "Maghrib", name: "المغرب" },
  { key: "Isha", name: "العشاء" }
];
const API = "https://api.aladhan.com/v1";

let month = null;    // { tz, methodName, days: { "DD-MM-YYYY": {Fajr:"HH:MM",...} } }
let current = null;  // تم حسابه للعرض: { today, tomorrow, tz, methodName }
let timer = null;
let loadSeq = 0;

const cityById = (id) => CITIES.find((c) => c.id === id) || CITIES[0];
const locKey = () => (state.loc.type === "geo" ? `geo:${state.loc.lat},${state.loc.lon}` : `city:${state.loc.id}`);
const locLabel = () => (state.loc.type === "geo" ? "موقعك الحالي" : cityById(state.loc.id).name);

function effectiveMethod() {
  if (state.method !== "auto") return Number(state.method);
  if (state.loc.type === "city") return cityById(state.loc.id).method;
  return null; // الـAPI يختار حسب الموقع
}

// تاريخ ووقت المدينة نفسها (وليس جهاز المستخدم)
function nowIn(tz) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date());
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  return { y: g("year"), m: g("month"), d: g("day"), secs: g("hour") * 3600 + g("minute") * 60 + g("second") };
}
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (y, m, d) => `${pad(d)}-${pad(m)}-${y}`;

function cacheKey(y, m) { return `rawda-cal:${locKey()}:${effectiveMethod() ?? "auto"}:${y}-${pad(m)}`; }

async function fetchMonth(y, m) {
  const key = cacheKey(y, m);
  const cached = load(key, null);
  if (cached) return cached;
  const method = effectiveMethod();
  const qs = method ? `&method=${method}` : "";
  let url;
  if (state.loc.type === "geo") {
    url = `${API}/calendar/${y}/${m}?latitude=${state.loc.lat}&longitude=${state.loc.lon}${qs}`;
  } else {
    const c = cityById(state.loc.id);
    url = c.lat !== undefined
      ? `${API}/calendar/${y}/${m}?latitude=${c.lat}&longitude=${c.lon}${qs}`
      : `${API}/calendarByCity/${y}/${m}?city=${encodeURIComponent(c.city)}&country=${encodeURIComponent(c.country)}${qs}`;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const json = await res.json();
  if (json.code !== 200 || !Array.isArray(json.data) || !json.data.length) throw new Error("API");
  const days = {};
  for (const d of json.data) {
    const t = {};
    for (const p of PRAYERS) t[p.key] = String(d.timings[p.key]).slice(0, 5);
    days[d.date.gregorian.date] = t;
  }
  const out = { tz: json.data[0].meta.timezone, methodId: json.data[0].meta.method.id, methodName: json.data[0].meta.method.name, days };
  // نحذف الشهور القديمة فقط: نحتفظ بالشهر الحالي والشهر الجاي
  const nowD = new Date();
  const keepFrom = `${nowD.getFullYear()}-${pad(nowD.getMonth() + 1)}`;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("rawda-cal:") && k !== key) {
      const ym = k.slice(-7);
      if (ym < keepFrom) { localStorage.removeItem(k); i--; }
    }
  }
  save(key, out);
  return out;
}

// نجيب شهر كمان في الخلفية، عشان أول الشهر يشتغل بدون إنترنت
function prefetchNextMonth() {
  const d = new Date();
  const y = d.getFullYear(), m = d.getMonth() + 1;
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  try { if (load(cacheKey(ny, nm), null)) return; } catch { /* تجاهل */ }
  fetchMonth(ny, nm).catch(() => { /* لو النت قطع، نجرب بعدين */ });
}

async function loadToday() {
  const seq = ++loadSeq;
  const dev = new Date();
  let md = await fetchMonth(dev.getFullYear(), dev.getMonth() + 1);
  const n = nowIn(md.tz);
  if (n.m !== dev.getMonth() + 1) md = await fetchMonth(n.y, n.m);
  const key = dayKey(n.y, n.m, n.d);
  const today = md.days[key];
  if (!today) throw new Error("no day");
  // غدًا (لحساب الفجر القادم بعد العشاء)
  const t = new Date(Date.UTC(n.y, n.m - 1, n.d + 1));
  let tomorrow = md.days[dayKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())];
  if (!tomorrow) {
    try {
      const next = await fetchMonth(t.getUTCFullYear(), t.getUTCMonth() + 1);
      tomorrow = next.days[dayKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())];
    } catch { /* نكمل بدون غدًا */ }
  }
  if (seq !== loadSeq) return null;
  const ar = METHODS.find((x) => x.id === md.methodId);
  current = { today, tomorrow: tomorrow || today, tz: md.tz, methodName: ar ? ar.name : md.methodName };
  return current;
}

const toSecs = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 3600 + m * 60; };
export function fmt12(hhmm) {
  let [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "م" : "ص";
  h = h % 12 || 12;
  return `${toArabicDigits(h)}:${toArabicDigits(pad(m))} ${suffix}`;
}

export function nextPrayer() {
  if (!current) return null;
  const n = nowIn(current.tz);
  for (const p of PRAYERS) {
    if (p.info) continue;
    const s = toSecs(current.today[p.key]);
    if (s > n.secs) return { ...p, left: s - n.secs, time: current.today[p.key] };
  }
  const f = PRAYERS[0];
  return { ...f, left: 86400 - n.secs + toSecs(current.tomorrow.Fajr), time: current.tomorrow.Fajr };
}

function countdown(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return `<bdi dir="ltr">${toArabicDigits(`${pad(h)}:${pad(m)}:${pad(s)}`)}</bdi>`;
}

function tick() {
  const np = nextPrayer();
  if (!np) return;
  $("#heroNext").innerHTML = `الصلاة القادمة: ${esc(np.name)} بعد <b>${countdown(np.left)}</b>`;
  $("#prayerNext").innerHTML = `<span>الصلاة القادمة</span><strong>${esc(np.name)}</strong><span class="count">${countdown(np.left)}</span>`;
  document.querySelectorAll("#prayerGrid .prayer").forEach((el) => el.classList.toggle("next", el.dataset.key === np.key));
}

function renderTimes() {
  $("#prayerGrid").innerHTML = PRAYERS.map((p) =>
    `<div class="prayer${p.info ? " info" : ""}" data-key="${p.key}"><span>${p.name}</span><strong>${fmt12(current.today[p.key])}</strong></div>`).join("");
  $("#prayerMeta").textContent = `${locLabel()} · طريقة الحساب: ${current.methodName} · المنطقة الزمنية: ${current.tz}`;
}

export async function refreshPrayer() {
  $("#prayerStatus").innerHTML = '<div class="spinner" role="status" aria-label="جاري التحميل"></div>';
  try {
    await loadToday();
    $("#prayerStatus").innerHTML = "";
    renderTimes();
    clearInterval(timer);
    tick();
    timer = setInterval(tick, 1000);
    prefetchNextMonth(); // في الخلفية، مايعطّلش العرض
  } catch {
    clearInterval(timer);
    $("#prayerGrid").innerHTML = "";
    $("#prayerNext").innerHTML = "";
    $("#heroNext").textContent = "مواقيت الصلاة";
    $("#prayerStatus").innerHTML = '<div class="error"><p>تعذّر تحميل المواقيت. تأكد من الإنترنت (يلزم مرة واحدة لكل شهر).</p><button class="btn-outline" type="button" id="retryPrayer">إعادة المحاولة</button></div>';
    $("#retryPrayer").addEventListener("click", refreshPrayer);
  }
}

function fillSelects() {
  const groups = [["مصر", (c) => c.country === "Egypt"], ["السعودية", (c) => c.country === "Saudi Arabia"], ["دول أخرى", (c) => c.country !== "Egypt" && c.country !== "Saudi Arabia"]];
  $("#citySelect").innerHTML = (state.loc.type === "geo" ? '<option value="__geo">موقعي الحالي</option>' : "") +
    groups.map(([label, fn]) => `<optgroup label="${label}">${CITIES.filter(fn).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</optgroup>`).join("");
  $("#citySelect").value = state.loc.type === "geo" ? "__geo" : state.loc.id;
  $("#methodSelect").innerHTML = '<option value="auto">تلقائي (حسب المدينة)</option>' + METHODS.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("");
  $("#methodSelect").value = String(state.method);
}

/* ---------- واجهة للوحدات الأخرى (الأذان، القبلة) ---------- */
export { PRAYERS };
export function getTodayTimes() {
  if (!current) return null;
  return { today: current.today, tomorrow: current.tomorrow, tz: current.tz, label: locLabel(), methodName: current.methodName };
}
export function nowSecondsIn(tz) { return nowIn(tz).secs; }
export function getCoords() {
  if (state.loc.type === "geo") return { lat: state.loc.lat, lon: state.loc.lon, label: "موقعك الحالي" };
  const c = cityById(state.loc.id);
  if (c && c.lat !== undefined && c.lon !== undefined) return { lat: c.lat, lon: c.lon, label: c.name };
  return null;
}
export function ensurePrayerTimes() { return refreshPrayer(); }

/* ---------- تحديد الموقع ---------- */
// في تطبيق أندرويد بنستخدم جسر الجهاز (بإذن النظام)، وفي المتصفح بنستخدم موقع المتصفح
function positionRequest() {
  if (typeof window.__HUDOO_GEOLOCATION === "function") {
    return Promise.resolve().then(() => window.__HUDOO_GEOLOCATION());
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject({ code: -1 }); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 12000, maximumAge: 600000 });
  });
}

function currentLabel() {
  try { return locLabel(); } catch { return ""; }
}

// رسالة الفشل: بتقول إن الاختيار الحالي لسه شغال، ومش بتطلب منه يختار مدينة وهو مختار
function geoFailureMessage(err, keep) {
  const code = err && err.code;
  if (code === 1) {
    return keep
      ? `الموقع مقفول للتطبيق. اسمح له بالوصول للموقع من إعدادات الجهاز. لسه بنستخدم ${keep} زي ما هي.`
      : "الموقع مقفول للتطبيق. اسمح له بالوصول للموقع من إعدادات الجهاز، أو اختر مدينتك من القائمة.";
  }
  if (code === 2) {
    return keep
      ? `تحديد الموقع (GPS) مقفول في الجهاز. فعّله من إعدادات الجهاز. لسه بنستخدم ${keep} زي ما هي.`
      : "تحديد الموقع (GPS) مقفول في الجهاز. فعّله من إعدادات الجهاز، أو اختر مدينتك من القائمة.";
  }
  if (code === -1) {
    return keep ? `جهازك لا يدعم تحديد الموقع. لسه بنستخدم ${keep} زي ما هي.` : "جهازك لا يدعم تحديد الموقع. اختر مدينتك من القائمة.";
  }
  return keep
    ? `لم نتمكن من تحديد موقعك دلوقتي. لسه بنستخدم ${keep} زي ما هي.`
    : "لم نتمكن من تحديد موقعك. اختر مدينتك من القائمة.";
}

export function initPrayer() {
  fillSelects();
  $("#citySelect").addEventListener("change", () => {
    const v = $("#citySelect").value;
    if (v === "__geo") return;
    state.loc = { type: "city", id: v };
    persist("loc");
    fillSelects();
    refreshPrayer();
  });
  $("#methodSelect").addEventListener("change", () => {
    state.method = $("#methodSelect").value;
    persist("method");
    refreshPrayer();
  });
  $("#geoBtn").addEventListener("click", async () => {
    const keep = currentLabel();   // المدينة المستخدمة دلوقتي — بتفضل زي ما هي لو تحديد الموقع فشل
    $("#prayerStatus").innerHTML = '<div class="spinner" role="status" aria-label="جاري تحديد الموقع"></div>';
    try {
      const pos = await positionRequest();
      state.loc = { type: "geo", lat: Number(pos.coords.latitude.toFixed(3)), lon: Number(pos.coords.longitude.toFixed(3)) };
      persist("loc");
      fillSelects();
      await refreshPrayer();
    } catch (err) {
      // الفشل مايغيّرش الاختيار ولا المواقيت المعروضة
      fillSelects();
      $("#prayerStatus").innerHTML = `<p class="message">${esc(geoFailureMessage(err, keep))}</p>`;
    }
  });
  refreshPrayer();
}
