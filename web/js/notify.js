// إشعارات الأذان وتذكير ورد اليوم
import { $, $$, esc, load, save, toArabicDigits, toast } from "./util.js";
import { getTodayTimes, nowSecondsIn, PRAYERS } from "./prayer.js";
import { getDailyWird, isDoneToday } from "./wird.js";

const KEY = "rawda-adhan";
const PRAYER_KEYS = PRAYERS.filter((p) => !p.info);

const defaults = {
  enabled: false,
  prayers: { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true },
  sound: false,
  wird: true,
  wirdTime: "07:30",
  athkar: false,
  athkarMorning: "06:30",
  athkarEvening: "18:00",
  fired: {}
};

let cfg = Object.assign({}, defaults, load(KEY, {}) || {});
cfg.prayers = Object.assign({}, defaults.prayers, cfg.prayers || {});
cfg.fired = cfg.fired || {};

const ADHAN_URL = "https://www.islamcan.com/audio/adhan/azan1.mp3";
let adhanAudio = null;
let timer = null;

const supported = () => typeof window !== "undefined" && "Notification" in window;
const permission = () => (supported() ? Notification.permission : "unsupported");

// في تطبيق أندرويد الإشعارات بتتظبط بجسر الجهاز (Capacitor LocalNotifications)، مش Web Notifications
const nativeAdhan = () => (typeof window !== "undefined" && window.__HUDOO_ADHAN) ? window.__HUDOO_ADHAN : null;

function fmtUntil(ts) {
  try { return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long" }).format(new Date(ts)); } catch { return ""; }
}

function persistCfg() { save(KEY, cfg); }

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function pruneFired() {
  const t = todayStamp();
  for (const k of Object.keys(cfg.fired)) if (!k.startsWith(t)) delete cfg.fired[k];
}

async function show(title, body, tag, url) {
  const options = {
    body,
    tag,
    dir: "rtl",
    lang: "ar",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    vibrate: [220, 120, 220],
    data: { url: url || "/" }
  };
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) { await reg.showNotification(title, options); return; }
    }
  } catch { /* نكمل بالإشعار المباشر */ }
  try { new Notification(title, options); } catch { /* ممنوع */ }
}

function chime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.25, now + i * 0.35 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.35 + 0.9);
      o.connect(g).connect(ctx.destination);
      o.start(now + i * 0.35);
      o.stop(now + i * 0.35 + 1);
    });
    setTimeout(() => ctx.close && ctx.close(), 3000);
  } catch { /* الصوت غير متاح */ }
}

function playAdhan() {
  if (!cfg.sound) return;
  try {
    if (!adhanAudio) {
      adhanAudio = new Audio(ADHAN_URL);
      adhanAudio.preload = "none";
      adhanAudio.addEventListener("error", () => chime(), { once: true });
    }
    adhanAudio.currentTime = 0;
    const p = adhanAudio.play();
    if (p && p.catch) p.catch(() => chime());
  } catch { chime(); }
}

async function firePrayer(prayerName) {
  const t = getTodayTimes();
  const place = t ? t.label : "";
  await show(`حان الآن وقت صلاة ${prayerName}`, place ? `${place} · تقبّل الله منك` : "تقبّل الله منك", `adhan-${prayerName}`);
  playAdhan();
}

async function fireAthkar(kind) {
  const morning = kind === "morning";
  await show(
    morning ? "أذكار الصباح" : "أذكار المساء",
    morning ? "ابدأ أذكار الصباح من هدوء." : "ابدأ أذكار المساء من هدوء.",
    `athkar-${kind}`,
    "/#adhkar"
  );
}

async function fireWird() {
  const w = await getDailyWird();
  const body = w ? `${w.text.slice(0, 110)}…\nسورة ${w.name} · الآية ${toArabicDigits(w.a)}` : "افتح هدوء لآية اليوم.";
  await show("ورد اليوم", body, "wird-daily", "/#home");
}

function check() {
  if (!cfg.enabled || permission() !== "granted") return;
  pruneFired();
  const t = getTodayTimes();
  if (!t) return;
  const now = nowSecondsIn(t.tz);
  const stamp = todayStamp();

  for (const p of PRAYER_KEYS) {
    if (!cfg.prayers[p.key]) continue;
    const hhmm = t.today[p.key];
    if (!hhmm) continue;
    const [h, m] = hhmm.split(":").map(Number);
    const secs = h * 3600 + m * 60;
    const key = `${stamp}:${p.key}`;
    if (now >= secs && now - secs < 90 && !cfg.fired[key]) {
      cfg.fired[key] = Date.now();
      persistCfg();
      firePrayer(p.name);
    }
  }

  if (cfg.athkar) {
    for (const [kind, key] of [["morning", cfg.athkarMorning], ["evening", cfg.athkarEvening]]) {
      if (!key) continue;
      const [h, m] = key.split(":").map(Number);
      const secs = h * 3600 + m * 60;
      const stamp2 = `${stamp}:athkar-${kind}`;
      if (now >= secs && now - secs < 3600 && !cfg.fired[stamp2]) {
        cfg.fired[stamp2] = Date.now();
        persistCfg();
        fireAthkar(kind);
      }
    }
  }

  if (cfg.wird && cfg.wirdTime && !isDoneToday()) {
    const [h, m] = cfg.wirdTime.split(":").map(Number);
    const secs = h * 3600 + m * 60;
    const key = `${stamp}:wird`;
    if (now >= secs && now - secs < 3600 && !cfg.fired[key]) {
      cfg.fired[key] = Date.now();
      persistCfg();
      fireWird();
    }
  }
}

