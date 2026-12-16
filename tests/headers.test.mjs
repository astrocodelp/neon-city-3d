// vercel.json security headers and the local server that mirrors them (tools/serve.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { headersFor, loadHeaderRules, sourceToRegExp, startServer } from '../tools/serve.mjs';

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));

function directives(csp) {
  return Object.fromEntries(csp.split(';').map(d => d.trim()).filter(Boolean).map(d => {
    const [name, ...values] = d.split(/\s+/);
    return [name, values];
  }));
}

test('vercel.json stays a no-build static deployment', () => {
  assert.equal(config.buildCommand, null);
  assert.equal(config.outputDirectory, '.');
  assert.equal(config.installCommand, '');
});

test('every route gets CSP, nosniff and a referrer policy', async () => {
  const rules = await loadHeaderRules();
  for (const path of ['/', '/index.html', '/js/game.js', '/assets/city/tile_0_0.glb', '/vendor/three.module.js']) {
    const h = headersFor(rules, path);
    assert.ok(h['content-security-policy'], path);
    assert.equal(h['x-content-type-options'], 'nosniff', path);
    assert.equal(h['referrer-policy'], 'strict-origin-when-cross-origin', path);
  }
  assert.match(headersFor(rules, '/vendor/three.module.js')['cache-control'], /immutable/);
  assert.equal(headersFor(rules, '/js/game.js')['cache-control'], undefined);
});

test('CSP allows only same-origin code and the blob:/data: URLs three.js needs', async () => {
  const rules = await loadHeaderRules();
  const csp = directives(headersFor(rules, '/')['content-security-policy']);
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'"], 'no inline or eval script');
  assert.deepEqual(csp['object-src'], ["'none'"]);
  for (const d of ['img-src', 'media-src', 'connect-src']) {
    assert.ok(csp[d].includes("'self'") && csp[d].includes('blob:') && csp[d].includes('data:'), d);
  }
  for (const values of Object.values(csp)) {
    assert.ok(!values.includes("'unsafe-inline'") && !values.includes("'unsafe-eval'") && !values.includes('*'));
  }
});

test('source patterns translate like Vercel path patterns', () => {
  assert.ok(sourceToRegExp('/vendor/(.*)').test('/vendor/three.module.js'));
  assert.ok(!sourceToRegExp('/vendor/(.*)').test('/js/vendor/x.js'));
  assert.ok(sourceToRegExp('/(.*)').test('/'));
  assert.ok(!sourceToRegExp('/a.b/(.*)').test('/aXb/c'));
});

test('local server applies the headers and refuses paths outside the repo', async () => {
  const { url, close } = await startServer({ port: 0 });
  try {
    const page = await fetch(url + '/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.ok(page.headers.get('content-security-policy'));
    await page.arrayBuffer();
    const vendor = await fetch(url + '/vendor/three.module.js', { method: 'HEAD' });
    assert.match(vendor.headers.get('cache-control'), /immutable/);
    for (const evil of ['/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc%2fpasswd']) {
      const res = await fetch(url + evil);
      assert.equal(res.status, 404, evil);
      await res.arrayBuffer();
    }
  } finally {
    await close();
  }
});
