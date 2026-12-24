// Renders every engine of js/vehicle-sound.js in Chromium's OfflineAudioContext and measures it: nobody
// has to listen to know that nothing clips, that the classes differ and that fades end in silence.
// Prints the table. Levels are at the sfx bus, before the volume settings.
// Usage: `node tools/run-e2e.mjs vehicle-sound-browser`
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');

async function measure() {
  const { createVehicleSound, VOICES } = await import('/js/vehicle-sound.js');
  const { CLASSES, MODELS } = await import('/js/vehicle-classes.js');
  const RATE = 48000, model = cls => Object.keys(MODELS).find(m => MODELS[m].cls === cls);
  const db = v => 20 * Math.log10(Math.max(v, 1e-9));

  // Runs the real module; `at(t)` gives the state update() gets, 60 times a second.
  async function render(seconds, at, random = () => .5) {
    const ctx = new OfflineAudioContext(1, RATE * seconds, RATE), log = [];
    const audio = { speaking: false, volumes: () => ({ master: 1, sfx: 1 }), output: () => ({ context: ctx, destination: ctx.destination }) };
    const sound = createVehicleSound({ audio, random });
    let cost = 0, calls = 0;
    const tick = () => {
      const t = ctx.currentTime, state = at(t), t0 = performance.now();
      sound.update(state);
      cost += performance.now() - t0; calls++;
      log.push([t, sound.engine?.rpm ?? 0, sound.engine?.gear ?? 0]);
    };
    for (let i = 0; i < seconds * 60 - 1; i++) ctx.suspend(i / 60).then(() => { tick(); ctx.resume(); });
    const t0 = performance.now(), buffer = await ctx.startRendering();
    return { x: buffer.getChannelData(0), log, voices: sound.voices, real: (performance.now() - t0) / 1000 / seconds, cost: cost / calls };
  }
  const peak = (x, a = 0, b = x.length) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(x[i])); return m; };
  // ITU-R BS.1770 loudness, without the gate.
  function lufs(x, a, b) {
    const biquad = (y, [b0, b1, b2, a1, a2]) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return y.map(v => { const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; return o; }); };
    const y = biquad(biquad(Float64Array.from(x.subarray(a, b)), [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585]), [1, -2, 1, -1.99004745483398, .99007225036621]);
    let sum = 0; for (let i = 4800; i < y.length; i++) sum += y[i] ** 2;
    return -.691 + 10 * Math.log10(sum / (y.length - 4800) + 1e-12);
  }
  // The lowest repeating pitch, from the autocorrelation of a low-passed copy.
  function pitch(x, a) {
    const step = 8, n = 5000, y = [];
    for (let i = 0; i < n * 2; i++) { let s = 0; for (let k = 0; k < step; k++) s += x[a + i * step + k]; y.push(s); }
    const r = [];
    for (let lag = 0; lag < 700; lag++) { let s = 0, e = 0; for (let i = 0; i < n; i++) { s += y[i] * y[i + lag]; e += y[i + lag] ** 2; } r.push(s / Math.sqrt(e + 1e-12)); }
    let lag = 1; while (lag < 699 && r[lag] > 0) lag++;
    const best = Math.max(...r.slice(lag));
    while (lag < 698 && !(r[lag] > .9 * best && r[lag] >= r[lag + 1] && r[lag] >= r[lag - 1])) lag++;
    return RATE / step / lag;
  }
  function centroid(x, a) {
    const n = 4096; let num = 0, den = 0;
    for (let k = 1; k < 700; k += 2) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = .5 - .5 * Math.cos(2 * Math.PI * i / n), p = 2 * Math.PI * k * i / n; re += w * x[a + i] * Math.cos(p); im -= w * x[a + i] * Math.sin(p); } const m = re * re + im * im; num += m * k * RATE / n; den += m; }
    return num / den;
  }

  const rows = [], runs = {}, extra = {};
  for (const [cls, voice] of Object.entries(VOICES)) {
    const top = CLASSES[cls].top;
    for (const [name, share, forward] of [['rest', 0, false], ['half', .5, true], ['full', 1, true]]) {
      const vehicle = { model: model(cls), speed: top * share, health: 100 };
      const { x, log } = await render(3, () => ({ vehicle, forward }));
      const [, rpm, gear] = log.at(-1);
      rows.push({ cls, name, speed: vehicle.speed, rpm, gear, fires: rpm / 60 * voice.cyl / 2, pitch: pitch(x, 2 * RATE), lufs: lufs(x, RATE, 3 * RATE), peak: db(peak(x)), bright: centroid(x, 2 * RATE) });
    }
    // Away from rest, a hard slide, the brakes to a stop, out of the car.
    const vehicle = { model: model(cls), speed: 0, health: 100, slip: 0 };
    const run = await render(14, t => {
      vehicle.speed = t < 1 ? 0 : t < 9 ? top * Math.min(1, (t - 1) / 7) : top * Math.max(0, 1 - (t - 9) / 2.5);
      vehicle.slip = t > 8 && t < 9 ? .55 : 0;
      return { vehicle: t < 13 ? vehicle : null, forward: t > 1 && t < 9, back: t > 9 && t < 11.5 };
    });
    runs[cls] = { peak: db(peak(run.x)), slide: lufs(run.x, 8.3 * RATE, 9 * RATE), rolling: lufs(run.x, 7 * RATE, 8 * RATE), braking: lufs(run.x, 9.2 * RATE, 10 * RATE), stop: lufs(run.x, 11.5 * RATE, 11.9 * RATE), stand: lufs(run.x, 12.4 * RATE, 13 * RATE), gone: db(peak(run.x, 13.7 * RATE)), first: Math.abs(run.x[0]), changes: run.log.filter((l, i, a) => i && l[2] > a[i - 1][2]).length };
  }
  const near = [4, 9, 15].map((x, i) => ({ model: model(['bus', 'sports', 'truck'][i]), x, z: 0, v: 11 }));
  const vehicle = { model: model('sports'), speed: 30, health: 100, slip: .6, x: 0, z: 0 };
  const worst = await render(4, () => ({ vehicle, forward: true, traffic: near, listener: vehicle }));
  extra.worst = { peak: db(peak(worst.x)), lufs: lufs(worst.x, RATE, 4 * RATE), voices: worst.voices, real: worst.real, update: worst.cost * 1000 };
  const phone = await render(4, () => ({ vehicle, forward: true, traffic: near, listener: vehicle, voices: 1 }));
  extra.phone = { voices: phone.voices, real: phone.real, update: phone.cost * 1000 };
  const passing = await render(8, t => ({ traffic: [{ model: model('sedan'), x: (t - 4) * 12, z: 4, v: 12 }], listener: { x: 0, z: 0 } }));
  extra.passing = [.6, 2, 4, 6].map(t => lufs(passing.x, (t - .5) * RATE, (t + .5) * RATE));
  const worn = { model: model('sedan'), speed: 12, health: 8 };
  let seed = 1; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  extra.worn = lufs((await render(3, () => ({ vehicle: worn, forward: true }), random)).x, RATE, 3 * RATE);
  const paused = await render(3, t => ({ vehicle, forward: true, quiet: t > 1 }));
  extra.paused = db(peak(paused.x, 1.7 * RATE));
  return { rows, runs, extra };
}

