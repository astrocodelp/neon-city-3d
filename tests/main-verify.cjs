// Post-merge verification of main: does the game actually boot and draw?
// Usage: BASE_URL=http://127.0.0.1:8193 node tests/main-verify.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8193';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'],
  });
  try {
    for (const phone of [false, true]) {
      const page = await browser.newPage({
        viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 },
        hasTouch: phone, isMobile: phone,
      });
      const errors = [], failedReqs = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', r => failedReqs.push(r.url()));

      await page.goto(BASE + '/?debug', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#startBtn', { timeout: 30000 });
      await page.focus('#startBtn');
      if (phone) await page.tap('#startBtn'); else await page.keyboard.press('Enter');

      // wait for the debug handle, then for at least one rendered frame
      await page.waitForFunction(() => !!window.__nc, null, { timeout: 60000 });
      await page.waitForFunction(() => window.__nc?.renderer?.info?.render?.frame > 3, null, { timeout: 90000 });
      // tiles stream in asynchronously; wait for real city geometry
      await page.waitForFunction(() => (window.__nc?.world?.tileCount ?? 0) > 0, null, { timeout: 120000 });
      await page.waitForFunction(() => window.__nc.renderer.info.render.triangles > 5000, null, { timeout: 120000 });
      // Software GL can lose/restore the context while tiles upload, which resets
      // renderer.info.render.frame. Wait for frames again after the scene is loaded,
      // otherwise the assertion below can observe the reset counter at 1.
      await page.waitForFunction(() => window.__nc.renderer.info.render.frame > 3, null, { timeout: 90000 });

      const info = await page.evaluate(() => {
        const nc = window.__nc;
        const c = document.querySelector('canvas');
        // sample the centre of the canvas to prove it is not a black screen
        const gl = nc.renderer.getContext();
        const px = new Uint8Array(4);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        gl.readPixels(Math.floor(w / 2), Math.floor(h / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        // drawing buffer is not preserved after compositing; the screenshot is the real proof
        void px;
        return {
          frame: nc.renderer.info.render.frame,
          triangles: nc.renderer.info.render.triangles,
          calls: nc.renderer.info.render.calls,
          geometries: nc.renderer.info.memory.geometries,
          textures: nc.renderer.info.memory.textures,
          canvasW: c?.width, canvasH: c?.height,
          centrePixel: null,
          playerY: nc.state?.player?.y ?? nc.player?.position?.y ?? null,
          money: nc.state?.money ?? null,
          doors: nc.venues ? 'venues' : null,
          tiles: nc.world?.tileCount ?? null,
        };
      });

      const label = phone ? 'phone 390x844' : 'desktop 1280x720';
      console.log(`\n--- ${label} ---`);
      console.log(JSON.stringify(info, null, 1));
      console.log('pageerrors:', errors.length ? errors : 'none');
      const real404 = failedReqs.filter(u => !/favicon/i.test(u));
      console.log('failed requests:', real404.length ? real404 : 'none');

      assert.ok(info.frame > 3, 'should render frames');
      assert.ok(info.triangles > 5000, `should draw real geometry, got ${info.triangles}`);
      assert.equal(real404.length, 0, 'no failed asset requests');
      assert.deepEqual(errors, [], 'no page errors');

      const shot = `browser-check/main-${phone ? 'phone' : 'desktop'}.png`;
      await page.screenshot({ path: shot });
      await page.close();

      // the screenshot is the real proof the frame is not black
      const { execFileSync } = require('node:child_process');
      const stats = JSON.parse(execFileSync('python3', ['-c', `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
# ignore the HUD edges: sample the middle band where the 3D view is
box = im.crop((0, int(h*0.15), w, int(h*0.75)))
px = list(box.getdata())
n = len(px)
mean = [sum(c[i] for c in px)/n for i in range(3)]
uniq = len(set(px))
bright = sum(1 for c in px if sum(c) > 30)/n
print(json.dumps({'w': w, 'h': h, 'mean': [round(m,1) for m in mean],
                  'distinct_colours': uniq, 'lit_fraction': round(bright,3)}))
`, shot], { encoding: 'utf8' }));
      console.log('screenshot:', JSON.stringify(stats));
      assert.ok(stats.distinct_colours > 500, `view should show a lit 3D scene, got ${stats.distinct_colours} colours`);
      assert.ok(stats.lit_fraction > 0.5, `most of the view should be lit, got ${stats.lit_fraction}`);
      assert.ok(stats.mean.reduce((a, b) => a + b, 0) > 30, 'view should not be black');
    }
    console.log('\nVERDICT: main boots, renders real geometry, no errors.');
  } finally {
    await browser.close();
  }
})();
