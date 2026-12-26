// The touch layout at five phone and tablet sizes: nothing overlaps, every target is 44 px or more,
// no text is under 11 px, and each floating element sits in its row (also ids that other work adds).
// Usage: BASE_URL=http://127.0.0.1:8123 node tests/touch-layout-browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8123').replace(/\/$/, '');
const SIZES = [[320, 640], [390, 844], [568, 320], [844, 390], [820, 1180]];
const STATES = ['foot', 'armed', 'driving', 'pedals', 'pedalsLeft', 'hunted', 'left', 'large', 'menu'];

// Runs in the page, all in one task, so the game loop cannot undo the state being measured.
function measure([state, line]) {
  const $ = id => document.getElementById(id);
  const body = document.body;
  for (const name of ['driving', 'armed', 'pedals', 'hunted', 'hand-left', 'text-large', 'can-use']) body.classList.remove(name);
  const pedals = state === 'pedals' || state === 'pedalsLeft';
  const driving = state === 'driving' || pedals;
  const armed = state === 'armed' || state === 'left';
  body.classList.toggle('driving', driving);
  body.classList.toggle('pedals', pedals);
  body.classList.toggle('armed', armed);
  body.classList.toggle('hunted', state === 'hunted');
  $('wanted').dataset.state = state === 'hunted' ? 'chase' : 'clear';
  $('actions').classList.toggle('open', state === 'menu');
  $('heist-open').toggleAttribute('data-next', state !== 'menu'); $('phone-open').toggleAttribute('data-unread', state !== 'menu');
  body.classList.toggle('hand-left', state === 'left' || state === 'pedalsLeft');
  body.classList.toggle('text-large', state === 'large');
  body.classList.add('can-use');
  body.classList.add('can-reload');
  body.classList.add('has-shot'); $('inject').textContent = 'Inject ×3';
  $('fireWeapon').hidden = $('reload').hidden = !armed;
  $('toggleWeapon').hidden = driving;
  $('radio-toggle').hidden = !driving;
  if ($('fx-speedo')) $('fx-speedo').hidden = !driving;
  $('fx-flow').hidden = !driving;
  $('fx-flow').textContent = 'Close call · x4';
  $('interact-prompt').textContent = driving ? 'Tap Use to exit' : 'Tap Use to enter parked vehicle';
  $('interact-prompt').hidden = false;
  $('narrative').textContent = 'Mara Chen: Lift the ledger before the club closes, then let the city argue over who was robbed.';
  // One line at a time: the message, or the longest hint when no message shows.
  $('narrative').hidden = line !== 'narrative';
  $('hint-line').textContent = 'Follow the gold route to the marker · a parked car is faster: walk up and tap Use';
  $('hint-line').hidden = line !== 'hint-line';

  const shown = el => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const name = el => el.id || el.textContent.trim().slice(0, 20) || el.className;
  const parts = ['#hud', '#heist-hud', '#job-hud', '#minimap', '#fx-speedo', '#fx-flow', '#walking .street-buttons button', '#walking .joystick',
    '#actions button', '#interact-prompt', '#narrative', '#hint-line'].flatMap(q => [...document.querySelectorAll(q)]).filter(shown);
  const boxes = parts.map(el => ({ name: name(el), el, r: el.getBoundingClientRect() }));
  const problems = shown($(line)) ? [] : [`${line} is not shown`];
  const over = n => state === 'menu' && n.closest('#actions'); // the open menu lies over the map on purpose
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a.r.left < -0.5 || a.r.top < -0.5 || a.r.right > innerWidth + 0.5 || a.r.bottom > innerHeight + 0.5) problems.push(`${a.name} is off screen`);
    if (a.el.matches('button, .joystick, #interact-prompt') && (a.r.width < 43.5 || a.r.height < 43.5)) {
      problems.push(`${a.name} is ${Math.round(a.r.width)}x${Math.round(a.r.height)}`);
    }
    for (const b of boxes.slice(i + 1)) {
      if (a.el.contains(b.el) || b.el.contains(a.el) || !over(a.el) !== !over(b.el)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 1 && h > 1) problems.push(`${a.name} overlaps ${b.name} by ${Math.round(w)}x${Math.round(h)}`);
    }
  }
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !shown(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 11) problems.push(`${name(el)} text is ${size}px`);
  }
  return problems;
}

