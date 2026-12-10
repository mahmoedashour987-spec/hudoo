// اتجاه القبلة: حساب محلي من إحداثيات الموقع إلى الكعبة + بوصلة الجهاز
import { $, $$, toArabicDigits, toast } from "./util.js";
import { getCoords } from "./prayer.js";

const KAABA = { lat: 21.4225, lon: 39.8262 };
const RAD = Math.PI / 180;

export function qiblaBearing(lat, lon) {
  const p1 = lat * RAD;
  const p2 = KAABA.lat * RAD;
  const dl = (KAABA.lon - lon) * RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

let bearing = null;
let heading = null;        // الاتجاه الممهّد (٠ = الشمال)
let listening = false;
let roseBuilt = false;
let nativeHandle = null;
let startedAt = 0;
let lastEventAt = 0;
let absoluteSeen = false;
let relativeSeen = false;
let watchdog = null;

const angDiff = (a, b) => ((a - b + 540) % 360) - 180;

// تمهيد دائري: بيتحرك بسرعة مع اللف الكبير، وبهدوء مع الاهتزاز الصغير
function smoothHeading(next) {
  if (heading === null || !Number.isFinite(heading)) { heading = next; return; }
  const d = angDiff(next, heading);
  const k = Math.abs(d) > 25 ? 0.55 : Math.abs(d) > 6 ? 0.3 : 0.12;
  heading = (heading + d * k + 360) % 360;
}

function warn(text) {
  const el = $("#qiblaWarn");
  if (!el) return;
  if (!text) { el.classList.add("hidden"); el.textContent = ""; return; }
  el.textContent = text;
  el.classList.remove("hidden");
}

function buildRose() {
  if (roseBuilt) return;
  const rose = $("#compassRose");
  let html = "";
  for (let deg = 0; deg < 360; deg += 5) {
    const major = deg % 45 === 0;
    html += `<span class="compass-tick${major ? " major" : ""}" style="transform: rotate(${deg}deg) translateY(-118px)"></span>`;
  }
  html += '<span class="compass-dir n">ش</span><span class="compass-dir s">ج</span><span class="compass-dir e">ق</span><span class="compass-dir w">غ</span>';
  rose.innerHTML = html;
  roseBuilt = true;
}

function render() {
  if (bearing === null) return;
  const deg = $("#qiblaDeg");
  deg.textContent = `اتجاه القبلة ${toArabicDigits(Math.round(bearing))}° من الشمال`;
  const h = heading === null ? 0 : heading;
  const rose = $("#compassRose");
  const needle = $("#compassNeedle");
  if (rose) rose.style.transform = `rotate(${-h}deg)`;
  if (needle) needle.style.transform = `rotate(${bearing - h}deg)`;
  const kaaba = $("#compassKaaba");
  if (kaaba) {
    const a = (bearing - h - 90) * (Math.PI / 180);
    kaaba.style.left = `${50 + 35 * Math.cos(a)}%`;
    kaaba.style.top = `${50 + 35 * Math.sin(a)}%`;
  }
}

function setBearingFromLocation() {
  const c = getCoords();
  if (!c) {
    $("#qiblaInfo").textContent = "اختر مدينتك في صفحة المواقيت أولًا، أو استخدم موقعك الحالي، لكي نحسب اتجاه القبلة.";
    return false;
  }
  bearing = qiblaBearing(c.lat, c.lon);
  $("#qiblaInfo").textContent = `${c.label} · المسافة إلى الكعبة نحو ${toArabicDigits(Math.round(distanceKm(c.lat, c.lon)))} كم`;
  render();
  return true;
}

function distanceKm(lat, lon) {
  const dLat = (KAABA.lat - lat) * RAD;
  const dLon = (KAABA.lon - lon) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * RAD) * Math.cos(KAABA.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// بناخد الاتجاه المطلق بس. الاتجاه النسبي (absolute:false) مالوش مرجع ثابت،
// ولو استخدمناه الإبرة تلف يمين وشمال من غير ما تستقر
function onOrientation(e) {
  lastEventAt = Date.now();
  let h = null;
  if (typeof e.webkitCompassHeading === "number" && !Number.isNaN(e.webkitCompassHeading)) {
    h = e.webkitCompassHeading;
    absoluteSeen = true;
  } else if (e.absolute === true && typeof e.alpha === "number") {
    h = 360 - e.alpha;
    absoluteSeen = true;
  } else if (typeof e.alpha === "number") {
    relativeSeen = true;
  }
  if (h === null) return;
  smoothHeading(((h % 360) + 360) % 360);
  render();
}

function setCompassUi(on) {
  const b = $("#qiblaEnable");
  if (!b) return;
  b.textContent = on ? "البوصلة تعمل" : "تشغيل البوصلة";
  b.disabled = on;
}

function noSensor() {
  const info = $("#qiblaInfo");
  if (info) info.textContent = "جهازك لا يدعم حسّاس الاتجاه، فمش هنقدر نعرض بوصلة. استخدم الزاوية المكتوبة فوق مع بوصلة عادية.";
  listening = false;
  setCompassUi(false);
  warn("");
}

function startWatchdog() {
  clearInterval(watchdog);
  watchdog = setInterval(() => {
    if (!listening) { clearInterval(watchdog); return; }
    if (heading !== null) { clearInterval(watchdog); return; }
    const waited = Date.now() - startedAt;
    if (!lastEventAt && waited > 3000) { stopCompass(); noSensor(); return; }
    if (lastEventAt && !absoluteSeen && relativeSeen && waited > 2500) {
      warn("الموبايل بيبعت اتجاه نسبي بس (البوصلة مش معايَرة). لف الموبايل على شكل رقم ٨ كام مرة وافتح البوصلة تاني، أو استخدم الزاوية المكتوبة فوق.");
      clearInterval(watchdog);
    }
  }, 700);
}

async function startCompass() {
  if (listening) return;
  startedAt = Date.now();
  lastEventAt = 0;
  absoluteSeen = false;
  relativeSeen = false;
  heading = null;
  warn("");

  // تطبيق أندرويد: بنقرا حسّاس الاتجاه من النظام (rotation vector + تصحيح الانحراف المغناطيسي)
  const C = typeof window !== "undefined" ? window.__HUDOO_COMPASS : null;
  if (C) {
    try {
      nativeHandle = await C.start((deg, acc) => {
        lastEventAt = Date.now();
        if (Number.isFinite(deg)) { smoothHeading(((deg % 360) + 360) % 360); render(); }
        if (acc === "low" || acc === "unreliable") {
          warn("دقة البوصلة ضعيفة. حرّك الموبايل على شكل رقم ٨ في الهوا كام مرة، وابعد عن المعادن.");
        } else if (acc === "high" || acc === "medium") {
          warn("");
        }
      });
      listening = true;
      setCompassUi(true);
      startWatchdog();
      return;
    } catch {
      nativeHandle = null;   // مفيش حسّاس: نكمل بطريقة المتصفح لو متاحة
    }
  }

  const DOE = window.DeviceOrientationEvent;
  if (!DOE) { noSensor(); return; }
  try {
    if (typeof DOE.requestPermission === "function") {
      const res = await DOE.requestPermission();
      if (res !== "granted") { toast("لم يُسمح باستخدام حسّاس الاتجاه"); return; }
    }
  } catch { /* بعض المتصفحات ترفض الطلب بدون إيماءة */ }
  window.addEventListener("deviceorientationabsolute", onOrientation, true);
  window.addEventListener("deviceorientation", onOrientation, true);
  listening = true;
  setCompassUi(true);
  startWatchdog();
}

function stopCompass() {
  if (!listening) return;
  window.removeEventListener("deviceorientationabsolute", onOrientation, true);
  window.removeEventListener("deviceorientation", onOrientation, true);
  const C = typeof window !== "undefined" ? window.__HUDOO_COMPASS : null;
  if (nativeHandle && C) { try { C.stop(nativeHandle); } catch { /* تجاهل */ } }
  nativeHandle = null;
  clearInterval(watchdog);
  listening = false;
  heading = null;
  warn("");
  setCompassUi(false);
}

export function initQibla() {
  buildRose();
  setBearingFromLocation();
  $("#qiblaEnable").addEventListener("click", () => {
    if (bearing === null && !setBearingFromLocation()) return;
    startCompass();
  });
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#qibla") stopCompass();
    else setBearingFromLocation();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopCompass(); });
  // عند تغيير المدينة أو الموقع، حدّث الاتجاه
  window.addEventListener("rawda:loc", () => setBearingFromLocation());
}
