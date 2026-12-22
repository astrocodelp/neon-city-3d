// PWA browser harness: the manifest is served, the service worker installs, the shell is
// cached, and a repeat visit still boots from the service worker cache while offline.
// Usage: BASE_URL=http://127.0.0.1:8123 [CHROME_PATH=...] node tests/pwa-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`); });
  try {
    const manifestResponse = await context.request.get(BASE + '/manifest.webmanifest');
    assert.equal(manifestResponse.status(), 200);
    assert.match(manifestResponse.headers()['content-type'] || '', /manifest\+json/);
    const manifest = await manifestResponse.json();
    assert.equal(manifest.display, 'standalone');

    await page.goto(BASE + '/?nogl', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    const link = await page.evaluate(() => document.querySelector('link[rel="manifest"]')?.getAttribute('href'));
    assert.equal(link, 'manifest.webmanifest');

    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const registration = await navigator.serviceWorker.ready;
      return Boolean(registration.active && navigator.serviceWorker.controller);
    }, null, { timeout: 30000 });
    const state = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const keys = await caches.keys();
      const cache = await caches.open(keys.find(key => key.startsWith('neon-city-')) || 'missing');
      return {
        scope: registration.scope,
        active: registration.active?.state,
        controller: Boolean(navigator.serviceWorker.controller),
        cacheKeys: keys,
        hasIndex: Boolean(await cache.match('./index.html')),
        hasManifest: Boolean(await cache.match('./manifest.webmanifest')),
      };
    });
    assert.equal(state.active, 'activated');
    assert.equal(state.controller, true);
    assert.ok(state.cacheKeys.some(key => key.startsWith('neon-city-')));
    assert.equal(state.hasIndex, true, 'app shell should be cached on install');
    assert.equal(state.hasManifest, true);

    // Reload once online so runtime module and city requests go through the service worker.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(500);

    // Chrome's own installability audit (the same engine PWABuilder/Lighthouse build on).
    const cdp = await context.newCDPSession(page);
    const appManifest = await cdp.send('Page.getAppManifest');
    assert.match(appManifest.url, /manifest\.webmanifest$/);
    assert.deepEqual(appManifest.errors, [], 'manifest parse errors');
    const installability = await cdp.send('Page.getInstallabilityErrors');
    // Playwright runs in an incognito context; Chrome reports that separately from manifest/SW issues.
    const installabilityErrors = installability.installabilityErrors.filter(entry => entry.errorId !== 'in-incognito');
    assert.deepEqual(installabilityErrors, [], 'Chrome installability errors');

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    const offline = await page.evaluate(() => ({
      title: document.title,
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
      startReady: !document.querySelector('#startBtn').disabled,
    }));
    assert.equal(offline.title, 'Neon City');
    assert.equal(offline.manifest, 'manifest.webmanifest');
    assert.equal(offline.startReady, true);
    assert.deepEqual(problems, [], 'PWA problems:\n' + problems.join('\n'));

    // A first visit: everything was fetched before the worker took over, then the network goes.
    await context.setOffline(false);
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const first = await fresh.newPage();
    await first.goto(BASE + '/?nogl', { waitUntil: 'domcontentloaded' });
    await first.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await first.waitForFunction(async () => {
      const key = (await caches.keys()).find(name => name.startsWith('neon-city-'));
      if (!key) return false;
      const cache = await caches.open(key);
      for (const entry of performance.getEntriesByType('resource')) {
        const url = new URL(entry.name);
        if (url.origin !== location.origin || url.pathname.endsWith('/sw.js') || /\.(mp4|webm)$/.test(url.pathname)) continue;
        if (!(await cache.match(entry.name))) return false;
      }
      return true;
    }, null, { timeout: 120000, polling: 500 });
    await fresh.setOffline(true);
    await first.reload({ waitUntil: 'domcontentloaded' });
    await first.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await fresh.close();

    // A module that never arrives leaves a way out instead of an endless loading screen.
    const broken = await browser.newContext({ serviceWorkers: 'block' });
    const stuck = await broken.newPage();
    await stuck.route('**/js/world.js*', route => route.abort());
    await stuck.goto(BASE + '/?nogl', { waitUntil: 'domcontentloaded' });
    await stuck.waitForSelector('#boot-retry', { timeout: 30000 });
    assert.equal(await stuck.textContent('#load-text'), 'The city could not load. Check your connection.');
    assert.equal(await stuck.textContent('#boot-retry'), 'Try again');
    await stuck.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/boot-failed.png' : undefined });
    await stuck.unroute('**/js/world.js*');
    await stuck.click('#boot-retry');
    await stuck.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    await broken.close();
    console.log('PASS pwa-browser: manifest served, installable, service worker controls the page, offline reload boots, first visit works offline, a failed module offers a retry');
  } finally {
    await context.setOffline(false).catch(() => {});
    await browser.close();
  }
})().catch(error => { console.error('FAIL pwa-browser:', error.message); process.exit(1); });