// The rows of the floating elements. Ids that are not in this build yet are stood in for.
function rows() {
  const $ = id => document.getElementById(id);
  document.body.classList.remove('driving', 'armed', 'pedals', 'hunted', 'hand-left', 'text-large');
  const made = [];
  for (const id of ['notice', 'arrest', 'street-act', 'story-call', 'phone-navigation', 'fx-flow']) {
    let el = $(id);
    if (!el) {
      el = document.body.appendChild(Object.assign(document.createElement('div'), { id }));
      el.style.position = 'fixed';
      made.push(el);
    }
    el.hidden = false;
    el.textContent = id;
  }
  const css = (id, key) => parseFloat(getComputedStyle($(id))[key]);
  $('interact-prompt').hidden = false;
  $('narrative').hidden = false;
  $('story-call').hidden = true;
  $('notice').hidden = true;
  const out = { narrative: css('narrative', 'top') };
  $('notice').hidden = false;
  Object.assign(out, { notice: css('notice', 'top'), narrativeUnderNotice: css('narrative', 'top'), arrest: css('arrest', 'top'),
    prompt: css('interact-prompt', 'bottom'), streetAct: css('street-act', 'bottom'), nav: css('phone-navigation', 'top') });
  $('narrative').hidden = true;
  $('notice').hidden = true;
  $('story-call').hidden = false;
  out.call = css('story-call', 'top');
  for (const el of made) el.remove();
  return out;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || process.env.CHROME_BIN || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const failures = [];
  try {
    for (const [width, height] of SIZES) {
      const size = `${width}x${height}`;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      page.on('pageerror', error => failures.push(`${size}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') failures.push(`${size}: ${message.text()}`); });
      page.setDefaultTimeout(60000);
      await page.goto(`${BASE}/?debug&nogl`);
      await page.waitForFunction(() => !document.querySelector('#startBtn').disabled, null, { timeout: 120000 });
      // PLAY must be reachable without scrolling.
      const play = await page.locator('#startBtn').boundingBox();
      if (play.y + play.height > height) failures.push(`${size}: PLAY is below the fold`);
      await page.locator('#startBtn').tap();
      await page.waitForTimeout(600);
      await page.evaluate(() => document.querySelector('.ai-skip')?.click());
      await page.waitForFunction(() => !document.querySelector('#walking').hidden);
      await page.waitForTimeout(600);

      for (const state of STATES) for (const line of ['narrative', 'hint-line']) {
        for (const problem of await page.evaluate(measure, [state, line])) failures.push(`${size} ${state}: ${problem}`);
      }
      const at = await page.evaluate(rows);
      const sideways = height <= 560;
      const expected = sideways
        ? { narrative: 72, notice: 72, narrativeUnderNotice: 104, call: 72, prompt: 60, streetAct: 118 }
        : { narrative: 248, notice: 216, narrativeUnderNotice: 248, call: 248, nav: 184, arrest: Math.round(height * 0.58) };
      if (!sideways) Object.assign(expected, height > 560 && width >= 700 ? { prompt: 206, streetAct: 264 } : { prompt: 136, streetAct: 194 });
      for (const [key, value] of Object.entries(expected)) {
        if (Math.abs(at[key] - value) > 1) failures.push(`${size} row ${key}: ${at[key]} px, expected ${value}`);
      }
      console.log(`checked ${size}`);
      await context.close();
    }
    assert.deepEqual(failures, []);
    console.log('TOUCH_LAYOUT_PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.message || error); process.exit(1); });
