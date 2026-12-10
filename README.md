# Hudoo (هدوء)

A quiet Quran companion: prayer times with adhan notifications, a daily wird (reading
goal), athkar, qibla, and listening. Arabic-first UI, no accounts, no server: everything
runs in the browser and the data ships with the app.

Version in this snapshot: **2.5.1** (matches the published Android build).

## Screenshots

<p align="center">
  <img src="docs/screenshots/home.png" width="240" alt="Home">
  <img src="docs/screenshots/quran-reader.png" width="240" alt="Quran reader">
  <img src="docs/screenshots/prayer-times.png" width="240" alt="Prayer times">
</p>

## Layout

```
web/                      the web app, deployed as a static site
  index.html              single page shell
  manifest.json           PWA manifest
  sw.js                   service worker (offline cache)
  privacy.html            privacy page
  css/                    styles and font faces
  js/                     app code (ES modules, no build step)
    main.js               boot and routing
    prayer.js             prayer times, month cache, city/method
    notify.js             prayer reminders (web) and the in-app adhan card
    quran.js, wird.js     reader and daily goal
    dhikr.js, qibla.js    athkar and qibla
    listen.js             reciters and radio
    store.js, util.js     storage and helpers
    version.js            single source of the version string
  data/                   content: quran.json, cities, reciters, radios, pages
  fonts/  icons/          self-hosted fonts and PWA icons
  vercel.json             static hosting headers (APK content type, no-store)

android-app/              Capacitor wrapper that packages web/ as an Android app
  capacitor.config.json   app id, web dir, plugin settings
  native.js.src           the bridge: native scheduling, channels, permissions UI
                          (copied to www/js/native.js at build time, not part of the site)
  build.sh                one-command build: copy web/ -> www, patch, sync, assembleRelease
  android/                the Android project (Gradle, manifest, Java plugin, resources)
    app/src/main/java/app/hudoo/quran/
      HudooNativePlugin.java   battery/app settings intents
      MainActivity.java
    app/src/main/res/raw/adhan.mp3   notification sound
```

## Run the web app

No build step, no dependencies:

```
cd web && python3 -m http.server 8080
```

Then open http://localhost:8080. A plain `file://` open will not work: the app uses
ES modules and a service worker.

## Build the Android app

Requirements: JDK 21, Android SDK (platform 35, build-tools 35), Node 18+.

```
cd android-app
npm install
export JAVA_HOME=/path/to/jdk21
export ANDROID_HOME=/path/to/android-sdk
./build.sh
```

`build.sh` copies `web/` into `www/`, injects `native.js`, applies two small app-only
patches to the shared web code, takes `versionName` from `web/js/version.js`, increments
`versionCode`, runs `npx cap sync android`, and builds a release APK.

Signing is read from `HUDOO_KS_FILE`, `HUDOO_KS_ALIAS` and `HUDOO_KS_PASS` in the
environment; the key itself is not in this repo. An update installed over an existing
copy must be signed with the same key as that copy, otherwise Android refuses it and the
app has to be uninstalled first.

## What is not here

- the signing keystore and its password
- built APKs
- `node_modules/`, `www/`, Gradle build output (all generated)

## Content and credits

Quran text and translations ship in `web/data/quran.json`. Athkar and dua text follow
حصن المسلم (Hisn al-Muslim). The adhan recording is `android-app/.../res/raw/adhan.mp3`.
Prayer times come from the Aladhan API and are cached per month so the app works
offline.
