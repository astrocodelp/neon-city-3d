import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';

const rootUrl = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, rootUrl), 'utf8');

test('Capacitor config targets Android with the staged www folder', async () => {
  const config = JSON.parse(await read('capacitor.config.json'));
  assert.equal(config.appId, 'com.astrocodelp.neoncity');
  assert.equal(config.appName, 'Neon City');
  assert.equal(config.webDir, 'www');
  assert.equal(config.backgroundColor, '#07071a');
  assert.equal(config.server.androidScheme, 'https');
  assert.equal(config.server.cleartext, false);
  assert.equal(config.android.allowMixedContent, false);
  const pkg = JSON.parse(await read('package.json'));
  for (const script of ['mobile:build', 'android:sync', 'android:build', 'android:release', 'android:open']) {
    assert.ok(pkg.scripts[script], `${script} script exists`);
  }
  assert.ok(pkg.devDependencies['@capacitor/core']);
  assert.ok(pkg.devDependencies['@capacitor/cli']);
  assert.ok(pkg.devDependencies['@capacitor/android']);
});

test('Android project has Neon City manifest, activity, icons and splash', async () => {
  const manifest = await read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:hardwareAccelerated="true"/);
  assert.match(manifest, /android:largeHeap="true"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:label="@string\/app_name"/);
  const strings = await read('android/app/src/main/res/values/strings.xml');
  assert.match(strings, /<string name="app_name">Neon City<\/string>/);
  const activity = await read('android/app/src/main/java/com/astrocodelp/neoncity/MainActivity.java');
  assert.match(activity, /extends BridgeActivity/);
  assert.match(activity, /FLAG_KEEP_SCREEN_ON/);
  assert.match(activity, /OnBackPressedCallback/);
  assert.match(activity, /onRenderProcessGone[\s\S]*?return true/);
  assert.match(activity, /CRASH_LIMIT = 3/);
  // The Java copy of the Back rule must list the same panels as the Expo shell.
  const { PANEL_IDS } = createRequire(import.meta.url)('../mobile-expo/shell-logic.js');
  for (const id of PANEL_IDS) assert.ok(activity.includes(`#${id}:not([hidden])`), id);
  const gradle = await read('android/app/build.gradle');
  assert.match(gradle, /applicationId "com\.astrocodelp\.neoncity"/);
  const wrapper = await read('android/gradle/wrapper/gradle-wrapper.properties');
  assert.match(wrapper, /gradle-/);
  const background = await read('android/app/src/main/res/values/ic_launcher_background.xml');
  assert.match(background, /#07071A/);
  for (const path of [
    'android/app/src/main/res/mipmap-mdpi/ic_launcher.png',
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png',
    'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    'android/app/src/main/res/drawable/splash.png',
    'android/gradlew',
  ]) {
    await stat(new URL(path, rootUrl));
  }
});

test('mobile staging and Android build scripts cover the static game and toolchains', async () => {
  const mobile = await read('tools/build-mobile.mjs');
  for (const entry of ["'index.html'", "'manifest.webmanifest'", "'sw.js'", "'js'", "'utils'", "'assets'", "'data'", "'icons'"]) {
    assert.ok(mobile.includes(entry), `build-mobile copies ${entry}`);
  }
  assert.ok(!mobile.includes("'screenshots'"), 'store screenshots stay out of the app');
  const android = await read('tools/build-android.mjs');
  assert.match(android, /\['sync', 'android'\]/);
  assert.match(android, /assembleDebug/);
  assert.match(android, /bundleRelease/);
  assert.match(android, /JAVA_HOME/);
  assert.match(android, /ANDROID_HOME/);
  const gitignore = await read('.gitignore');
  assert.match(gitignore, /\/www\//);
  assert.match(gitignore, /\/android\/local\.properties/);
});
