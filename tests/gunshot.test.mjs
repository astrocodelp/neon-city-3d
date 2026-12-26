import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../js/arcade-weapons.js';
import { SHOTS, KNOCKS, heard, render } from '../js/gunshot.js';

const seeded = () => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; };
const rms = (a, from, to) => Math.sqrt(a.slice(from * 48000, to * 48000).reduce((n, v) => n + v * v, 0) / ((to - from) * 48000));

test('every gun has its own shot: at once, loud, and gone before it tires', () => {
  const seen = new Set();
  for (const [id, gun] of Object.entries(WEAPONS)) {
    if (gun.melee) continue;
    const data = render(id, 48000, seeded());
    assert.ok(data.every(v => Math.abs(v) <= .951), id);
    assert.ok(Math.max(...data.slice(0, 240).map(Math.abs)) > .6, id + ' starts within 5 ms');
    assert.ok(rms(data, 0, .03) > 6 * rms(data, SHOTS[id].length - .1, SHOTS[id].length - .03), id + ' dies away');
    seen.add(JSON.stringify(SHOTS[id]));
  }
  assert.equal(seen.size, 7);
  assert.ok(rms(render('longshot', 48000, seeded()), .2, .4) > 2 * rms(render('nova', 48000, seeded()), .2, .4), 'the rifle rolls down the street');
});

test('the small sounds are there too', () => {
  for (const id of Object.keys(KNOCKS)) assert.ok(render(id, 48000, seeded()).every(Number.isFinite), id);
  assert.ok(render('reload', 48000, seeded()).length / 48000 < 1.2, 'a reload takes a second');
});

test('a shot further off is softer, duller and later, and comes from its side', () => {
  const ear = { x: 0, z: 0 }, near = heard({ x: 5, z: 0 }, ear, 0), far = heard({ x: 60, z: 0 }, ear, 0);
  assert.ok(far.gain < near.gain / 3 && far.dull < near.dull / 3 && far.delay > .15);
  assert.ok(near.pan > .7 && heard({ x: -5, z: 0 }, ear, 0).pan < -.7);
  assert.ok(Math.abs(heard({ x: 0, z: -5 }, ear, 0).pan) < 1e-9, 'straight ahead');
  assert.ok(heard({ x: 0, z: -5 }, ear, Math.PI / 2).pan > .7, 'turned left, it is on the right');
});
