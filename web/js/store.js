// الحالة المحفوظة على الجهاز (localStorage) مع ترحيل بيانات النسخة القديمة من الموقع
import { load, save } from "./util.js";
import { RECITERS } from "../data/content.js";

const OLD_CITY_ORDER = ["Zagazig", "Cairo", "Alexandria", "Giza", "Mansoura", "Tanta", "Aswan", "Luxor", "Mecca", "Medina"];

export const state = {
  favSurahs: load("rawda-fav-surahs", []),     // أرقام السور
  favAyahs: load("rawda-fav-ayahs", []),       // [{s, a}]
  lastRead: load("rawda-last-read", null),     // {s, a}
  view: load("rawda-view", "mushaf"),
  fontStep: load("rawda-font", 2),
  reciter: load("rawda-reciter", 0),              // فهرس في قائمة القراءة
  reciterName: load("rawda-reciter-name", ""),    // الاسم: الاختيار الواحد لكل التطبيق
  reciterServer: load("rawda-reciter-server", ""), // سيرفر mp3quran لصفحة الاستماع
  tasbih: load("rawda-tasbih", 0),
  tasbihPhrase: load("rawda-tasbih-phrase", 0),
  loc: load("rawda-loc", { type: "city", id: "Zagazig" }),
  method: load("rawda-method", "auto")
};

export function persist(key) {
  const map = {
    favSurahs: "rawda-fav-surahs", favAyahs: "rawda-fav-ayahs", lastRead: "rawda-last-read", view: "rawda-view",
    fontStep: "rawda-font", reciter: "rawda-reciter", reciterName: "rawda-reciter-name", reciterServer: "rawda-reciter-server", tasbih: "rawda-tasbih", tasbihPhrase: "rawda-tasbih-phrase",
    loc: "rawda-loc", method: "rawda-method"
  };
  save(map[key], state[key]);
}

// ترحيل بيانات النسخة السابقة (مفاتيح rawda-favs / rawda-last / rawda-city) مرة واحدة
(function migrate() {
  if (load("rawda-migrated", false)) return;
  const oldFavs = load("rawda-favs", null);
  if (Array.isArray(oldFavs) && !state.favSurahs.length) {
    state.favSurahs = oldFavs.map((f) => (typeof f === "number" ? f : f && f.number)).filter(Number.isInteger);
    persist("favSurahs");
  }
  const oldLast = load("rawda-last", null);
  if (oldLast && oldLast.number && !state.lastRead) {
    state.lastRead = { s: oldLast.number, a: 1 };
    persist("lastRead");
  }
  const oldCity = localStorage.getItem("rawda-city");
  if (oldCity !== null) {
    const idx = Number(JSON.parse(oldCity));
    if (OLD_CITY_ORDER[idx]) { state.loc = { type: "city", id: OLD_CITY_ORDER[idx] }; persist("loc"); }
  }
  save("rawda-migrated", true);
})();
if (![0, 1, 2, 3, 4].includes(state.fontStep)) state.fontStep = 2;
if (!RECITERS[state.reciter]) state.reciter = 0;
if (state.view !== "mushaf" && state.view !== "tafsir") state.view = "mushaf";

// القارئ اختيار واحد في كل التطبيق. الاسم هو المفتاح، والسيرفر للاستماع فقط.
// الترحيل: لو فيه اختيار صريح من الاستماع نأخذه، وإلا اختيار القارئ لو المستخدم غيّره،
// وإلا نبدأ بالافتراضي ونترك صفحة الاستماع تحوّل السيرفر القديم لاسم.
(function unifyReciter() {
  if (state.reciterName) return;
  const listen = load("rawda-listen", null);
  const readerName = (RECITERS[state.reciter] || RECITERS[0]).name;
  if (listen && listen.name) {
    state.reciterName = listen.name;
    if (listen.server) state.reciterServer = listen.server;
  } else if (Number(state.reciter) > 0) {
    state.reciterName = readerName;
  } else if (listen && listen.server) {
    state.reciterServer = listen.server; // الاسم يُستنتج في صفحة الاستماع
  } else {
    state.reciterName = readerName;
  }
  save("rawda-reciter-name", state.reciterName);
  save("rawda-reciter-server", state.reciterServer);
})();
