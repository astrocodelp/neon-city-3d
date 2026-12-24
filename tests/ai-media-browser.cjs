// AI media glue (js/ai-media.js) in a real browser, through the ?debug handle window.__ncAiMedia:
// unlock audio with a click, play the voiced intro, show a briefing card, start and stop the car
// radio, and check that the main thread stays responsive throughout. Then the same with
// assets/ai/manifest.json answering 404 (a deploy without assets/ai): every feature must fall
// back quietly, and starting the radio must not hang the tab.
// Usage: BASE_URL=http://127.0.0.1:8123 [CHROME_PATH=...] node tests/ai-media-browser.cjs
// (`npm run test:e2e -- ai-media-browser` starts tools/serve.mjs and sets BASE_URL for you.)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const HEIST = { id: 'harbor-ghost', fixer: 'Test fixer', title: 'Test contract', brief: 'Test brief.' };

// page.evaluate with a deadline: a hung main thread fails the check instead of the whole run.
async function responsive(page, label, ms = 3000) {
  const t0 = Date.now();
  const ok = await Promise.race([
    page.evaluate(() => new Promise(r => setTimeout(() => r(true), 50))),
    new Promise(r => setTimeout(() => r(false), ms)),
  ]);
  assert.ok(ok, `${label}: main thread did not answer within ${ms} ms`);
  return Date.now() - t0;
}

