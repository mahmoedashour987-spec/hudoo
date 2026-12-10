// دوال مساعدة عامة
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* التخزين ممتلئ أو ممنوع */ }
}

// مطابقة اسم القارئ بين قائمة القراءة (islamic.network) وقائمة الاستماع (mp3quran)
// الأسماء تختلف في المسافات و"بن" أحيانًا، فنقارن بعد التوحيد
export function sameReciter(a, b) {
  const words = (v) => normalize(v).replace(/[()\-\u0640]/g, " ").split(/\s+/).filter(Boolean)
    .filter((w) => w !== "بن" && w !== "ابن");
  const x = words(a), y = words(b);
  if (!x.length || !y.length) return false;
  // نفس الاسم بالضبط لو شيلنا المسافات
  if (x.join("") === y.join("")) return true;
  // أو نفس الاسم الأخير وكل كلمات الأقصر موجودة في الأطول (مثال: أحمد العجمي / أحمد بن علي العجمي)
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length < 2) return false;
  if (short[short.length - 1] !== long[long.length - 1]) return false;
  return short.every((w) => long.includes(w));
}

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

// إزالة التشكيل وتوحيد الحروف (نفس الدالة المستخدمة لبناء data/search.json)
export function normalize(text) {
  return String(text).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[ٱأإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

let toastTimer;
export function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("تم النسخ ✓");
  } catch {
    toast("تعذّر النسخ");
  }
}

// تشغيل الصوت من الكاش لو محمّل مسبقًا — الـ service worker ما بقاش يعترض الصوت الخارجي
const audioBlobUrls = [];
export async function cachedAudioSrc(url) {
  try {
    const hit = await caches.match(url, { ignoreSearch: true });
    if (!hit) return url;
    const blob = await hit.blob();
    if (!blob || !blob.size) return url;
    const src = URL.createObjectURL(blob);
    audioBlobUrls.push(src);
    setTimeout(() => {
      const old = audioBlobUrls.splice(0, Math.max(0, audioBlobUrls.length - 2));
      old.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* تجاهل */ } });
    }, 30000);
    return src;
  } catch {
    return url;
  }
}

export const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* غير مدعوم */ } };
export const dayIndex = (len) => Math.floor(Date.now() / 86400000) % len;
