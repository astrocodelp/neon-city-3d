// Boot smoke test: the game loads under the production headers (CSP included),
// reaches the start screen and enters the city with no page errors, CSP
// violations or failed requests. Uses ?nogl so software-GL machines stay fast.
// Usage: BASE_URL=http://127.0.0.1:8123 [CHROME_PATH=...] [SMOKE_DRAW=1] node tests/e2e-smoke.cjs
// SMOKE_DRAW=1 drops ?nogl so the WebGL draw path (textures, video) runs too.
// (`npm run test:e2e` starts tools/serve.mjs and sets BASE_URL for you.)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const problems = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', e => {
        window.__cspViolations.push(`${e.violatedDirective} blocked ${e.blockedURI || '(inline)'}`);
      });
    });
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('console', m => { if (/Content Security Policy/i.test(m.text())) problems.push('csp: ' + m.text()); });
    page.on('requestfailed', r => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
    page.on('response', r => { if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`); });

    const response = await page.goto(BASE + (process.env.SMOKE_DRAW ? '/?debug' : '/?debug&nogl'));
    const csp = response.headers()['content-security-policy'];
    console.log('CSP header:', csp ? 'present' : 'absent');
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 240000 });
    console.log('start screen ready');
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => document.querySelector('#start').hidden, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const violations = await page.evaluate(() => window.__cspViolations);
    problems.push(...violations.map(v => 'csp: ' + v));
    const hud = await page.evaluate(() => !document.querySelector('#hud').hidden);
    assert.ok(hud, 'HUD should be visible after entering the city');
    assert.deepEqual(problems, [], 'boot problems:\n' + problems.join('\n'));
    console.log('PASS e2e smoke: booted, entered the city, 0 page errors, 0 CSP violations, 0 failed requests');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL e2e smoke:', error.message); process.exit(1); });
