// هدوء: service worker — تخزين الملفات للعمل بدون إنترنت + صوت السور المحمّلة + إشعارات الأذان
importScripts("/js/version.js");
const VERSION = "hudoo-" + self.HUDOO_VERSION;
const AUDIO_CACHE = "hudoo-audio-1"; // السور اللي المستخدم حمّلها بنفسه (js/downloads.js)
const PRECACHE = [
  "/",
  "/index.html",
  "/privacy.html",
  "/manifest.json",
  "/css/fonts.css",
  "/css/style.css",
  "/css/v2.css",
  "/js/dhikr.js",
  "/js/downloads.js",
  "/js/listen.js",
  "/js/main.js",
  "/js/notify.js",
  "/js/prayer.js",
  "/js/qibla.js",
  "/js/quran.js",
  "/js/share.js",
  "/js/store.js",
  "/js/util.js",
  "/js/version.js",
  "/js/mail.js",
  "/js/wird.js",
  "/data/cities.js",
  "/data/content.js",
  "/data/quran.json",
  "/data/reciters.js",
  "/data/pages.js",
  "/data/radios.js",
  "/data/search.json",
  "/fonts/Amiri-400-arabic.woff2",
  "/fonts/Amiri-400-latin.woff2",
  "/fonts/Amiri-700-arabic.woff2",
  "/fonts/Amiri-700-latin.woff2",
  "/fonts/ArefRuqaa-400-arabic.woff2",
  "/fonts/ArefRuqaa-400-latin.woff2",
  "/fonts/ArefRuqaa-700-arabic.woff2",
  "/fonts/ArefRuqaa-700-latin.woff2",
  "/fonts/IBMPlexSansArabic-400-arabic.woff2",
  "/fonts/IBMPlexSansArabic-400-latin.woff2",
  "/fonts/IBMPlexSansArabic-500-arabic.woff2",
  "/fonts/IBMPlexSansArabic-500-latin.woff2",
  "/fonts/IBMPlexSansArabic-600-arabic.woff2",
  "/fonts/IBMPlexSansArabic-600-latin.woff2",
  "/fonts/IBMPlexSansArabic-700-arabic.woff2",
  "/fonts/IBMPlexSansArabic-700-latin.woff2",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon-180.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      // كاش الصوت المحمّل بيتحفظ بين الإصدارات، مايتحذفش مع تحديث الموقع
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* ---------- صوت السور المحمّلة ---------- */
const isAudioRequest = (req, url) =>
  req.destination === "audio" || /\.mp3$/i.test(url.pathname) || /\.(m4a|ogg|aac)$/i.test(url.pathname);

async function serveAudio(req, url) {
  let hit = null;
  try {
    const cache = await caches.open(AUDIO_CACHE);
    hit = await cache.match(url.href, { ignoreSearch: true });
  } catch {
    hit = null;
  }
  // مش محمّلة: نكمل على الشبكة زي العادي
  if (!hit) return fetch(req);

  const baseHeaders = {
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "X-Hudoo-Source": "cache"
  };

  let blob;
  try {
    blob = await hit.blob();
  } catch {
    return hit;
  }
  const size = blob.size;
  const range = req.headers.get("range");
  const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;

  if (!m) {
    return new Response(blob, { status: 200, headers: baseHeaders });
  }

  const start = m[1] ? parseInt(m[1], 10) : 0;
  const end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
  if (!Number.isFinite(start) || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    statusText: "Partial Content",
    headers: {
      ...baseHeaders,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1)
    }
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // صوت من نفس الأصل فقط: الصوت الخارجي (السور والإذاعات) يسيبه المتصفح يتعامل معاه،
  // والملفات المحمّلة بتتشغل من الكاش عن طريق cachedAudioSrc في الصفحة
  if (isAudioRequest(req, url) && url.origin === self.location.origin) {
    event.respondWith(serveAudio(req, url));
    return;
  }

  if (url.origin !== self.location.origin) return; // الـAPI وباقي الطلبات الخارجية للشبكة مباشرة

  // ملف التطبيق (APK): سيبها للشبكة عشان تتحمّل، مش ترجع الصفحة المحفوظة
  if (url.pathname.endsWith(".apk")) return;

  // فتح الصفحة: دايمًا نرجّع index.html المحفوظة (الموقع صفحة واحدة بروابط #)
  if (req.mode === "navigate") {
    const path = url.pathname;
    const target = path === "/privacy.html" ? "/privacy.html" : "/index.html";
    event.respondWith(caches.match(target).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});

// الضغط على إشعار الأذان يفتح التطبيق على صفحة المواقيت
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          if (target !== "/" && "navigate" in client) client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
