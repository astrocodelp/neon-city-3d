// The city look in a real browser: every preset draws, the glow pass survives a resize, a lost
// WebGL context and a refusal, and the video screens start, hold, stop and let go.
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/city-look-browser.cjs   (npm run test:e2e -- city-look-browser)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

// Draw one city frame and say what came out: brightness, counts and passes.
const frame = page => page.evaluate(() => {
  const { renderer, scene, camera, gfx } = window.__nc, gl = renderer.getContext();
  window.__draw.call(gfx, scene, camera, { playing: false });
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let sum = 0, lo = 255, hi = 0;
  for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const post = gfx.look.post;
  return { w, h, mean: sum / (w * h), range: hi - lo, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    size: post?.size ?? null, passes: post?.passes ?? 0, error: gl.getError(), target: renderer.getRenderTarget() === null };
});
const seen = (f, what) => {
  assert.ok(f.mean > 8 && f.range > 60, what + ' drew a flat or black picture: ' + JSON.stringify(f));
  assert.equal(f.error, 0, what + ': WebGL error ' + f.error);
  assert.ok(f.target, what + ': a render target was left bound');
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const open = async (quality, before) => {
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    page.setDefaultTimeout(150000);
    page.problems = [];
    page.on('pageerror', e => page.problems.push(e.message));
    page.on('console', m => { if (/shader|program|WebGLProgram|framebuffer/i.test(m.text()) && m.type() === 'error') page.problems.push(m.text().slice(0, 400)); });
    await before?.(page);
    await page.goto(`${BASE}/?debug&quality=${quality}&dynres=0`);
    // The test draws its own frames; the game's loop runs without drawing.
    await page.waitForFunction(() => window.__nc?.gfx);
    await page.evaluate(() => { const { gfx } = window.__nc; window.__draw = gfx.render; gfx.render = () => {}; gfx.setPlaying = () => {}; });
    await page.waitForFunction(() => window.__nc?.venues && !document.querySelector('#startBtn').disabled);
    await page.evaluate(() => window.__nc.look.ready);
    return page;
  };
  try {
    // ---- presets --------------------------------------------------------------------------------
    for (const quality of ['low', 'medium', 'high']) {
      const page = await open(quality);
      const first = await frame(page), f = await frame(page);
      seen(f, quality);
      console.log(`${quality}: ${f.calls} calls, ${f.triangles} triangles, ${f.passes} passes`);
      if (quality === 'low') assert.equal(f.size, null, 'Low draws straight to the screen');
      else assert.deepEqual(f.size, [f.w, f.h]);
      assert.ok(first.calls > 0);

      if (quality === 'high') {
        for (const minutes of [0, 720, 1140]) {
          await page.evaluate(m => window.__nc.look.setLight(m, 1), minutes);
          seen(await frame(page), 'minute ' + minutes);
        }
        await page.evaluate(() => window.__nc.look.forceRain(1));
        seen(await frame(page), 'rain');

        await page.setViewportSize({ width: 400, height: 300 });
        await page.waitForFunction(() => window.__nc.renderer.domElement.width === 400);
        const small = await frame(page);
        seen(small, 'after a resize');
        assert.deepEqual(small.size, [400, 300]);

        // Dynamic resolution changes the pixel ratio only.
        await page.evaluate(() => { window.__nc.renderer.setPixelRatio(0.6); });
        const scaled = await frame(page);
        seen(scaled, 'at a lower resolution');
        assert.deepEqual(scaled.size, [240, 180]);

        // Lose the context and get it back.
        await page.evaluate(() => new Promise(done => {
          const { renderer } = window.__nc, canvas = renderer.domElement;
          const ext = renderer.getContext().getExtension('WEBGL_lose_context');
          canvas.addEventListener('webglcontextrestored', () => setTimeout(done, 50), { once: true });
          canvas.addEventListener('webglcontextlost', () => setTimeout(() => {
            window.__draw.call(window.__nc.gfx, window.__nc.scene, window.__nc.camera);     // must not throw
            ext.restoreContext();
          }, 50), { once: true });
          ext.loseContext();
        }));
        await frame(page);
        const back = await frame(page);
        seen(back, 'after the context came back');
        assert.ok(back.passes > 3, 'the glow pass came back too');

        // Without the glow pass the city still draws, straight to the screen.
        await page.evaluate(() => window.__nc.look.dropPost());
        const direct = await frame(page);
        seen(direct, 'without the glow pass');
        assert.equal(direct.size, null);

        // The casino lights its chrome from its own map; a lost context must not swap it for the city's.
        await page.evaluate(() => { document.querySelector('#startBtn').click(); const { camera } = window.__nc; const spot = __nc.venues.markers.find(m => m.door.file === 'Neon_Casino').door; camera.position.set(spot.x, camera.position.y, spot.z); });
        await page.waitForFunction(() => window.__nc.venues.near?.file === 'Neon_Casino');
        await page.evaluate(() => document.querySelector('#door').click());
        await page.waitForFunction(() => window.__nc.venues.current && !window.__nc.venues.loading);
        assert.ok(await page.evaluate(() => new Promise(done => {
          const { renderer, venues } = window.__nc, canvas = renderer.domElement, own = venues.current.room.environment;
          const ext = renderer.getContext().getExtension('WEBGL_lose_context');
          canvas.addEventListener('webglcontextrestored', () => setTimeout(() => done(venues.current.room.environment === own), 50), { once: true });
          canvas.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 50), { once: true });
          ext.loseContext();
        })), 'the casino keeps its own reflections after a lost context');
      }
      assert.deepEqual(page.problems, []);
      await page.close();
    }

    // ---- a browser that cannot render to float targets -------------------------------------------
    {
      const page = await open('high', p => p.addInitScript(() => {
        const real = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (name) { return /color_buffer/.test(name) ? null : real.call(this, name); };
      }));
      await frame(page);
      const f = await frame(page);
      seen(f, 'the fallback');
      assert.equal(f.size, null);
      assert.ok(await page.evaluate(() => window.__nc.look.fallback));
      assert.deepEqual(page.problems, []);
      console.log('fallback draws directly');
      await page.close();
    }

    // ---- video screens ---------------------------------------------------------------------------
    // The test browser may lack H.264, so every clip is answered with a short WebM made on the spot.
    const maker = await browser.newPage();
    const clip = Buffer.from(await maker.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 36;
      const g = canvas.getContext('2d'), parts = [];
      const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm;codecs=vp8' });
      recorder.ondataavailable = e => parts.push(e.data);
      recorder.start();
      for (let i = 0; i < 24; i++) { g.fillStyle = `hsl(${i * 15} 90% 50%)`; g.fillRect(0, 0, 64, 36); await new Promise(r => setTimeout(r, 50)); }
      await new Promise(r => { recorder.onstop = r; recorder.stop(); });
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
    }));
    await maker.close();
    const asked = [];
    const page = await open('high', p => p.route(/\.mp4(\?|$)/, route => {
      asked.push(new URL(route.request().url()).pathname);
      return /casino-chips/.test(route.request().url()) ? route.fulfill({ status: 404 }) : route.fulfill({ status: 200, contentType: 'video/webm', body: clip });
    }));
    // Stand `away` metres in front of a billboard (or with the back to it) and run the screens for a while.
    const stand = (index, away, { active = true, turned = false, seconds = 0.4 } = {}) => page.evaluate(async ([index, away, active, turned, seconds]) => {
      const { screens } = window.__nc.look, { THREE } = window.__nc, target = screens.list[index].mesh;
      const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 400);
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(target.quaternion);
      camera.position.copy(target.position).addScaledVector(out, away);
      camera.lookAt(turned ? camera.position.clone().add(out) : target.position);
      camera.updateMatrixWorld(true);
      const end = performance.now() + seconds * 1000;
      do { screens.update(0.05, camera, active); await new Promise(r => setTimeout(r, 25)); } while (performance.now() < end);
      return screens.list.map(s => ({ state: s.state, video: !!s.video, paused: s.video?.paused ?? null, muted: s.video?.muted, inline: s.video?.playsInline }));
    }, [index, away, active, turned, seconds]);
    const until = async (index, away, state, options) => {
      for (let i = 0; i < 40; i++) { const s = await stand(index, away, options); if (s[index].state === state) return s; }
      assert.fail(`screen ${index} never became ${state}: ` + JSON.stringify(await stand(index, away, options)));
    };

    // The title screen plays the intro film itself; anything beyond that would be a billboard's doing.
    assert.ok(asked.every(url => /\/intro\.mp4$/.test(url)), 'a billboard downloaded behind the start screen: ' + asked);
    await page.evaluate(() => document.querySelectorAll('video').forEach(v => v.remove()));
    asked.length = 0;
    let s = await stand(0, 150);
    assert.equal(s[0].state, 'off');
    s = await stand(0, 80);
    assert.equal(s[0].state, 'still');
    s = await stand(0, 20, { active: false });
    assert.equal(s[0].state, 'still');
    assert.deepEqual(asked, [], 'no video far away or while paused');
    s = await until(0, 20, 'playing');
    assert.ok(s[0].muted && s[0].inline && !s[0].paused);
    assert.ok(s.filter(x => x.video).length <= 2, 'at most two decode on High');
    s = await stand(0, 20, { active: false });
    assert.ok(s[0].state === 'held' && s[0].paused, 'pausing the game holds the picture');
    await until(0, 20, 'playing');
    // A hidden page draws no frames, so the screens have to stop on the event itself.
    const hidden = await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      const screen = window.__nc.look.screens.list[0], seen = [screen.state, screen.video.paused];
      delete document.hidden;
      return seen;
    });
    assert.deepEqual(hidden, ['held', true], 'hiding the page holds the picture');
    await until(0, 20, 'playing');
    s = await until(0, 20, 'still', { turned: true });
    assert.equal(s[0].video, false, 'turning away lets the video go');
    await until(0, 20, 'playing');
    s = await stand(0, 300);
    assert.ok(s.every(x => x.state === 'off' && !x.video), 'leaving releases everything');
    // Its first clip is missing on the server; the next one plays.
    await until(4, 20, 'playing');
    assert.ok(asked.some(url => /casino-chips/.test(url)));
    await stand(4, 300);

    // Autoplay refused: the still stays, nothing decodes, no error reaches the page.
    await page.evaluate(() => {
      window.__play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    });
    s = await stand(1, 20, { seconds: 1 });
    assert.ok(s[1].state === 'still' && !s[1].video);
    await page.evaluate(() => { HTMLMediaElement.prototype.play = window.__play; });
    await stand(1, 300);

    // A room with a 'casino-video-wall' mesh gets a screen while the player is inside, and it is gone after.
    const room = await page.evaluate(async () => {
      const { THREE, gfx, scene, camera, look } = window.__nc;
      const inside = new THREE.Scene(), view = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 50);
      const plain = new THREE.MeshBasicMaterial(), wall = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.6), plain);
      wall.name = 'casino-video-wall';
      wall.position.z = -6;
      inside.add(wall);
      const wait = async ok => { for (let i = 0; i < 200 && !ok(); i++) { window.__draw.call(gfx, inside, view, { playing: true }); await new Promise(r => setTimeout(r, 25)); } return ok(); };
      const plays = await wait(() => look.roomScreen?.state === 'playing');
      const replaced = wall.material !== plain;
      const screen = look.roomScreen;
      window.__draw.call(gfx, scene, camera, { playing: true });
      return { plays, replaced, back: wall.material === plain, gone: look.roomScreen === null, video: !!screen?.video };
    });
    assert.deepEqual(room, { plays: true, replaced: true, back: true, gone: true, video: false });
    assert.deepEqual(page.problems, []);
    console.log('PASS city-look-browser');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error('FAIL city-look-browser:', e.message); process.exit(1); });