async function run(browser, { missingManifest }) {
  const tag = missingManifest ? '[no manifest]' : '[manifest]';
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  if (missingManifest) await page.route('**/assets/ai/manifest.json', r => r.fulfill({ status: 404, body: 'not found' }));
  await page.goto(BASE + '/?debug&nogl');
  await page.waitForFunction(() => window.__ncAiMedia, null, { timeout: 60000 });
  await page.evaluate(() => window.__ncAiMedia.ready);
  await page.mouse.click(5, 5);                       // first gesture: unlocks Web Audio
  await page.waitForFunction(() => window.__ncAiMedia.audio.unlocked, null, { timeout: 10000 });
  await page.waitForFunction(() => window.__nc?.gameEvents, null, { timeout: 60000 });

  await page.evaluate(() => {
    const audio = window.__ncAiMedia.audio;
    window.__audioCalls = [];
    const loop = audio.loop;
    audio.loop = (id, opts) => { window.__audioCalls.push('loop:' + id); return loop(id, opts); };
    const play = audio.play;
    audio.play = (id, opts) => { window.__audioCalls.push('play:' + id); return play(id, opts); };
  });
  await page.evaluate(() => window.__nc.gameEvents.emit('game:start'));
  await page.evaluate(() => window.__nc.gameEvents.emit('crime', { type: 'assault' }));
  await page.waitForTimeout(150);
  const audioCalls = await page.evaluate(() => window.__audioCalls);
  assert.ok(!audioCalls.includes('loop:sfx.rain-city'), `${tag} no looping rain-city hiss`);
  assert.ok(!audioCalls.includes('play:sfx.radio-static'), `${tag} no harsh radio-static burst`);

  // The police radio speaks for a crime an officer saw, or once a witness got through.
  assert.deepEqual(await page.evaluate(() => {
    const { audio } = window.__ncAiMedia, events = window.__nc.gameEvents, say = audio.say, heard = [];
    let radio = 0;
    audio.say = (ids, opts) => { if (opts?.priority === 'dispatch') radio++; return say(ids, opts); };
    const after = (name, detail) => { events.emit(name, detail); heard.push(radio); };
    after('crime', { type: 'death', witnessed: false, reported: false });
    after('police:call', {});
    after('crime', { type: 'death', witnessed: false, reported: true });
    after('police:call', {});
    after('police:call', {});
    after('crime', { type: 'death', witnessed: true });
    audio.say = say;
    return heard;
  }), missingManifest ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 1, 1, 2], `${tag} dispatch waits until the police know`);

  await page.evaluate(() => window.__ncAiMedia.playIntro());
  assert.equal(await page.locator('.ai-cine-full').count(), 1, `${tag} intro overlay opens`);
  await page.locator('.ai-cine-full .ai-skip').click();
  assert.equal(await page.locator('.ai-cine-full').count(), 0, `${tag} Skip closes the intro`);

  await page.evaluate(h => window.__ncAiMedia.showBriefing(h), HEIST);
  assert.equal(await page.locator('.ai-brief').count(), 1, `${tag} briefing card shows`);
  // A conversation opened under the card keeps its Close button clear.
  const covered = await page.evaluate(async () => {
    const dialogue = document.querySelector('#dialogue');
    dialogue.hidden = false;
    await new Promise(done => setTimeout(done, 500)); // the card slides in
    const card = document.querySelector('.ai-brief').getBoundingClientRect();
    const close = document.querySelector('#dialogue-close').getBoundingClientRect();
    dialogue.hidden = true;
    return card.left < close.right && card.right > close.left && card.top < close.bottom && card.bottom > close.top;
  });
  assert.equal(covered, false, `${tag} the briefing card leaves Close uncovered`);
  await page.keyboard.press('KeyX');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.ai-brief').count(), 0, `${tag} X dismisses the briefing`);

  const hasRadio = await page.evaluate(async () => !!(await window.__ncAiMedia.ready, window.__ncAiMedia.radio));
  if (missingManifest) assert.equal(hasRadio, false, `${tag} no station without playable clips`);
  // The radio is created right after the manifest resolves; give the promise chain a moment.
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__ncAiMedia.radio?.start());
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(500); await responsive(page, `${tag} radio on, ${i * 0.5 + 0.5} s`); }
  const on = await page.evaluate(() => window.__ncAiMedia.radio?.on ?? null);
  if (!missingManifest) assert.equal(on, true, `${tag} radio plays`);
  // The dial: the next station plays one of the songs in assets/radio, and only that.
  if (!missingManifest) {
    const heard = await page.evaluate(async () => {
      const { audio, radio } = window.__ncAiMedia, out = audio.output('radio'), meter = out.context.createAnalyser();
      out.destination.connect(meter);
      radio.tune(1);
      const x = new Float32Array(meter.fftSize);
      let level = 0;
      for (let i = 0; i < 100 && level < .01; i++) {
        await new Promise(r => setTimeout(r, 100));
        if (i > 12) { meter.getFloatTimeDomainData(x); level = Math.max(...x.map(Math.abs)); } // after the tuning noise
      }
      return { station: radio.station.name, level, song: window.__audioCalls.at(-1), saved: localStorage.getItem('neon-city-radio-v1') };
    });
    assert.equal(heard.station, 'DRIFT 93.3');
    assert.match(heard.song, /^play:music\.drift-[12]$/);
    assert.ok(heard.level >= .01, `${tag} the station is audible: ${heard.level}`);
    assert.deepEqual(JSON.parse(heard.saved), { id: 'drift', off: false });
  }
  await page.evaluate(() => window.__ncAiMedia.radio?.stop());

  // Engines need no files: they run with and without the manifest, and end in silence.
  const engine = await page.evaluate(async () => {
    const media = window.__ncAiMedia, { audio } = media, out = audio.output('sfx'), meter = out.context.createAnalyser();
    meter.fftSize = 8192;
    out.destination.connect(meter);
    const x = new Float32Array(meter.fftSize), wait = ms => new Promise(r => setTimeout(r, ms));
    const level = () => { meter.getFloatTimeDomainData(x); return Math.max(...x.map(Math.abs)); };
    const vehicle = { model: 'Taxi', speed: 10, health: 100 };
    const run = async (state, ms) => { for (let t = 0; t < ms; t += 25) { media.vehicles(state); await wait(25); } return level(); };
    const on = await run({ vehicle, forward: true }, 1200), voices = media.vehicleSound.voices;
    const paused = await run({ vehicle, forward: true, quiet: true }, 1500);
    const back = await run({ vehicle, forward: true }, 1200);
    const left = await run({}, 1500);
    return { on, voices, paused, back, left };
  });
  assert.equal(engine.voices, 1);
  assert.ok(engine.on > .01 && engine.back > .01, `${tag} the engine runs: ${JSON.stringify(engine)}`);
  assert.ok(engine.paused < .001 && engine.left < .001, `${tag} silent when paused and after leaving: ${JSON.stringify(engine)}`);
  await responsive(page, `${tag} radio stopped`);
  assert.deepEqual(errors, [], `${tag} page errors:\n` + errors.join('\n'));
  console.log(`ok ${tag} intro, briefing, radio (${on == null ? 'no station' : 'on'}), main thread responsive`);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    await run(browser, { missingManifest: false });
    await run(browser, { missingManifest: true });
    console.log('PASS ai-media browser check');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL ai-media browser check:', error.message); process.exit(1); });