function renderChips() {
  $("#adhanChips").innerHTML = PRAYER_KEYS.map((p) =>
    `<button class="chip adhan-on" type="button" data-prayer="${p.key}" aria-pressed="${cfg.prayers[p.key] ? "true" : "false"}">${p.name}</button>`
  ).join("");
  $("#adhanSound").checked = !!cfg.sound;
  $("#wirdRemind").checked = !!cfg.wird;
  $("#wirdTime").value = cfg.wirdTime || "07:30";
  if ($("#athkarRemind")) {
    $("#athkarRemind").checked = !!cfg.athkar;
    $("#athkarMorning").value = cfg.athkarMorning || "06:30";
    $("#athkarEvening").value = cfg.athkarEvening || "18:00";
  }
}

// كارت الأذان في تطبيق أندرويد: كل حاجة عن طريق الجسر، ومفيش أي كلام عن المتصفح
async function renderNativeUi(n) {
  let st = null;
  try { st = await n.state(); } catch { st = null; }
  st = st || { granted: false, denied: false, enabled: false, count: 0, until: null };
  const btn = $("#adhanEnable");
  const opts = $("#adhanOpts");
  renderChips();
  const soundRow = $("#adhanSound").closest(".switch-row");
  if (soundRow) soundRow.classList.add("hidden"); // صوت الأذان على قناة الجهاز نفسها

  const oldBtn = document.getElementById("adhanOpenSettings");
  if (st.denied && !oldBtn) {
    const b = document.createElement("button");
    b.id = "adhanOpenSettings";
    b.type = "button";
    b.className = "btn-outline";
    b.style.marginTop = "8px";
    b.textContent = "فتح إعدادات التطبيق";
    b.addEventListener("click", () => { try { n.openSettings(); } catch { /* تجاهل */ } });
    btn.parentNode.insertBefore(b, btn.nextSibling);
  } else if (!st.denied && oldBtn) oldBtn.remove();

  if (st.enabled && st.granted) {
    opts.classList.remove("hidden");
    btn.textContent = "الإشعارات مفعّلة ✓";
    btn.classList.add("on");
    $("#adhanNote").textContent = st.count
      ? `مجدول على جهازك: ${toArabicDigits(st.count)} تنبيه${st.until ? ` حتى ${fmtUntil(st.until)}` : ""}.`
      : "الإشعارات مفعّلة، بس محتاج يفتح صفحة المواقيت مرة واحدة وهو متصل عشان يجدول الأيام الجاية.";
  } else {
    opts.classList.add("hidden");
    btn.textContent = "تشغيل إشعارات الأذان";
    btn.classList.remove("on");
    $("#adhanNote").textContent = st.denied
      ? "الإشعارات مقفولة من إعدادات النظام. افتح إعدادات التطبيق وفعّل الإشعارات، وبعدين اضغط التشغيل تاني."
      : "فعّل الإشعارات ليوصلك تنبيه بوقت كل صلاة — والتطبيق مقفول كمان.";
  }
  $("#adhanLimit").textContent = "التنبيهات متجدولة على جهازك، وبتوصل والتطبيق مقفول وبدون إنترنت. لو حسّيت إن التنبيه بيتأخر، اسمح للتطبيق بالأذان في وقته واعفيه من توفير الطاقة من كارت «الأذان في تطبيق أندرويد» تحت.";
}

