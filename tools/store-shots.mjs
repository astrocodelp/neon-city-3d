// Real pictures from the game, for the Steam page and for looking over the graphics:
//   CHROME_PATH=... node tools/store-shots.mjs steam/store/screenshots [drive crew police casino mara morning phone club motorcycle shootout injection]
//   CHROME_PATH=... node tools/store-shots.mjs /tmp/look tour rooms
// Needs playwright (npm i --no-save playwright). Best with a real graphics card; without one add SLOW=1: every scene
// then plays in a small window, counted in frames instead of seconds, and only the picture itself is drawn full size.
/* global window, document, requestAnimationFrame, CSSStyleSheet, __nc, __ncGameplay, bike, near, ready */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const [out, ...only] = process.argv.slice(2);
if (!out) throw new Error('Where should the pictures go?');
mkdirSync(out, { recursive: true });
const SLOW = !!process.env.SLOW, FULL = { width: 1920, height: 1080 }, SMALL = { width: 480, height: 270 };
const server = await startServer({ crew: true });
const base = server.url.replace(/\/$/, '');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: process.platform === 'darwin' ? ['--use-angle=metal'] : SLOW ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [] });
// A slow frame moves the game on by 0.1 s at most (js/game.js), so there a second is ten frames.
const frames = (page, n) => page.evaluate(n => new Promise(done => { const next = () => (n-- > 0 ? requestAnimationFrame(next) : done()); next(); }), n);
const wait = async (page, ms) => { if (SLOW) await frames(page, Math.ceil(ms / 100)); else await page.waitForTimeout(ms); };

async function open(query = '&quality=ultra') {
  const page = await (await browser.newContext({ viewport: SLOW ? SMALL : FULL })).newPage();
  page.setDefaultTimeout(SLOW ? 240000 : 60000);
  page.on('pageerror', e => console.log('ERROR', e.message));
  await page.goto(`${base}/?debug${query}`);
  await page.waitForFunction(() => window.__nc?.session && !document.querySelector('#startBtn').disabled);
  return page;
}
async function start(page) {
  await page.click('#startBtn');
  await wait(page, 1500);
  await page.evaluate(() => {
    if (!document.querySelector('#start').hidden) document.querySelector('#startBtn').click();
    const css = new CSSStyleSheet(); css.replaceSync('#narrative{visibility:hidden!important}'); document.adoptedStyleSheets.push(css);
    setInterval(() => {
      __nc.state.health = 100;
      document.querySelector('.ai-brief .ai-skip')?.click(); document.querySelector('#skip-voicemail:not([hidden])')?.click();
    }, 100);
  });
  await wait(page, 5000);
  return page;
}
const shot = async (page, name) => {
  if (SLOW) { await page.setViewportSize(FULL); await frames(page, 2); }
  await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 93, timeout: 0 });
  if (SLOW) await page.setViewportSize(SMALL);
  console.log(name);
};
const stand = (page, x, z, yaw, pitch, hour) => page.evaluate(([x, z, yaw, pitch, hour]) => {
  const { camera, state } = __nc;
  camera.position.x = x; camera.position.z = z; camera.rotation.set(pitch, yaw, 0, 'YXZ');
  if (hour != null) state.minutes = hour * 60;
}, [x, z, yaw, pitch, hour]);
const WEST = Math.PI / 2;
async function drive(page, x, hour) {
  await page.evaluate(([x, hour]) => {
    Object.assign(__ncGameplay.playerVehicles.list[0], { x, z: 30, heading: -Math.PI / 2, speed: 0 });
    __nc.camera.position.x = x; __nc.camera.position.z = 27.6; __nc.state.minutes = hour * 60;
  }, [x, hour]);
  await wait(page, 800); await page.keyboard.press('e'); await wait(page, 900);
}
async function enter(page, file) {
  await page.evaluate(file => {
    __nc.venues.permitted = () => true; // a running contract keeps some doors locked
    const { door } = __nc.venues.markers.find(m => m.door.file === file); __nc.camera.position.x = door.x; __nc.camera.position.z = door.z; }, file);
  await page.waitForFunction(file => __nc.venues.near?.file === file, file, { timeout: 15000 });
  await page.keyboard.press('e');
  await page.waitForFunction(() => __nc.venues.current, null, { timeout: 15000 });
  await wait(page, 2500);
}

