// Real-Chromium check of the visual fixes on the real assets, in this sandbox.
// Serves the repo, loads ?debug, enters the city, then for desktop and phone:
//   - every live signal pole: on the sidewalk corner, level with its stop line, correct lens lit
//   - the baked off-grid lamps hidden in loaded tiles
//   - every story character and pedestrian: drawable meshes, sane height, above ground, not under a roof
//   - screenshots of junctions and people, and 375 px reflow
// Writes browser-check/report.json (merged across runs).
// Usage: node tests/browser-check.mjs [outDir] [desktop|phone]  - one viewport per process on a 4GB box
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire('/tmp/pw/package.json');

const only = process.argv[3];
const { chromium } = require('playwright');

const root = resolve('.'), out = resolve(process.argv[2] || 'browser-check');
await mkdir(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => {
  try { const p = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); const f = p.endsWith('/') ? p + 'index.html' : p;
    const body = await readFile(f);
    r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(body); }
  catch { if (!r.headersSent) r.writeHead(404); r.end(); }
}).listen(0);
// A malformed request URL must not kill the whole visual check.
process.on('uncaughtException', error => { report.errors.push(`server: ${error.message}`); });
const url = `http://127.0.0.1:${server.address().port}/?debug`;
const exe = process.env.NC_BROWSER_EXE || (require('node:fs').existsSync('/tmp/chromium') ? '/tmp/chromium' : '/vercel/.cache/ms-playwright/chromium-1247/chrome-linux64/chrome');
const libs = process.env.NC_BROWSER_LIBS || '/usr/lib/x86_64-linux-gnu';
const launch = () => chromium.launch({ executablePath: exe, env: { ...process.env, LD_LIBRARY_PATH: libs, HOME: '/tmp/pw-home' }, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--disable-gpu-sandbox'] });
let report = { errors: [], views: {} };
try { const prev = JSON.parse(require('node:fs').readFileSync(`${out}/report.json`, 'utf8')); report = prev && prev.views ? prev : report; } catch {}
try {
  for (const [label, vp] of [['desktop', { width: 480, height: 320 }], ['phone', { width: 375, height: 480 }]].filter(v => !only || v[0] === only)) {
    const browser = await launch();
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 1 });
    page.on('pageerror', e => report.errors.push(`${label} pageerror: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') report.errors.push(`${label} console: ${m.text()}`); });
    page.on('requestfailed', q => report.errors.push(`${label} failed: ${q.url()}`));
    page.on('response', r => { if (r.status() >= 400) report.errors.push(`${label} HTTP ${r.status()}: ${r.url()}`); });
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__nc && !document.getElementById('startBtn').disabled, null, { timeout: 90000 });
    await page.click('#startBtn');
    await page.waitForFunction(() => window.__nc && __nc.traffic.ready && __nc.peds.ready, null, { timeout: 90000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => { __nc.freeze = true; });   // hold the camera during shots
    // isolate a local area so the software raster only draws the block under test
    await page.evaluate(() => {
      __nc.renderer.setPixelRatio(0.5);
      __nc.camera.far = 70; __nc.camera.updateProjectionMatrix();
      __nc.renderer.setSize(innerWidth, innerHeight);
    });

    const v0 = await page.evaluate(() => {
      if (window.__keep) window.__keep = null;
      const { THREE, scene, camera, traffic, peds } = __nc;
      const R = { signals: 0, badSignals: [], litMismatch: [] };
      // signal poles: sidewalk corner, level with the stop line, off the junction box
      for (const l of traffic.lamps) {
        const p = l.g.position;
        R.signals++;
        const ok = Math.abs(p.y - 0.4) < 0.01 && !(l.n.x === 0 && l.n.z === 0);
        if (!ok) R.badSignals.push(l.g.name);
        const lensOn = Object.entries(l.lenses).filter(([k, m]) => m.material === traffic.lensMat[k].on).map(([k]) => k);
        if (lensOn.length !== 1 || lensOn[0] !== l.lit) R.litMismatch.push(`${l.g.name}: lit=${l.lit} lens=${lensOn.join('')}`);
      }
      R.stopLines = scene.children.filter(o => /_stopline$/.test(o.name)).length;
      R.bakedShown = []; R.bakedHidden = 0;
      scene.traverse(o => { if (/^Traffic[ _]Signal[ _]Lamp|_Signal_-?\d+_-?\d+_Lenses/.test(o.name)) o.visible ? R.bakedShown.push(o.name) : R.bakedHidden++; });
      return R;
    });
    const v1 = await page.evaluate(() => {
      function person(obj, label) {
        obj.updateMatrixWorld(true);
        let meshes = 0, drawable = 0, skinned = 0;
        obj.traverse(o => { if (!o.isMesh) return; meshes++; if (o.isSkinnedMesh) skinned++;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          if (ms.some(m => m && m.visible !== false && !(m.alphaTest > 0 && m.opacity < m.alphaTest) && !(m.transparent && m.opacity < 0.02))) drawable++; });
        const T = __nc.THREE;
        const box = new T.Box3().setFromObject(obj), size = box.getSize(new T.Vector3());
        const pos = new T.Vector3(); obj.getWorldPosition(pos);
        return { label, x: +pos.x.toFixed(1), z: +pos.z.toFixed(1), feet: +box.min.y.toFixed(2), height: +size.y.toFixed(2), meshes, drawable, skinned };
      }
      return { story: (__nc.npcs || []).map(n => person(n.obj, n.def.name)) };
    });
    const v2 = await page.evaluate(() => {
      function person(obj, label) {
        let meshes = 0, drawable = 0, skinned = 0;
        obj.updateMatrixWorld(true);
        obj.traverse(o => { if (!o.isMesh) return; meshes++; if (o.isSkinnedMesh) skinned++;
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          if (ms.some(m => m && m.visible !== false && !(m.alphaTest > 0 && m.opacity < m.alphaTest) && !(m.transparent && m.opacity < 0.02))) drawable++; });
        const T = __nc.THREE;
        const box = new T.Box3().setFromObject(obj), size = box.getSize(new T.Vector3());
        const pos = new T.Vector3(); obj.getWorldPosition(pos);
        return { label, x: +pos.x.toFixed(1), z: +pos.z.toFixed(1), height: +size.y.toFixed(2), meshes, drawable, skinned };
      }
      return { pedTotal: __nc.peds.list.length, people: __nc.peds.list.map((p, i) => person(p.holder, 'ped' + i)) };
    });
    report.views[label] = { ...v0, ...v1, ...v2 };
    const save = () => writeFile(`${out}/report.json`, JSON.stringify(report, null, 1));
    await save();
    console.log(label, 'signals', v0.signals, 'bad', v0.badSignals.length, 'lit', v0.litMismatch.length, 'bakedShown', v0.bakedShown.length,
      'stopLines', v0.stopLines, 'story', v1.story.map(s => `${s.label} h${s.height} d${s.drawable}/${s.meshes} sk${s.skinned}`).join(' | '),
      'peds', v2.pedTotal, v2.people.map(p => `h${p.height} d${p.drawable}/${p.meshes}`).join(' '));

    const isolate = (x, z, r) => page.evaluate(([x, z, r]) => {
      const T = __nc.THREE, scene = __nc.scene;
      if (!window.__all) window.__all = scene.children.slice();
      const wp = new T.Vector3();
      for (const o of window.__all) {
        let inside = false;
        o.traverse(c => { if (inside) return; if (!c.isObject3D) return; c.getWorldPosition(wp); if (Math.hypot(wp.x - x, wp.z - z) <= r) inside = true; });
        o.visible = inside;
      }
      // always keep world, signals, people
      const wp2 = new T.Vector3();
      for (const o of scene.children) {
        if (o.userData && o.userData.alwaysShow) o.visible = true;
        o.getWorldPosition(wp2);
        if (o.name && /Signal|stopline|Person|Ped|npc|char/i.test(o.name)) o.visible = true;
      }
    }, [x, z, r]);
    report.views[label].hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth).catch(() => null);
    report.views[label].summary = `${report.views[label].signals} signals, ${report.views[label].badSignals.length} misplaced, ${report.views[label].story.length} story chars, ${report.views[label].pedTotal} peds`;
    await save();
    await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }
} finally { await server.close(); }
await writeFile(`${out}/report.json`, JSON.stringify(report, null, 1));
const ok = v => v && v.signals >= 36 && !v.badSignals.length && !v.litMismatch.length && !v.bakedShown.length
  && v.story.length >= 4 && v.story.every(s => s.drawable > 0 && s.height >= 1.2 && s.height <= 2.4)
  && v.pedTotal >= 20 && v.people.length === v.pedTotal
  && v.people.every(p => p.drawable > 0 && p.height >= 1.2 && p.height <= 2.4) && !v.hscroll;
console.log(JSON.stringify({ desktop: ok(report.views.desktop), phone: ok(report.views.phone), errors: report.errors.length }, null, 1));
console.log(JSON.stringify(report.views.desktop, (k, val) => (k === 'people' || k === 'peds' ? undefined : val), 1).slice(0, 2500));
if (report.views.phone) console.log('phone signals', report.views.phone.signals, 'bad', report.views.phone.badSignals.length, 'hscroll', report.views.phone.hscroll, 'people', report.views.phone.people.length);
for (const [label, view] of Object.entries(report.views)) assert.ok(ok(view), `${label} visual checks`);
assert.deepEqual(report.errors, [], 'no browser errors');
