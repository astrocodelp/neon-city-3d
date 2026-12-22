# Mobile: PWA, Steam Link and Android

Neon City is still the same static, no-build web game. Mobile support adds install/offline packaging
and an Android wrapper around that same game; there is no separate game codebase. On touch devices
the HUD collapses to a compact top strip and the bottom corners hold two analog thumbsticks: left
moves/drives, right looks/steers, with action buttons above and a 2x2 menu cluster between them.

## Progressive Web App (PWA)

The repository root is already a valid installable PWA:

| Piece | File |
|---|---|
| Web app manifest | `manifest.webmanifest` |
| Service worker | `sw.js` |
| Registration | `js/pwa.js`, called once from `js/game.js` |
| Icons | `icons/icon.svg`, `icons/icon-192.png`, `icons/icon-512.png`, `icons/maskable-512.png`, `icons/apple-touch-icon.png` |
| Store/audit screenshots | `screenshots/desktop.png`, `screenshots/mobile.png` |

Manifest choices:

- `display: "standalone"`, `start_url: "./"`, `scope: "./"`, dark `#07071a` theme/background.
- 192×192 and 512×512 `purpose: "any"` PNG icons, plus a 512×512 `purpose: "maskable"` icon.
- Wide and narrow screenshots for PWABuilder/store listing audits.
- `index.html` links the manifest, icons and theme colour, and sets mobile web-app meta tags.

Service worker behaviour:

- Pre-caches the app shell on install (`index.html`, stylesheets, manifest, icons) and activates
  immediately (`skipWaiting` + `clients.claim`).
- Navigation is network-first with a cached `index.html` fallback.
- Other same-origin GET requests use stale-while-revalidate, so modules, city tiles, audio and other
  assets the game has loaded once are kept for offline use. Only those: districts and rooms not yet
  visited are not downloaded ahead. Range requests (video/audio streaming) are left to the
  browser, and `sw.js` itself is never cached. On a first visit the page sends the worker the list of
  files it loaded before the worker took over, so the game starts offline after that one visit
  (films are left out).
- An update never reloads a game in progress; the new files are used on the next launch.
- Bump `CACHE_VERSION` in `sw.js` when changing the shell or caching strategy.
- Registration is skipped under Electron (`file://`) and inside the Capacitor Android shell. Browsers
  need HTTPS (or localhost) for service workers; Vercel serves it over HTTPS.

`vercel.json` sends `Cache-Control: no-cache` and `Service-Worker-Allowed: /` for `/sw.js`, and
`application/manifest+json` for `/manifest.webmanifest`. `tools/serve.mjs` mirrors those headers and
MIME types for local testing.

### PWABuilder checklist

The PWA was checked against the public PWABuilder/PWA installability requirements:

- [x] `name` / `short_name`, description, `start_url`, `scope`, `display`.
- [x] 192×192 and 512×512 `any` icons, fetchable PNGs with correct dimensions and MIME type.
- [x] Maskable 512×512 icon.
- [x] Service worker registered, active, controlling the page and serving a repeat visit offline.
- [x] `theme_color`, `background_color`, apple-touch-icon and manifest link.
- [x] HTTPS-ready deployment with production headers (`vercel.json`).
- [x] Wide and narrow screenshots included for store/PWABuilder audits.

