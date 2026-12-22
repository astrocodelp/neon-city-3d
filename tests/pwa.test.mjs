import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { canRegisterServiceWorker, isNativeShell, registerPWA } from '../js/pwa.js';
import { headersFor, loadHeaderRules } from '../tools/serve.mjs';

const rootUrl = new URL('../', import.meta.url);
const pngSize = async path => {
  const bytes = await readFile(new URL(path, rootUrl));
  assert.equal(bytes.toString('ascii', 1, 4), 'PNG', `${path} should be a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

test('web app manifest is installable and references real icons and screenshots', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', rootUrl), 'utf8'));
  assert.equal(manifest.name, 'Neon City 3D');
  assert.equal(manifest.short_name, 'Neon City');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#07071a');
  assert.equal(manifest.background_color, '#07071a');
  assert.equal(manifest.prefer_related_applications, false);
  const icon192 = manifest.icons.find(icon => icon.sizes === '192x192' && icon.purpose === 'any');
  const icon512 = manifest.icons.find(icon => icon.sizes === '512x512' && icon.purpose === 'any');
  assert.ok(icon192, 'PWABuilder requires a 192x192 any-purpose icon');
  assert.ok(icon512, 'PWABuilder requires a 512x512 any-purpose icon');
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'), 'maskable icon is present');
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    const [width, height] = icon.sizes.split('x').map(Number);
    assert.deepEqual(await pngSize(icon.src), { width, height });
  }
  for (const shot of manifest.screenshots) {
    assert.equal(shot.type, 'image/png');
    const [width, height] = shot.sizes.split('x').map(Number);
    assert.deepEqual(await pngSize(shot.src), { width, height });
  }
  assert.ok(manifest.screenshots.some(shot => shot.form_factor === 'wide'));
  assert.ok(manifest.screenshots.some(shot => shot.form_factor === 'narrow'));
});

test('index links the manifest, icons and theme, and registers the PWA', async () => {
  const html = await readFile(new URL('index.html', rootUrl), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<meta name="theme-color" content="#07071a">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes">/);
  const game = await readFile(new URL('js/game.js', rootUrl), 'utf8');
  assert.match(game, /import \{ registerPWA \} from '\.\/pwa\.js';/);
  assert.match(game, /registerPWA\(\{ canReload: \(\) => !started \}\);/);
});

test('service worker shell files exist and caching is offline-first for repeat visits', async () => {
  const sw = await readFile(new URL('sw.js', rootUrl), 'utf8');
  const block = sw.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(block, 'SHELL list is present');
  const shell = [...block[1].matchAll(/'\.\/([^']*)'/g)].map(match => match[1]).filter(Boolean);
  assert.ok(shell.includes('index.html'));
  assert.ok(shell.includes('manifest.webmanifest'));
  for (const path of shell) await stat(new URL(path, rootUrl));
  assert.match(sw, /addEventListener\('install'/);
  assert.match(sw, /addEventListener\('activate'/);
  assert.match(sw, /addEventListener\('fetch'/);
  assert.match(sw, /request\.mode === 'navigate'/);
  assert.match(sw, /request\.headers\.has\('range'\)/);
  assert.match(sw, /staleWhileRevalidate/);
  assert.match(sw, /cache: 'reload'/);
});

test('service worker registration skips Electron and Capacitor native shells', () => {
  const navigator = { serviceWorker: {} };
  assert.equal(canRegisterServiceWorker({ location: { protocol: 'https:' }, navigator, root: {} }), true);
  assert.equal(canRegisterServiceWorker({ location: { protocol: 'http:' }, navigator, root: {} }), true);
  assert.equal(canRegisterServiceWorker({ location: { protocol: 'file:' }, navigator, root: {} }), false);
  assert.equal(canRegisterServiceWorker({ location: { protocol: 'https:' }, navigator: {}, root: {} }), false);
  assert.equal(isNativeShell({ Capacitor: { isNativePlatform: () => true } }), true);
  assert.equal(isNativeShell({ Capacitor: { getPlatform: () => 'android' } }), true);
  assert.equal(isNativeShell({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }), false);
  assert.equal(canRegisterServiceWorker({
    location: { protocol: 'https:' }, navigator, root: { Capacitor: { isNativePlatform: () => true } },
  }), false);
});

test('server and Vercel serve manifest and service worker with correct headers', async () => {
  const rules = await loadHeaderRules();
  const sw = headersFor(rules, '/sw.js');
  assert.match(sw['cache-control'], /no-cache/);
  assert.equal(sw['service-worker-allowed'], '/');
  const manifest = headersFor(rules, '/manifest.webmanifest');
  assert.match(manifest['content-type'], /application\/manifest\+json/);
  const serve = await readFile(new URL('tools/serve.mjs', rootUrl), 'utf8');
  assert.match(serve, /\.webmanifest': 'application\/manifest\+json/);
});

test('Vercel ignores only root build folders and keeps nested game assets', async () => {
  const ignore = await readFile(new URL('.vercelignore', rootUrl), 'utf8');
  const patterns = ignore.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  for (const pattern of patterns) {
    if (['models', 'play', 'docs', 'vendor', 'android', 'release', 'desktop', 'steam', 'tests', 'tools'].includes(pattern)) {
      assert.fail(`.vercelignore pattern "${pattern}" is not root-anchored and would exclude nested assets`);
    }
  }
  assert.ok(patterns.includes('/models'), 'root models folder stays excluded');
  assert.ok(patterns.includes('/play'), 'root Play listing assets stay excluded');
});

test('a cached binary asset is served without a request; other cached files are revalidated', async () => {
  const listeners = {}, stored = new Map(), requests = [];
  const cache = { match: async r => stored.get(r.url), put: async (r, response) => { stored.set(r.url, response); }, addAll: async () => {} };
  const response = { status: 200, type: 'basic', clone() { return this; } };
  runInNewContext(await readFile(new URL('sw.js', rootUrl), 'utf8'), {
    URL, Request: class {}, Response: class {},
    caches: { open: async () => cache },
    fetch: async (request, init) => { requests.push([request.url, init?.cache]); return response; },
    self: { location: { origin: 'https://x.test' }, addEventListener: (type, fn) => { listeners[type] = fn; } },
  });
  const get = async path => {
    let answer;
    listeners.fetch({ request: { method: 'GET', url: 'https://x.test' + path, mode: 'cors', headers: { has: () => false } }, respondWith: p => { answer = p; } });
    await answer;
    await new Promise(resolve => setImmediate(resolve));
  };
  for (const path of ['/assets/models/Vehicles/Taxi.glb?v=5', '/assets/city/tex/ab12.webp', '/js/game.js', '/assets/ai/manifest.json']) {
    requests.length = 0;
    await get(path);
    assert.deepEqual(requests, [['https://x.test' + path, 'reload']], 'a miss is fetched in full');
    requests.length = 0;
    await get(path);
    const binary = /\.(glb|webp)/.test(path);
    assert.deepEqual(requests, binary ? [] : [['https://x.test' + path, 'no-cache']], path);
  }
});

function fakeRoot({ controller, resources = [] }) {
  const listeners = {}, posted = [];
  let reloads = 0;
  const registration = { active: { postMessage: m => posted.push(m) }, update: async () => {} };
  const root = {
    location: { protocol: 'https:', origin: 'https://x.test', reload: () => { reloads++; } },
    navigator: { serviceWorker: {
      controller, ready: Promise.resolve(registration), register: async () => registration,
      addEventListener: (type, fn) => { listeners[type] = fn; },
    } },
    document: { readyState: 'complete' },
    performance: { getEntriesByType: () => resources.map(name => ({ name })) },
    PerformanceObserver: class { observe() {} },
  };
  return { root, listeners, posted, reloads: () => reloads };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('an update reloads the menu but never a game in progress', async () => {
  for (const [started, expected] of [[false, 1], [true, 0]]) {
    const fake = fakeRoot({ controller: {} });
    await registerPWA({ root: fake.root, canReload: () => !started });
    fake.listeners.controllerchange();
    fake.listeners.controllerchange();
    assert.equal(fake.reloads(), expected);
  }
  const first = fakeRoot({ controller: null });
  await registerPWA({ root: first.root });
  first.listeners.controllerchange();
  assert.equal(first.reloads(), 0, 'the first worker taking over is not an update');
});

test('a first visit tells the worker which of its own files it already loaded', async () => {
  const fake = fakeRoot({ controller: null, resources: ['https://x.test/js/game.js', 'https://cdn.test/other.js'] });
  await registerPWA({ root: fake.root });
  await settle();
  assert.deepEqual(fake.posted, [{ type: 'cache', urls: ['https://x.test/js/game.js'] }]);
});

test('the worker caches the listed files, skips films and keeps what it has', async () => {
  const listeners = {}, stored = new Map([['https://x.test/game.css', {}]]), fetched = [];
  const cache = { match: async url => stored.get(url), put: async (url, response) => { stored.set(url, response); }, addAll: async () => {} };
  runInNewContext(await readFile(new URL('sw.js', rootUrl), 'utf8'), {
    URL, Request: class {}, Response: class {},
    caches: { open: async () => cache },
    fetch: async url => { fetched.push(url); return { status: url.includes('missing') ? 404 : 200, type: 'basic' }; },
    self: { location: { origin: 'https://x.test' }, addEventListener: (type, fn) => { listeners[type] = fn; } },
  });
  let done;
  listeners.message({ data: { type: 'cache', urls: [
    'https://x.test/js/game.js', 'https://x.test/game.css', 'https://x.test/assets/ai/a.mp4',
    'https://x.test/sw.js', 'https://cdn.test/x.js', 'https://x.test/missing.png',
  ] }, waitUntil: promise => { done = promise; } });
  await done;
  assert.deepEqual(fetched, ['https://x.test/js/game.js', 'https://x.test/missing.png']);
  assert.ok(stored.has('https://x.test/js/game.js'));
  assert.ok(!stored.has('https://x.test/missing.png'));
});
