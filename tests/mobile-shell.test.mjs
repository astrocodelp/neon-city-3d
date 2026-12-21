import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const shell = require('../mobile-expo/shell-logic.js');
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const GAME = 'https://neon-city-3d-khaki.vercel.app/';

test('the WebView stays on the game; other https goes to the browser; the rest is dropped', () => {
  const verdict = (url, isTopFrame) => shell.navigationVerdict({ url, isTopFrame }, GAME);
  for (const url of [GAME, GAME.slice(0, -1), GAME + '?bench', GAME + 'index.html#x', 'about:blank']) {
    assert.equal(verdict(url), 'allow', url);
  }
  for (const url of [GAME + 'privacy', GAME + 'privacy.html', 'https://example.com/',
    'https://neon-city-3d-khaki.vercel.app.evil.test/', 'https://neon-city-3d-khaki.vercel.app@evil.test/']) {
    assert.equal(verdict(url), 'external', url);
  }
  for (const url of ['http://example.com/', 'blob:' + GAME + 'abc', 'data:text/html,x', 'mailto:a@b.test',
    'intent://x', 'file:///etc/hosts', 'javascript:alert(1)', 'http://neon-city-3d-khaki.vercel.app/']) {
    assert.equal(verdict(url), 'block', url);
  }
  assert.equal(verdict('https://example.com/frame', false), 'allow', 'sub frames are left alone');
});

test('a preview URL with a path still allows its own origin only', () => {
  const preview = 'http://192.168.1.5:8123/index.html';
  assert.equal(shell.isGameUrl('http://192.168.1.5:8123/js/game.js', preview), true);
  assert.equal(shell.isGameUrl('http://192.168.1.5:9999/', preview), false);
  assert.equal(shell.isGameUrl(GAME, ''), false);
});

test('three web process deaths inside a minute stop the remount loop', () => {
  let state = shell.noteCrash([], 1000);
  assert.equal(state.giveUp, false);
  state = shell.noteCrash(state.times, 20000);
  assert.equal(state.giveUp, false);
  state = shell.noteCrash(state.times, 59000);
  assert.equal(state.giveUp, true);
  // Old deaths age out, so an occasional kill over a long session never ends in the panel.
  assert.equal(shell.noteCrash([1000, 20000], 90000).giveUp, false);
  assert.deepEqual(shell.noteCrash([1000, 20000], 90000).times, [90000]);
});

test('page messages are limited to exit and a well formed photo', () => {
  assert.deepEqual(shell.parseShellMessage('exit'), { type: 'exit' });
  const data = Buffer.from('not really a png').toString('base64');
  assert.deepEqual(shell.parseShellMessage(JSON.stringify({ type: 'photo', name: 'neon-city-12.png', data })),
    { type: 'photo', name: 'neon-city-12.png', data });
  for (const raw of [undefined, 42, '', 'quit', '{', '[]', '"exit"', '{"type":"exit"}', '{"type":"other"}', 'null']) {
    assert.equal(shell.parseShellMessage(raw), null, String(raw));
  }
  for (const bad of [undefined, '', 'data:image/png;base64,' + data, 'abc', 'a b=', 7]) {
    assert.equal(shell.parseShellMessage(JSON.stringify({ type: 'photo', data: bad })).data, null, String(bad));
  }
});

test('photo names cannot leave the cache folder', () => {
  assert.equal(shell.photoName('../../etc/passwd'), 'etc-passwd.png');
  assert.equal(shell.photoName('a/b\\c.png'), 'a-b-c.png');
  assert.equal(shell.photoName(''), 'neon-city.png');
  assert.equal(shell.photoName(undefined), 'neon-city.png');
  assert.equal(shell.photoName('x'.repeat(200)).length, 68);
});

function runScript(script, page) {
  const events = [];
  const posted = [];
  const elements = page.elements || {};
  const document = {
    querySelector: selector => selector.split(',').map(part => part.trim()).map(part => {
      if (part.startsWith('.')) return elements[part] || null;
      const [, id, visibleOnly] = /^#([\w-]+)(:not\(\[hidden\]\))?$/.exec(part);
      const element = elements[id];
      return element && !(visibleOnly && element.hidden) ? element : null;
    }).find(Boolean) || null,
    dispatchEvent: event => events.push(event),
  };
  class Event { constructor(type, init) { Object.assign(this, { type }, init); } }
  const window = { ReactNativeWebView: { postMessage: message => posted.push(message) }, dispatchEvent: event => events.push(event) };
  new Function('window', 'document', 'KeyboardEvent', 'CustomEvent', script)(window, document, Event, Event);
  return { events, posted, window };
}

test('Back closes a panel first, then pauses, and only then leaves the app', () => {
  const back = elements => runScript(shell.BACK_SCRIPT, { elements });
  const start = hidden => ({ start: { hidden }, loading: { hidden: true } });

  let result = back(start(true));
  assert.equal(result.events[0].key, 'Escape', 'in play Back pauses');
  assert.deepEqual(result.posted, []);

  result = back(start(false));
  assert.deepEqual(result.posted, ['exit'], 'title or pause screen');
  assert.equal(result.events.length, 0);

  // Help opens over the title screen without hiding it.
  for (const id of shell.PANEL_IDS) {
    result = back({ ...start(false), [id]: { hidden: false } });
    assert.equal(result.events[0]?.key, 'Escape', id);
    assert.deepEqual(result.posted, [], id);
  }
  assert.deepEqual(back({ ...start(false), phone: { hidden: true } }).posted, ['exit']);
  assert.deepEqual(back({ start: { hidden: true }, loading: { hidden: false } }).posted, ['exit']);
  assert.deepEqual(back({}).posted, ['exit'], 'a page that is not the game');
});