function renderUi() {
  const n = nativeAdhan();
  if (n) { renderNativeUi(n); return; }
  const granted = permission() === "granted";
  const btn = $("#adhanEnable");
  const opts = $("#adhanOpts");
  if (!supported()) {
    $("#adhanNote").textContent = "متصفحك لا يدعم الإشعارات. جرّب Chrome على أندرويد أو Safari على آيفون بعد تثبيت التطبيق.";
    btn.disabled = true;
    return;
  }
  $("#adhanChips").innerHTML = PRAYER_KEYS.map((p) =>
    `<button class="chip adhan-on" type="button" data-prayer="${p.key}" aria-pressed="${cfg.prayers[p.key] ? "true" : "false"}">${p.name}</button>`
  ).join("");
  $("#adhanSound").checked = !!cfg.sound;
  $("#wirdRemind").checked = !!cfg.wird;
  $("#wirdTime").value = cfg.wirdTime || "07:30";
  if ($("#athkarRemind")) {
    $("#athkarRemind").checked = !!cfg.athkar;
    $("#athkarMorning").value = cfg.athkarMorning || "06:30";
    $("#athkarEvening").value = cfg.athkarEvening || "18:00";
  }

  if (cfg.enabled && granted) {
    opts.classList.remove("hidden");
    btn.textContent = "الإشعارات مفعّلة ✓";
    btn.classList.add("on");
    $("#adhanNote").textContent = "هيوصلك تنبيه بوقت كل صلاة على موبايلك.";
  } else {
    opts.classList.add("hidden");
    btn.textContent = granted ? "تشغيل إشعارات الأذان" : "تشغيل إشعارات الأذان";
    btn.classList.remove("on");
    $("#adhanNote").textContent = permission() === "denied"
      ? "الإشعارات مرفوضة من إعدادات المتصفح. افتح إعدادات الموقع في المتصفح واسمح بالإشعارات، ثم أعد المحاولة."
      : "فعّل الإشعارات ليصلك تنبيه بوقت كل صلاة على موبايلك.";
  }
  $("#adhanLimit").textContent = "الإشعار يوصلك والتطبيق مفتوح أو في الخلفية. لو قفلته من قائمة التطبيقات المفتوحة مش هيوصلك، فالأفضل تثبّت هدوء على الشاشة الرئيسية.";
}

export async function initNotify() {
  if (!$("#adhanEnable")) return;
  // نرسم بعد ما موديول التطبيق (native.js) يتركّب عشان نعرف إننا جوه تطبيق أندرويد
  if (document.readyState === "complete") renderUi();
  else document.addEventListener("DOMContentLoaded", () => renderUi(), { once: true });
  window.addEventListener("rawda:nativebridge", () => renderUi());

  $("#adhanEnable").addEventListener("click", async () => {
    const n = nativeAdhan();
    if (n) {
      cfg.sound = true; // صوت الأذان بيشتغل مع قناة الجهاز
      persistCfg();
      try { await n.enable(); } catch { toast("تعذّر تشغيل الإشعارات"); }
      renderUi();
      return;
    }
    if (!supported()) return;
    let perm = permission();
    if (perm !== "granted") {
      try { perm = await Notification.requestPermission(); } catch { perm = "denied"; }
    }
    if (perm !== "granted") {
      toast("لم يتم السماح بالإشعارات");
      renderUi();
      return;
    }
    cfg.enabled = true;
    persistCfg();
    renderUi();
    toast("تم تشغيل إشعارات الأذان ✓");
    check();
  });

  $("#adhanChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-prayer]");
    if (!b) return;
    const k = b.dataset.prayer;
    cfg.prayers[k] = !cfg.prayers[k];
    persistCfg();
    b.setAttribute("aria-pressed", String(cfg.prayers[k]));
    const n = nativeAdhan();
    if (n) n.reschedule().catch(() => {});   // الصلوات المختارة بتتجدول على الجهاز
  });

  $("#adhanSound").addEventListener("change", (e) => {
    cfg.sound = e.target.checked;
    persistCfg();
    if (cfg.sound) { adhanAudio = null; playAdhan(); }
  });

  const afterChange = () => { const n = nativeAdhan(); if (n) n.reschedule().catch(() => {}); };
  $("#wirdRemind").addEventListener("change", (e) => { cfg.wird = e.target.checked; persistCfg(); afterChange(); });
  $("#wirdTime").addEventListener("change", (e) => { cfg.wirdTime = e.target.value || "07:30"; persistCfg(); afterChange(); });

  if ($("#athkarRemind")) {
    $("#athkarRemind").addEventListener("change", (e) => { cfg.athkar = e.target.checked; persistCfg(); afterChange(); });
    $("#athkarMorning").addEventListener("change", (e) => { cfg.athkarMorning = e.target.value || "06:30"; persistCfg(); afterChange(); });
    $("#athkarEvening").addEventListener("change", (e) => { cfg.athkarEvening = e.target.value || "18:00"; persistCfg(); afterChange(); });
  }

  $("#adhanTest").addEventListener("click", async () => {
    const n = nativeAdhan();
    if (n) {
      try { await n.test(); } catch { toast("تعذّر إرسال الإشعار التجريبي"); }
      return;
    }
    if (permission() !== "granted") { toast("اسمح بالإشعارات أولًا"); return; }
    await show("تجربة الإشعار", "كده هيوصلك تنبيه الأذان ووقت كل صلاة بإذن الله.", "adhan-test", "/#prayer");
    playAdhan();
    toast("أُرسل إشعار تجريبي");
  });

  $("#adhanOff").addEventListener("click", async () => {
    cfg.enabled = false;
    persistCfg();
    const n = nativeAdhan();
    if (n) { try { await n.disable(); } catch { /* تجاهل */ } }
    renderUi();
    toast("تم إيقاف إشعارات الأذان");
  });

  clearInterval(timer);
  timer = setInterval(check, 15000);
  setTimeout(check, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
}
