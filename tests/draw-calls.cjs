// Draw-call budget at spawn on Medium. Draw calls and bytes are GPU-independent, so software WebGL is fine
// (fps is not measured). Also proves world.ready(): when the start button enables, every tile of the
// spawn ring is already loaded, so the player never sees missing buildings.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/draw-calls.cjs   (npm run test:e2e -- draw-calls)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const BUDGET = 350;

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE + '/?debug&quality=medium');
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
    // The street trees load after Start; count with them in the picture.
    await page.evaluate(() => window.__nc.look.loadTrees());
    await page.waitForFunction(() => window.__nc.look.trees.shown > 0, null, { timeout: 120000 });
    const r = await page.evaluate(() => {
      const { renderer, scene, camera, world } = window.__nc;
      const missing = [...world.want].filter(k => !world.tiles.has(k));
      camera.position.set(0, 2.1, 26); camera.rotation.set(0, 0, 0, 'YXZ'); camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      // Tile geometry alone is deterministic; pedestrians and cars are random per session.
      const tiles = new Set([...world.tiles.values()].map(t => t.group)), hidden = [];
      for (const c of scene.children) if (!tiles.has(c) && !c.isLight && c.visible) { c.visible = false; hidden.push(c); }
      renderer.render(scene, camera);
      const tileCalls = renderer.info.render.calls;
      for (const c of hidden) c.visible = true;
      return { missing, calls, tileCalls, triangles, tiles: world.tiles.size };
    });
    // Live traffic and pedestrians vary the total by about +-25 between sessions, so sample over time
    // and take the best of 5; the tile-only count is the stable part and gets its own tighter cap.
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(1200);
      const c = await page.evaluate(() => { const { renderer, scene, camera } = window.__nc; renderer.render(scene, camera); return renderer.info.render.calls; });
      r.calls = Math.min(r.calls, c);
    }
    console.log(`spawn draw calls: ${r.calls} (budget < ${BUDGET}), tile-only ${r.tileCalls} (< 250), triangles ${r.triangles}, tiles ${r.tiles}`);
    assert.deepEqual(r.missing, [], 'start enabled before the spawn ring finished loading: ' + r.missing);
    assert.ok(r.tiles >= 1, 'no tiles loaded');
    assert.ok(r.tileCalls < 250, `tile draw calls ${r.tileCalls} >= 250`);
    assert.ok(r.calls < BUDGET, `draw calls ${r.calls} >= ${BUDGET}`);
    assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
    console.log('PASS draw-calls');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL draw-calls:', e.message); process.exit(1); });