const SCENES = {
  async drive(p) { await drive(p, 12, 22); await p.keyboard.down('w'); await wait(p, 700); await shot(p, '01-drive'); await wait(p, 1500); await shot(p, '07-rain'); },
  async police(p) {
    await drive(p, 30, 23);
    await p.evaluate(() => setInterval(() => __nc.wanted.set(100), 50));
    await wait(p, 7000); await p.keyboard.down('w'); await wait(p, 500); await p.keyboard.up('w'); await wait(p, 900); await shot(p, '03-police');
  },
  async casino(p) { await p.evaluate(() => { __nc.state.money = 4250; }); await enter(p, 'Neon_Casino'); await shot(p, '04-casino'); },
  async club(p) { await enter(p, 'After_Dark_Nightclub'); await shot(p, '05-club'); },
  async mara(p) { await stand(p, -7.6, 33.2, Math.atan2(2.4, -1.8), -.02, 21); await wait(p, 1500); await p.evaluate(() => __nc.story.openDialogue({ def: { name: 'Mara Chen' } })); await wait(p, 1500); await shot(p, '09-mara'); },
  async morning(p) { await stand(p, -30, 58, Math.PI * .8, .05, 7.2); await wait(p, 3500); await shot(p, '06-morning'); },
  async phone(p) { await stand(p, 0, 26, WEST, .04, 21); await wait(p, 1000); await p.evaluate(() => __nc.session.openPhone()); await wait(p, 2500); await shot(p, '08-phone'); },
  async motorcycle(p) {
    await p.evaluate(() => { __nc.state.minutes = 20.5 * 60; window.bike = __nc.playerVehicles.list.find(c => c.model === 'Bike');
      Object.assign(bike, { x: 12, z: 26, heading: -Math.PI / 2, speed: 0 }); __nc.camera.position.x = 12; __nc.camera.position.z = 28; });
    await wait(p, 800); await p.evaluate(() => __ncGameplay.enterVehicle(bike)); await wait(p, 900);
    // From the right lane into the left one.
    await p.keyboard.down('w'); await p.waitForFunction(() => bike.speed > 12); await p.keyboard.down('a');
    await p.waitForFunction(() => Math.abs(bike.lean) > .35); await shot(p, '10-motorcycle');
  },
  async shootout(p) {
    await stand(p, 0, 26, WEST, 0, 22);
    await p.evaluate(() => {
      __nc.combat.collect('breaker'); __ncGameplay.commerce.bag = { ...__ncGameplay.commerce.bag, shot: 2 }; __ncGameplay.inject();
      const { camera } = __nc, list = () => __nc.crewPolice().officers.list.filter(o => o.state !== 'down');
      const far = o => Math.hypot(o.x - camera.position.x, o.z - camera.position.z);
      window.near = () => list().filter(o => far(o) < 17).sort((a, b) => far(a) - far(b));
      window.ready = () => near().length > 1 && far(near()[0]) < 12;
      setInterval(() => { // three stars, eyes on whoever is closest
        __nc.wanted.set(60);
        const [o] = near();
        if (o) camera.rotation.set(-.03, Math.atan2(camera.position.x - o.x, camera.position.z - o.z) - .12, 0, 'YXZ');
      }, 50);
    });
    // While they are still coming; the shots go past them.
    await p.waitForFunction(() => ready()); await p.evaluate(() => { const fire = () => { __ncGameplay.fireWeapon(); requestAnimationFrame(fire); }; fire(); });
    await shot(p, '11-shootout');
  },
  async injection(p) {
    await p.waitForFunction(() => __ncGameplay.injections.views[0].id);
    await p.evaluate(() => { // one laid on the pavement by Copper Kettle
      const at = __ncGameplay.injections.views[0], { camera, state } = __nc;
      at.x = 14.5; at.z = 21.5; at.group.position.x = at.x; at.group.position.z = at.z;
      camera.position.x = at.x + 2.7; camera.position.z = at.z + .5; camera.rotation.set(-.2, Math.PI / 2 - .1, 0, 'YXZ'); state.minutes = 21 * 60;
    });
    await wait(p, 2500); await shot(p, '12-injection');
  },
  async tour(p) {
    const speed = () => p.evaluate(() => new Promise(done => {
      let n = 0; const from = performance.now();
      const frame = () => { n++; const ms = performance.now() - from; if (ms < 3000) return requestAnimationFrame(frame); const { render, memory } = __nc.renderer.info; done(`${Math.round(n / ms * 1000)} fps, ${render.calls} calls, ${render.triangles} triangles, ${memory.textures} textures`); };
      frame();
    }));
    for (const [name, ...at] of [['s1-day', 0, 26, WEST, .04, 13], ['s2-night', 0, 26, WEST, .04, 22], ['s3-sunset', -60, 44, .6, .02, 18.3]]) {
      await stand(p, ...at); await wait(p, 4000); await shot(p, name); console.log(await speed());
    }
    await stand(p, 0, 26, WEST, .04, 13); await wait(p, 1500);
    await p.evaluate(() => {
      const { camera, peds } = __nc, flat = v => Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
      const near = peds.list.map(x => (x.holder || x.obj).position).sort((a, b) => flat(a) - flat(b))[0];
      camera.position.x = near.x + 1.6; camera.position.z = near.z + 1.6; camera.rotation.set(-.08, Math.PI / 4, 0, 'YXZ');
    });
    await wait(p, 300); await shot(p, 's4-person');
    await p.evaluate(() => { Object.assign(__ncGameplay.playerVehicles.list[0], { x: 5, z: 30, heading: -2 }); __nc.camera.position.x = 1.5; __nc.camera.position.z = 26.5; __nc.camera.rotation.set(-.12, Math.atan2(-3.5, -3.5), 0, 'YXZ'); });
    await wait(p, 1500); await shot(p, 's5-car');
    await stand(p, 0, 26, WEST, .04, 13); await p.evaluate(() => __nc.combat.collect('breaker')); await wait(p, 1500); await shot(p, 's6-gun');
  },
  async rooms(p) {
    const files = await p.evaluate(() => __nc.venues.markers.map(m => m.door.file));
    await p.close();
    for (const file of (process.env.ROOMS?.split(',') || files)) {
      const page = await start(await open());
      try { await enter(page, file); await shot(page, 'r-' + file); } catch (e) { console.log('MISSED', file, e.message.slice(0, 90)); }
      await page.context().close();
    }
  },
};
async function crew() {
  const pages = [await open(), await open('&nogl'), await open('&nogl')], [first] = pages;
  await first.fill('#crew-name', 'Ada'); await first.click('#crew-private'); await first.waitForURL(/room=/);
  const code = new URL(first.url()).searchParams.get('room');
  for (const [i, name] of ['Ada', 'Bo', 'Kit'].entries()) {
    const page = pages[i];
    if (i) { await page.fill('#crew-name', name); await page.fill('#crew-code', code); await page.click('#crew-join button'); await page.waitForURL(/room=/); }
    await page.waitForFunction(() => window.__nc?.crewNet?.state === 'on' && !document.querySelector('#startBtn').disabled);
    await start(page);
  }
  await stand(first, 0, 26, WEST, 0, 22); await stand(pages[1], -5.5, 24.9, -WEST - .3, 0); await stand(pages[2], -6.5, 27.6, -WEST + .4, 0);
  await wait(first, 3000); await shot(first, '02-crew');
  for (const page of pages) await page.context().close();
}

for (const name of only.length ? only : ['drive', 'crew', 'police', 'casino', 'mara', 'morning', 'phone', 'club', 'motorcycle', 'shootout', 'injection']) {
  if (name === 'crew') { await crew(); continue; }
  const page = await start(await open());
  try { await SCENES[name](page); } catch (e) { console.log(name, e.message.slice(0, 200)); }
  if (!page.isClosed()) await page.context().close();
}
await browser.close();
await server.close();
process.exit();
