import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, stat } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const rootUrl = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, rootUrl), 'utf8');

test('Expo Android shell loads the hosted PWA and has EAS build profiles', async () => {
  const app = await read('mobile-expo/App.js');
  assert.match(app, /from 'react-native-webview'/);
  assert.match(app, /EXPO_PUBLIC_GAME_URL/);
  assert.match(app, /https:\/\/neon-city-3d-khaki\.vercel\.app\//);
  assert.match(app, /domStorageEnabled/);
  assert.match(app, /cacheEnabled/);
  const pkg = JSON.parse(await read('mobile-expo/package.json'));
  assert.ok(pkg.dependencies.expo);
  assert.ok(pkg.dependencies['react-native']);
  assert.ok(pkg.dependencies['react-native-webview']);
  assert.ok(pkg.scripts['build:android']);
  assert.ok(pkg.scripts.ios);
  const appConfig = JSON.parse(await read('mobile-expo/app.json')).expo;
  assert.equal(appConfig.ios.bundleIdentifier, 'com.astrocodelp.neoncity');
  assert.equal(appConfig.ios.supportsTablet, true);
  assert.equal(appConfig.version, '1.1.2');
  assert.equal(appConfig.ios.buildNumber, '3');
  assert.equal(appConfig.android.versionCode, 4);
  const eas = JSON.parse(await read('mobile-expo/eas.json'));
  assert.equal(eas.build.preview.android.buildType, 'apk');
  assert.equal(eas.build.preview.env.EXPO_ACCOUNT, 'stellarfirm.ai');
  assert.equal(eas.build['preview-ai'].android.buildType, 'apk');
  assert.equal(eas.build['preview-ai'].env.EXPO_ACCOUNT, 'stellarfirm-ai');
  assert.equal(eas.build.production.android.buildType, 'app-bundle');
  assert.equal(eas.build['production-ai'].env.EXPO_ACCOUNT, 'stellarfirm-ai');
  assert.equal(eas.submit.production.android.track, 'internal');
  assert.equal(eas.submit.production.android.serviceAccountKeyPath, './google-play-service-account.json');
});

test('Expo config is linked to both stellarfirm.ai and stellarfirm-ai accounts', async () => {
  const base = JSON.parse(await read('mobile-expo/app.json')).expo;
  assert.equal(base.name, 'Neon City');
  assert.equal(base.slug, 'neon-city-3d');
  assert.equal(base.android.package, 'com.astrocodelp.neoncity');
  assert.equal(base.owner, 'stellarfirm.ai');
  assert.match(base.extra.eas.projectId, /^[0-9a-f-]{36}$/);

  const resolve = require('../mobile-expo/app.config.js');
  const previous = process.env.EXPO_ACCOUNT;
  try {
    delete process.env.EXPO_ACCOUNT;
    const primary = resolve({ config: base });
    assert.equal(primary.owner, 'stellarfirm.ai');
    assert.equal(primary.extra.eas.projectId, '2f927f90-aff3-446a-bd2d-df355fb5f4c1');

    process.env.EXPO_ACCOUNT = 'stellarfirm-ai';
    const secondary = resolve({ config: base });
    assert.equal(secondary.owner, 'stellarfirm-ai');
    assert.equal(secondary.extra.eas.projectId, 'dce170f6-5c3f-4f42-bd40-773cfb865cda');

    process.env.EXPO_ACCOUNT = 'unknown-account';
    assert.throws(() => resolve({ config: base }), /Unknown EXPO_ACCOUNT/);
  } finally {
    if (previous === undefined) delete process.env.EXPO_ACCOUNT;
    else process.env.EXPO_ACCOUNT = previous;
  }
});

test('Expo shell icons and splash assets exist', async () => {
  for (const path of [
    'mobile-expo/assets/icon.png',
    'mobile-expo/assets/android-icon-foreground.png',
    'mobile-expo/assets/android-icon-monochrome.png',
    'mobile-expo/assets/splash-icon.png',
    'mobile-expo/assets/favicon.png',
  ]) {
    await stat(new URL(path, rootUrl));
  }
});
