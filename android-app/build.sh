#!/bin/sh
# Build a signed release APK for Hudoo.
#
# Requirements: JDK 21, Android SDK (platform 35 + build-tools 35), Node 18+.
#   export JAVA_HOME=/path/to/jdk21
#   export ANDROID_HOME=/path/to/android-sdk
#   npm install                     # once, inside this folder
#
# Signing (optional, but an update must use the same key as the installed app):
#   export HUDOO_KS_FILE=/path/to/hudoo-release.jks
#   export HUDOO_KS_ALIAS=hudoo
#   export HUDOO_KS_PASS=...        # never commit this
# Without those three variables the build produces an unsigned release APK.
set -e
cd "$(dirname "$0")"

: "${JAVA_HOME:?set JAVA_HOME to a JDK 21}"
: "${ANDROID_HOME:?set ANDROID_HOME to an Android SDK}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

# Source of the web app. Default: ../web next to this folder.
SRC=${SRC:-../web}
OUT=${OUT:-.}

# 1) copy the web app into www (the Capacitor webDir)
rm -rf www && mkdir -p www && cp -r "$SRC"/. www/
rm -f www/*.apk

# 2) add the Android bridge script (it only exists in the app)
cp native.js.src www/js/native.js

# 3) load it from index.html
grep -q 'js/native.js' www/index.html || \
  sed -i 's#<script type="module" src="/js/main.js"></script>#&\n  <script type="module" src="js/native.js"></script>#' www/index.html

# 4) two app-only tweaks to the shared web code (the site itself is unaffected)
python3 - <<'PY2'
import io
def rd(p): return io.open(p, encoding='utf-8').read()
def wr(p, s): io.open(p, 'w', encoding='utf-8').write(s)

p = 'www/js/prayer.js'; s = rd(p)
if 'cachedMonthDays' not in s:
    s += """

// أيام شهر محفوظ في التخزين (بيستخدمها تطبيق أندرويد لجدولة الأذان على الجهاز)
export function cachedMonthDays(y, m) { return load(cacheKey(y, m), null); }"""
    s = s.replace('    renderTimes();\n', '    renderTimes();\n    window.dispatchEvent(new CustomEvent("rawda:prayerloaded"));\n', 1)
    wr(p, s)

p = 'www/js/notify.js'; s = rd(p)
if '__HUDOO_NATIVE_SCHEDULER' not in s:
    s = s.replace('function check() {\n',
        'function check() {\n  // في تطبيق أندرويد الإشعارات بتتجدول على الجهاز نفسه، فمش محتاجين تنبيه من الصفحة\n  if (window.__HUDOO_NATIVE_SCHEDULER) return;\n', 1)
    wr(p, s)
PY2

# 5) versionName comes from js/version.js, versionCode goes up by one on every build
VER=$(sed -n 's/.*HUDOO_VERSION = "\([0-9.]*\)".*/\1/p' www/js/version.js)
CODE=$(sed -n 's/.*versionCode \([0-9]*\).*/\1/p' android/app/build.gradle)
CODE=$((CODE + 1))
sed -i "s/versionName \"[0-9.]*\"/versionName \"$VER\"/" android/app/build.gradle
sed -i "s/versionCode [0-9]*/versionCode $CODE/" android/app/build.gradle
echo "versionName $VER versionCode $CODE"

# 6) sync the web assets into the Android project and build
npx cap sync android
( cd android && ./gradlew assembleRelease )

APK="$OUT/hudoo-$VER.apk"
BUILT=$(ls android/app/build/outputs/apk/release/*.apk 2>/dev/null | head -1)
if [ -z "$BUILT" ]; then
  echo "Build finished but no APK was produced." >&2
  exit 1
fi
cp "$BUILT" "$APK"
case "$BUILT" in
  *unsigned*) echo "NOTE: unsigned build (HUDOO_KS_FILE was not set)." ;;
esac
echo "APK: $APK"