test('Back closes the voiced intro instead of leaving the app', async () => {
  // The intro opens over the title screen, which stays visible.
  const elements = { start: { hidden: false }, loading: { hidden: true }, '.ai-cine-full': {} };
  const result = runScript(shell.BACK_SCRIPT, { elements });
  assert.equal(result.events[0]?.key, 'Escape');
  assert.deepEqual(result.posted, []);
  assert.match(await read('js/ai-media.js'), /'ai-cine ai-cine-full'/);
  const activity = await read('android/app/src/main/java/com/astrocodelp/neoncity/MainActivity.java');
  for (const selector of shell.PANEL_SELECTORS) assert.ok(activity.includes(selector), selector);
});

test('a photo that cannot be read still gets a failure reply', () => {
  const failed = { type: 'photo', name: 'neon-city.png', data: null };
  const huge = JSON.stringify({ type: 'photo', name: 'x', data: 'A'.repeat(shell.MAX_PHOTO_CHARS + 2000) });
  assert.deepEqual(shell.parseShellMessage(huge), failed);
  assert.deepEqual(shell.parseShellMessage('{"type":"photo",'), failed);
  assert.equal(shell.parseShellMessage('{"type":"other",'), null);
});

test('a web process lost while the app is hidden waits for the return', async () => {
  assert.equal(shell.isHidden('background'), true);
  assert.equal(shell.isHidden('inactive'), true);
  for (const state of ['active', 'unknown', null, undefined]) assert.equal(shell.isHidden(state), false, String(state));
  const app = await read('mobile-expo/App.js');
  assert.match(app, /if \(isHidden\(AppState\.currentState\)\) \{[^}]*setSuspended\(true\);\s*return;/);
  assert.match(app, /error \|\| suspended \? null/);
  const activity = await read('android/app/src/main/java/com/astrocodelp/neoncity/MainActivity.java');
  assert.match(activity, /isAtLeast\(Lifecycle\.State\.RESUMED\)\) \{\s*recoveryPending = true;\s*return;/);
  assert.match(activity, /void onResume\(\)[\s\S]*?recoveryPending = false;\s*restart\(\);/);
});

test('every dialog in index.html is one Back can close', async () => {
  const html = await read('index.html');
  for (const id of shell.PANEL_IDS) assert.match(html, new RegExp(`id="${id}"`), id);
  const dialogs = [...html.matchAll(/<[a-z]+\b[^>]*\brole="dialog"[^>]*>/g)]
    .map(match => /\bid="([^"]+)"/.exec(match[0])?.[1]).filter(Boolean);
  for (const id of dialogs) assert.ok(shell.PANEL_IDS.includes(id), id);
});

test('the injected scripts announce the shell and answer a photo', () => {
  assert.deepEqual(runScript(shell.SHELL_SCRIPT, {}).window.NEON_SHELL, { version: 1, photo: true });
  for (const ok of [true, false]) {
    const [event] = runScript(shell.photoReplyScript(ok), {}).events;
    assert.equal(event.type, 'neon-shell-photo');
    assert.deepEqual(event.detail, { ok });
  }
});

test('the app uses the shell rules and recovers from errors', async () => {
  const app = await read('mobile-expo/App.js');
  for (const name of ['navigationVerdict', 'noteCrash', 'parseShellMessage', 'BACK_SCRIPT', 'SHELL_SCRIPT']) {
    assert.match(app, new RegExp(name));
  }
  assert.match(app, /onContentProcessDidTerminate=\{onProcessGone\}/);
  assert.match(app, /onRenderProcessGone=\{onProcessGone\}/);
  assert.match(app, /Try again/);
  assert.match(app, /AppState\.addEventListener\('change'/);
  assert.match(app, /activateKeepAwakeAsync/);
  assert.doesNotMatch(app, /absoluteFillObject/);
  assert.doesNotMatch(app, /preventAutoHideAsync/);
  assert.equal(shell.MESSAGES.load, 'Neon City could not load. Check your connection.');
  assert.equal(shell.MESSAGES.memory, 'Neon City ran out of memory. Close other apps and try again.');
});

test('Expo config sets a dark splash, matching versions and no extra permissions', async () => {
  const { expo } = JSON.parse(await read('mobile-expo/app.json'));
  const pkg = JSON.parse(await read('mobile-expo/package.json'));
  assert.equal(pkg.version, expo.version);
  for (const name of ['expo-file-system', 'expo-keep-awake', 'expo-sharing', 'expo-splash-screen', 'expo-system-ui']) {
    assert.ok(pkg.dependencies[name], name);
  }
  const splash = expo.plugins.find(plugin => plugin[0] === 'expo-splash-screen')[1];
  assert.equal(splash.backgroundColor, '#07071a');
  for (const name of ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'VIBRATE']) {
    assert.ok(expo.android.blockedPermissions.includes(`android.permission.${name}`), name);
  }
  // The owner has not confirmed the export compliance answer.
  assert.equal(expo.ios.config?.usesNonExemptEncryption, undefined);
});

test('the store listing and mobile docs make no untrue offline claim', async () => {
  const listing = await read('play/listing.md');
  assert.doesNotMatch(listing, /plays the same offline once loaded/);
  assert.match(listing, /after the first full online visit/);
  assert.doesNotMatch(listing, /^\*\*Tags\*\*:.*offline/m);
});
