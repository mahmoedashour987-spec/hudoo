# تطبيق أندرويد هدوء (Capacitor)

غلاف أندرويد حول موقع هدوء، مع جدولة الأذان على الجهاز نفسه.

## إعادة البناء بعد أي تعديل على الموقع
```
cd android-app && ./build.sh
```
السكربت ينسخ `../web` إلى `www`، ويضيف `native.js`، ويحدّث رقم الإصدار في
`android/app/build.gradle` من `js/version.js`، ثم يبني APK موقّعًا في `./hudoo-<version>.apk`.

## التوقيع
- المفتاح (keystore) **مش في الريبو**. البناء بيقرأ `HUDOO_KS_FILE` و`HUDOO_KS_ALIAS` و`HUDOO_KS_PASS` من البيئة.
- من غيرهم البناء بيطلع APK release غير موقّع.
- أي تحديث لازم يتوقّع بنفس المفتاح اللي اتوقّعت بيه النسخة المثبتة، وإلا أندرويد هيرفض التحديث ولازم يتشال التطبيق الأول.

## ملفات خاصة بالتطبيق (مش في الموقع)
- `native.js.src` → يوضع في `www/js/native.js`: الجدولة، القناة، شاشة الأذونات.
- `android/app/src/main/java/app/hudoo/quran/HudooNativePlugin.java`: فتح إعدادات البطارية/التطبيق.
- `android/app/src/main/res/raw/adhan.mp3`: صوت قناة الإشعار.
- `android/app/src/main/AndroidManifest.xml`: أذونات الإشعارات والمنبّه والبطارية.

## تغييرات صغيرة في مصدر الموقع (لا تؤثر على الويب)
- `js/prayer.js`: تصدير `cachedMonthDays()` وإطلاق حدث `rawda:prayerloaded`.
- `js/notify.js`: سطر واحد يتجاهل إشعارات الصفحة لما التطبيق الأصلي يجدول بنفسه.
- `index.html`: سطر `<script type="module" src="/js/native.js">`.
