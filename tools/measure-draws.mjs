/* global window, document */
// Headless measurement of what the asset pipeline is for: draw calls at the spawn and bytes
// downloaded before the player can move. Both are GPU-independent, so a software WebGL
// (SwiftShader) browser measures them honestly; frame rate is NOT measured here.
//
//   node tools/measure-draws.mjs [--quality medium] [--label before] [--shots /tmp/dir] [--json out.json] [--root dir]
//
// Exports measureSpawn() for tests/draw-calls.cjs. Needs Playwright with Chromium (CHROME_PATH).
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { startServer } from './serve.mjs';

const require = createRequire(import.meta.url);

// Fixed camera spots for before/after screenshots: [name, x, y, z, yaw, pitch]
export const SPOTS = [
  ['spawn', 0, 2.1, 26, 0, 0],
  ['west-street', -62, 2.1, -4, -1.1, 0.02],
  ['downtown-aerial', 20, 38, 70, 0.35, -0.55],
];

export async function measureSpawn(baseUrl, { quality = 'medium', shotsDir = null, label = 'run', width = 1280, height = 720 } = {}) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const sizes = new Map(); // requestId -> {url, bytes}
    cdp.on('Network.requestWillBeSent', e => sizes.set(e.requestId, { url: e.request.url, bytes: 0 }));
    cdp.on('Network.loadingFinished', e => { const s = sizes.get(e.requestId); if (s) s.bytes = e.encodedDataLength; });
    const total = (re = /./) => [...sizes.values()].filter(s => re.test(s.url)).reduce((a, s) => a + s.bytes, 0);
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

    await page.goto(`${baseUrl}/?debug&quality=${quality}`);
    await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 280000 });
    // Everything fetched before the player can move: the start button is enabled once the
    // loading screen has finished.
    const beforeInput = new Map([...sizes].map(([k, v]) => [k, { ...v }]));
    const sum = (map, re = /./) => [...map.values()].filter(s => re.test(s.url)).reduce((a, s) => a + s.bytes, 0);
    const bytes = {
      total: sum(beforeInput),
      city: sum(beforeInput, /\/assets\/city\//),
      models: sum(beforeInput, /\/assets\/models\//),
      ai: sum(beforeInput, /\/assets\/ai\//),
      js: sum(beforeInput, /\.(js|mjs)(\?|$)/),
      other: 0,
    };
    bytes.other = bytes.total - bytes.city - bytes.models - bytes.ai - bytes.js;

    const spawnReady = () => window.__nc?.world && window.__nc.world.pending.size === 0 && [...window.__nc.world.want].every(k => window.__nc.world.tiles.has(k));
    await page.waitForFunction(spawnReady, null, { timeout: 180000 });
    const result = { label, quality, viewport: [width, height], bytesBeforeFirstInput: bytes };

    // Draw calls at the spawn: camera at the spawn facing -z, all spawn tiles loaded.
    const spawn = await page.evaluate(() => {
      const { renderer, scene, camera, world } = window.__nc;
      camera.position.set(0, 2.1, 26); camera.rotation.set(0, 0, 0, 'YXZ'); camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      const info = renderer.info;
      const all = { calls: info.render.calls, triangles: info.render.triangles, programs: info.programs.length, textures: info.memory.textures, geometries: info.memory.geometries };
      let meshes = 0, tileMeshes = 0;
      scene.traverse(o => { if (o.isMesh && o.visible) meshes++; });
      for (const t of world.tiles.values()) t.group.traverse(o => { if (o.isMesh && o.visible) tileMeshes++; });
      return { ...all, meshes, tileMeshes, tilesLoaded: world.tiles.size };
    });
    result.spawn = spawn;
    result.bytesAfterSettle = total();

    if (shotsDir) {
      await mkdir(shotsDir, { recursive: true });
      result.shots = [];
      for (const [name, x, y, z, yaw, pitch] of SPOTS) {
        await page.evaluate(([x, z]) => { const { player, world } = window.__nc; player.x = x; player.z = z; window.__nc.freeze = true; world.update(x, z); }, [x, z]);
        await page.waitForFunction(() => window.__nc.world.pending.size === 0 && [...window.__nc.world.want].every(k => window.__nc.world.tiles.has(k)), null, { timeout: 120000 });
        const shot = await page.evaluate(([x, y, z, yaw, pitch]) => {
          const { renderer, scene, camera, world } = window.__nc;
          // Tile geometry only, so before/after differ by the pipeline and not by traffic.
          const tiles = new Set([...world.tiles.values()].map(t => t.group));
          const hidden = [];
          for (const c of scene.children) if (!tiles.has(c) && !c.isLight && c.visible) { c.visible = false; hidden.push(c); }
          camera.position.set(x, y, z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(true);
          renderer.render(scene, camera);
          const calls = renderer.info.render.calls;
          const url = renderer.domElement.toDataURL('image/png');
          for (const c of hidden) c.visible = true;
          return { url, calls, size: [renderer.domElement.width, renderer.domElement.height] };
        }, [x, y, z, yaw, pitch]);
        const file = `${shotsDir}/${label}-${name}.png`;
        await writeFile(file, Buffer.from(shot.url.split(',')[1], 'base64'));
        result.shots.push({ name, file, tileOnlyCalls: shot.calls, size: shot.size });
      }
    }
    result.errors = errors;
    result.requests = sizes.size;
    return result;
  } finally {
    await browser.close();
  }
}

const mb = n => (n / 1048576).toFixed(2) + ' MB';
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (name, d) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : d; };
  const { url, close } = await startServer({ port: 0, ...(arg('root') ? { root: arg('root') } : {}) });
  try {
    const r = await measureSpawn(url, { quality: arg('quality', 'medium'), label: arg('label', 'run'), shotsDir: arg('shots', null) });
    console.log(JSON.stringify(r, null, 1));
    const b = r.bytesBeforeFirstInput;
    console.log(`\n${r.label} (${r.quality}): ${r.spawn.calls} draw calls at spawn, ${r.spawn.meshes} meshes, ${r.spawn.tilesLoaded} tiles`);
    console.log(`bytes before first input: total ${mb(b.total)} (city ${mb(b.city)}, models ${mb(b.models)}, ai ${mb(b.ai)}, js ${mb(b.js)}, other ${mb(b.other)})`);
    if (arg('json')) await writeFile(arg('json'), JSON.stringify(r, null, 2));
  } finally { await close(); }
}