// The real game: in by key, drive, pause, resume, out.
async function drive(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + '/?debug&nogl');
  await page.click('#startBtn', { timeout: 120000 });
  await page.waitForFunction(() => window.__nc?.vehicleSystem && window.__ncAiMedia.audio.unlocked, null, { timeout: 60000 });
  await page.evaluate(() => {
    const { camera, traffic, npcs, playerVehicles } = __nc;
    for (const c of traffic.sim.cars) Object.assign(c, { x: 95, z: 95 });
    traffic.update = () => {}; __nc.crowd().update = () => {};
    const c = playerVehicles.list[4];
    camera.position.set(c.x, 2.1, c.z - 2);
    Object.assign(npcs[0].def, { x: c.x, z: c.z - 2 });
    window.heard = () => ({ voices: __ncAiMedia.vehicleSound?.voices ?? null, rpm: __ncAiMedia.vehicleSound?.engine?.rpm ?? 0 });
  });
  const until = (label, test) => page.waitForFunction(test, null, { timeout: 15000 }).catch(async () => { throw new Error(`${label}: ${JSON.stringify(await page.evaluate(() => [heard(), __nc.session.blocked, __nc.session.panel, !!__nc.vehicleSystem.driving]))} ${errors}`); });
  await page.waitForFunction(() => !document.querySelector('#interact-prompt').hidden, null, { timeout: 15000 });
  assert.equal((await page.evaluate(() => heard())).voices, 0, 'nothing to hear on foot');
  await page.keyboard.press('e');
  await until('idling', () => __nc.vehicleSystem.driving && heard().voices === 1);
  const idle = (await page.evaluate(() => heard())).rpm;
  await page.keyboard.down('w');
  await page.waitForFunction(from => heard().rpm > from * 1.5, idle, { timeout: 15000 });
  await page.keyboard.up('w');
  await page.evaluate(() => __nc.session.pause());
  await until('paused', () => heard().voices === 0);
  await page.evaluate(() => __nc.session.resume());
  await until('resumed', () => heard().voices === 1);
  await page.evaluate(() => { __nc.vehicleSystem.driving.vehicle.speed = 0; });
  await page.waitForTimeout(600);
  await page.keyboard.press('e');
  await until('left the car', () => !__nc.vehicleSystem.driving && heard().voices === 0);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.route('**/blank.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); // the game is not needed yet
    await page.goto(BASE + '/blank.html');
    const { rows, runs, extra } = await page.evaluate(measure);
    const f = (v, n = 1) => v.toFixed(n).padStart(7);
    console.log('class       state   m/s     rpm gear fires Hz pitch Hz   LUFS  peak dB centre Hz');
    for (const r of rows) console.log(r.cls.padEnd(11), r.name, f(r.speed), f(r.rpm, 0), '  ' + r.gear, f(r.fires), f(r.pitch), f(r.lufs), f(r.peak), f(r.bright, 0));
    console.log('\nclass       peak dB rolling   slide braking stopping standing  after leaving  gear changes');
    for (const [cls, r] of Object.entries(runs)) console.log(cls.padEnd(11), f(r.peak), f(r.rolling), f(r.slide), f(r.braking), f(r.stop), f(r.stand), f(r.gone), '       ', r.changes);
    console.log('\n' + JSON.stringify(extra, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));

    const by = (cls, name) => rows.find(r => r.cls === cls && r.name === name), classes = Object.keys(runs);
    for (const r of rows) {
      assert.ok(r.peak < -6, `${r.cls} ${r.name} has headroom: ${r.peak} dB`);
      assert.ok(Math.abs(r.pitch / (r.fires / 2) - 1) < .05 || Math.abs(r.pitch / r.fires - 1) < .05, `${r.cls} ${r.name}: ${r.pitch} Hz, engine fires at ${r.fires} Hz`);
    }
    for (const cls of classes) {
      const [rest, half, full] = ['rest', 'half', 'full'].map(n => by(cls, n)), run = runs[cls];
      assert.ok(rest.lufs < half.lufs && rest.lufs < full.lufs - 3, `${cls} idles quietly`);
      assert.ok(full.pitch > rest.pitch * 2 && full.bright > rest.bright, `${cls} opens up`);
      assert.ok(run.peak < -3, `${cls} never clips: ${run.peak} dB`);
      assert.ok(run.slide > run.rolling + .5, `${cls} tyres are heard over the engine`);
      assert.ok(run.gone < -60 && run.first < .001, `${cls} starts and ends in silence`);
    }
    // Two classes differ when pitch or colour does, by a clear step, in at least one state.
    for (const a of classes) for (const b of classes) {
      if (a >= b) continue;
      const step = Math.max(...['rest', 'half', 'full'].flatMap(n => ['fires', 'bright'].map(k => Math.abs(Math.log2(by(a, n)[k] / by(b, n)[k])))));
      assert.ok(step > .16, `${a} and ${b} sound alike: ${step.toFixed(2)} octaves apart`);
    }
    const flat = rows.filter(r => r.name === 'full').map(r => r.lufs);
    assert.ok(Math.max(...flat) - Math.min(...flat) < 7, 'no class drowns the others');
    assert.ok(extra.worst.peak < -1, `everything at once does not clip: ${extra.worst.peak} dB`);
    assert.equal(extra.worst.voices, 4);
    assert.equal(extra.phone.voices, 2);
    assert.ok(extra.passing[2] > extra.passing[1] + 6 && extra.passing[2] > extra.passing[3] + 6, 'a car that passes comes and goes');
    assert.ok(extra.paused < -60, 'a pause is silent');
    await drive(browser);
    console.log('PASS vehicle sound');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error('FAIL vehicle sound:', error.message); process.exit(1); });
