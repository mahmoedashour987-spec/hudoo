// مشاركة الآية كصورة: يُرسم الكرت داخل الجهاز (بدون أي خدمة خارجية)
import { toast } from "./util.js";

const W = 1080;
const H = 1350;

const pad = (n) => String(n).padStart(2, "0");
const arDigits = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function loadFonts(sample) {
  try {
    await Promise.all([
      document.fonts.load('700 58px Amiri', sample),
      document.fonts.load('400 58px Amiri', sample),
      document.fonts.load('700 34px "IBM Plex Sans Arabic"', "سورة"),
      document.fonts.load('400 34px "IBM Plex Sans Arabic"', "سورة")
    ]);
    await document.fonts.ready;
  } catch { /* لو فشل التحميل نرسم بخط النظام */ }
}

export async function buildAyahCanvas({ text, surahName, ayahNum, note }) {
  const clean = String(text || "").trim();
  if (!clean) return null;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  await loadFonts(clean);

  // الخلفية
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#24080f");
  bg.addColorStop(0.45, "#3a1020");
  bg.addColorStop(0.8, "#5a1b33");
  bg.addColorStop(1, "#6d2441");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // نجمة خفيفة في الخلفية
  const glow = ctx.createRadialGradient(W / 2, 260, 20, W / 2, 260, 620);
  glow.addColorStop(0, "rgba(243,201,105,0.16)");
  glow.addColorStop(1, "rgba(243,201,105,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // إطار ذهبي مزدوج
  ctx.strokeStyle = "rgba(243,201,105,0.85)";
  ctx.lineWidth = 2;
  roundRect(ctx, 44, 44, W - 88, H - 88, 34);
  ctx.stroke();
  ctx.strokeStyle = "rgba(243,201,105,0.35)";
  ctx.lineWidth = 1;
  roundRect(ctx, 60, 60, W - 120, H - 120, 26);
  ctx.stroke();

  // زخارف الأركان
  ctx.fillStyle = "rgba(243,201,105,0.9)";
  const corner = (x, y, sx, sy) => {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 34);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * 34, y);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(243,201,105,0.9)";
    ctx.stroke();
  };
  corner(78, 78, 1, 1);
  corner(W - 78, 78, -1, 1);
  corner(78, H - 78, 1, -1);
  corner(W - 78, H - 78, -1, -1);

  // الزخرفة العلوية
  ctx.textAlign = "center";
  ctx.direction = "rtl";
  ctx.fillStyle = "#f3c969";
  ctx.font = '400 44px Amiri, serif';
  ctx.fillText("۞", W / 2, 150);

  // نص الآية
  const maxW = W - 200;
  let size = 94;
  let lines = [];
  for (; size >= 34; size -= 2) {
    ctx.font = `700 ${size}px Amiri, serif`;
    lines = wrap(ctx, clean, maxW);
    const lineH = size * 1.8;
    if (lines.length * lineH <= 540) break;
  }
  const lineH = size * 1.8;
  const blockH = lines.length * lineH;
  let y = H / 2 - blockH / 2 + size * 0.9 + 20;
  ctx.fillStyle = "#fdf3dd";
  ctx.font = `700 ${size}px Amiri, serif`;
  for (const line of lines) {
    ctx.fillText(line, W / 2, y);
    y += lineH;
  }

  // الفاصل
  const sepY = y + 34;
  ctx.strokeStyle = "rgba(243,201,105,0.55)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 150, sepY);
  ctx.lineTo(W / 2 - 34, sepY);
  ctx.moveTo(W / 2 + 34, sepY);
  ctx.lineTo(W / 2 + 150, sepY);
  ctx.stroke();
  ctx.fillStyle = "#f3c969";
  ctx.font = '400 22px Amiri, serif';
  ctx.fillText("❖", W / 2, sepY + 8);

  // اسم السورة ورقم الآية
  ctx.fillStyle = "#f3c969";
  ctx.font = '700 34px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText(`سورة ${surahName} · الآية ${arDigits(ayahNum)}`, W / 2, sepY + 76);

  // التذييل
  ctx.fillStyle = "rgba(253,243,221,0.9)";
  ctx.font = '700 30px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText("هدوء", W / 2, H - 150);
  ctx.fillStyle = "rgba(253,243,221,0.5)";
  ctx.font = '400 22px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText("القرآن الكريم والتفسير · hdo2.vercel.app", W / 2, H - 108);

  if (note) {
    ctx.fillStyle = "rgba(253,243,221,0.6)";
    ctx.font = '400 20px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(note, W / 2, H - 190);
  }
  return canvas;
}

export async function shareAyah(opts) {
  const canvas = await buildAyahCanvas(opts);
  if (!canvas) { toast("لا توجد آية لمشاركتها"); return; }
  const { surahName, ayahNum, text } = opts;
  const clean = String(text || "").trim();

  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) { toast("تعذّر إنشاء الصورة"); return; }
  const file = new File([blob], `hudoo-ayah-${surahName}.png`, { type: "image/png" });

  // تطبيق أندرويد: نشارك الصورة من النظام نفسه (واتساب وغيره) بدل تنزيل المتصفح
  const nativeShare = typeof window !== "undefined" ? window.__HUDOO_SHARE_IMAGE : null;
  if (typeof nativeShare === "function") {
    try {
      await nativeShare(canvas.toDataURL("image/png"), `hudoo-${surahName}-${ayahNum}.png`);
      return;
    } catch { /* نكمل بالطريقة العادية */ }
  }

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `سورة ${surahName}`, text: `${clean} — سورة ${surahName}` });
      return;
    } catch { /* المستخدم أغلق نافذة المشاركة، نكمل بالتنزيل */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hudoo-${surahName}-${ayahNum}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("تم تنزيل صورة الآية ✓");
}