You can still run the site through [PWABuilder](https://www.pwabuilder.com/) for an external audit or
to generate a Trusted Web Activity package. `tests/pwa-browser.cjs` also runs Chrome's own
`Page.getInstallabilityErrors` audit (ignoring Playwright's incognito flag) in addition to the offline
reload check. This repository uses Capacitor for Android so the app can also ship a local bundled
game without depending on a remote origin.

## Steam Link

Steam Link / Remote Play needs no game port. The Steam desktop build already runs the game, so a
phone or tablet can stream it from a PC with Steam Link:

- Install the Steam Link app on the phone/tablet and pair it with the PC on the same network.
- Launch the desktop Steam build from the library; use the on-screen touch controls or a controller.
  The game reads a standard-layout gamepad itself; keyboard and mouse also work.
- Expect network latency and a dependency on the PC staying on. This is a convenience path, not an
  offline mobile version.

For offline play on a phone, use the Capacitor build, or the web app and the Expo Android app after one
full online visit; streets and rooms never loaded online are missing offline. The desktop Steam local-AI DLC models are
not shipped in the PWA or Android app; mobile uses the scripted story unless a mobile AI backend is
added later.

## Capacitor Android

The Android project is committed in `android/` and uses Capacitor 9.2.0. Only the static web files are
copied into the WebView; tests, desktop code, models and docs never enter the APK.

```bash
npm install                  # also installs @capacitor/core, cli and android
npm run mobile:build         # copy the static game into git-ignored www/
npm run android:sync         # mobile:build + cap sync android
npm run android:build        # sync + Gradle assembleDebug -> debug APK
npm run android:release      # sync + Gradle bundleRelease -> release AAB (needs signing config)
npm run android:open         # open the project in Android Studio
```

Build output:

- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- Release AAB: `android/app/build/outputs/bundle/release/app-release.aab`

Install a debug build on a connected device or emulator:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Requirements:

- **JDK 21.** Capacitor 9 / Android Gradle Plugin 9 compile with Java 21. `tools/build-android.mjs`
  uses `JAVA_HOME` first, then Android Studio's bundled JBR, then a registered system JDK 21.
- **Android SDK** with platform 37 and build-tools. The build script looks at `ANDROID_HOME`,
  `ANDROID_SDK_ROOT` and common macOS/Linux/Windows SDK paths. `android/local.properties` is
  git-ignored; Android Studio creates it automatically.
- Gradle wrapper distribution is downloaded on first build (network needed once).

Project configuration:

- App ID / namespace: `com.astrocodelp.neoncity`; app name: **Neon City**.
- `capacitor.config.json`: `webDir: "www"`, Android scheme `https`, cleartext disabled, mixed content
  disabled, dark background `#07071a`.
- `AndroidManifest.xml`: hardware acceleration and `largeHeap` enabled, cleartext traffic disabled,
  `INTERNET` permission retained for Capacitor's local server.
- Launcher icons, adaptive-icon foreground, background colour and portrait/landscape splash images are
  generated from the Neon City icon assets.
- Service worker registration is skipped inside the native shell; local files are already packaged.
  Store screenshots are not copied into `www/`.
- `MainActivity.java` keeps the screen on, sends Back to the game (close the open panel, else pause;
  from the title or pause screen the app goes to the background) and restarts the activity when
  Android kills the WebView renderer. The third kill within a minute shows a message with 'Try again'.
  A kill while the app is not in front waits for the return and is not counted. These changes have not been compiled or run on a device.
- `versionCode 4` / `versionName 1.1.2` match the Expo app. Both apps share one application ID, so
  Play accepts only one upload per version code: raise it before uploading the second one.

Release notes:

- Generate a keystore outside git and configure release signing in `android/app/build.gradle` or
  Android Studio. Never commit `*.jks`/`*.keystore` or passwords.
- Use `npm run android:release` to produce the Play Store AAB.
- Test on real Android hardware: WebGL/GPU support, memory pressure, touch controls, audio unlock,
  rotation, background/resume and save persistence. An earlier debug APK was installed and launched
  on the `Galaxy_S22` Android 16 (API 36) emulator: the Neon City start screen rendered with the city
  background, the activity stayed resumed and there were no fatal logs. The current `MainActivity.java`
  has not been compiled or run. Emulator and physical-device testing are required before release.
- Mobile AI is the scripted fallback. The desktop DeepSeek/Gemma model DLCs and Electron handler are
  not part of the Android build.

## Expo / EAS cloud build

`mobile-expo/` is a thin Expo SDK 58 shell (Android and iOS) around the hosted PWA. It uses
`react-native-webview` to load `EXPO_PUBLIC_GAME_URL` (default
`https://neon-city-3d-khaki.vercel.app/`). This is the cloud-build/upload path; the Capacitor project
in `android/` remains the bundled build. Rules without React Native code live in
`mobile-expo/shell-logic.js` and are tested by `tests/mobile-shell.test.mjs`.

What the shell does:

- Failed load: 'Neon City could not load. Check your connection.' with 'Try again'. It also retries
  when the app returns to the foreground.
- A killed web process remounts the page. The third within 60 s shows 'Neon City ran out of memory.
  Close other apps and try again.' A kill while the app is hidden is not counted; the page is
  loaded again on return.
- Android Back closes the open panel, else pauses; from the title or pause screen it leaves the app.
- Only the game's own origin loads inside the app. Other `https` links and `/privacy` open in the
  system browser; other schemes are dropped.
- Sets `window.NEON_SHELL = { version: 1, photo: true }`. A photo posted by the page is written to the
  cache and passed to the system share sheet; the page receives a `neon-shell-photo` event with `ok`.
  `ok` means the sheet opened and closed, not that the player saved the file.
- Keeps the screen awake while the game is loaded, shows a dark splash screen, and blocks the storage,
  overlay and vibrate permissions.

### What needs a store build

The app loads the live site, so a fix to the game (HTML, CSS, JavaScript, assets) reaches installed
apps when the site is deployed. A fix to the shell (`mobile-expo/`: errors, Back, permissions, splash,
photo sharing, versions) reaches players only through a new store build. Deploy changes that depend on
a new shell only after that build is out, or make the page check `window.NEON_SHELL`.

### Offline

The Android app and browsers keep an offline copy through the service worker, so the game starts offline
after the first full online visit, with the streets and rooms already loaded. This has not been checked on a physical device. Do not claim offline
play for the iOS app: WKWebView service worker support is not set up or tested.

EAS projects linked to the account (both owned by the logged-in `hey@stellarfirm.ai` user):

- `https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d`
  (project ID `2f927f90-aff3-446a-bd2d-df355fb5f4c1`, default)
- `https://expo.dev/accounts/stellarfirm-ai/projects/neon-city-3d`
  (project ID `dce170f6-5c3f-4f42-bd40-773cfb865cda`, select with `EXPO_ACCOUNT=stellarfirm-ai`)

`mobile-expo/app.config.js` maps `EXPO_ACCOUNT` to the right owner/project ID; default is
`stellarfirm.ai`. The same code can build or upload to either account:

```bash
cd mobile-expo
npm install
npx eas-cli build -p android --profile preview --non-interactive
EXPO_ACCOUNT=stellarfirm-ai npx eas-cli build -p android --profile preview-ai --non-interactive
# or upload an existing APK to the second account:
EXPO_ACCOUNT=stellarfirm-ai npx eas-cli upload -p android --build-path /path/to/app.apk
```

The `preview` profile builds an internal APK; `production` builds an Android App Bundle (AAB).

### iOS simulator

The Expo shell also has an iOS target (`com.astrocodelp.neoncity`, iPhone and iPad). From
`mobile-expo/`:

```bash
npm run ios
# or a standalone Release build for a booted simulator:
npx expo run:ios --configuration Release --device "iPhone 17 Pro" --no-bundler
```

This runs `expo prebuild`, installs CocoaPods, builds `NeonCity.app` and launches it in the selected
simulator. An earlier shell was verified on an iPhone 17 Pro simulator running iOS 26.0: it launched, loaded
the live PWA start screen and rendered the touch layout. `mobile-expo/ios/` is generated and
git-ignored; App Store distribution still needs an Apple Developer account, signing certificate and
App Store Connect metadata.

Screenshots from the phone layout and the iOS simulator are in `screenshots/mobile/`:
`ios-start.png` (iPhone 17 Pro simulator), `mobile-start.png`, `mobile-gameplay.png`,
`mobile-driving.png` and `mobile-galaxy.png`.

For Play submission, create a Google Play Console service account with **Release to testing tracks**
access for `com.astrocodelp.neoncity`, save its JSON key as
`mobile-expo/google-play-service-account.json` (git-ignored), and run:

```bash
cd mobile-expo
EXPO_ACCOUNT=stellarfirm.ai npx eas-cli submit -p android \
  --id <build-id-of-the-1.1.2-AAB> --profile production --non-interactive
```

The submit profile uploads to the `internal` track as a draft. No `1.1.2` build exists yet. The builds
below predate the current shell and are kept as a record:

- `stellarfirm.ai` 1.1.0 preview APK: build `6463143e-7108-4b8c-a5d2-fec538ca0f09` —
  <https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d/builds/6463143e-7108-4b8c-a5d2-fec538ca0f09>
  (APK: <https://expo.dev/artifacts/eas/Hn0motDOeJ7fLwddQHUsiLZtKtVzukoyN7X2AaJv9nI.apk>)
- `stellarfirm.ai` 1.1.1 production AAB (versionCode 3): build `80fadc6b-af9b-4bf1-aff7-451794917c8c` —
  <https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d/builds/80fadc6b-af9b-4bf1-aff7-451794917c8c>
  (AAB: <https://expo.dev/artifacts/eas/K5d2Sw7DE3shZfEcrYyq1Vt3rLqL85Ze89F3Aql7FFs.aab>)
- `stellarfirm.ai` 1.1.0 production AAB (versionCode 2, already used on Play):
  build `d0a4942b-d6fc-4683-b186-4e99d19ad494` —
  <https://expo.dev/accounts/stellarfirm.ai/projects/neon-city-3d/builds/d0a4942b-d6fc-4683-b186-4e99d19ad494>
- Earlier 1.0.0 previews: `stellarfirm.ai` build `fcd54953-6901-4ff3-a035-c1d91a55df18`,
  `stellarfirm-ai` build `82194519-e762-49e6-a55b-c330fddb42be`.

The `stellarfirm.ai` preview APK was installed and launched on the `Galaxy_S22` Android 16 emulator:
it loaded the hosted Neon City start screen with no fatal logs. That was an older build; the current
shell has not been run on an emulator or device.
