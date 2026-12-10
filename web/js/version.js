// هدوء: رقم الإصدار في مكان واحد — بيستخدمه index.html والـ service worker
self.HUDOO_VERSION = "2.5.1";
if (typeof document !== "undefined") {
  var paint = function () {
    var el = document.getElementById("appVersion");
    if (el) el.textContent = self.HUDOO_VERSION;
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paint);
  else paint();
}
