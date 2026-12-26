import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RENAMED, SWING, WEAPONS } from '../js/arcade-weapons.js';
import { helpShot } from '../js/aim-assist.js';
import { createCombatSystem } from '../js/combat-system.js';
import { EQUIPMENT, INVENTORY_SLOTS, readCommerce, transact } from '../js/commerce.js';
import { createWanted } from '../js/wanted-system.js';
import { KICK } from '../js/fx/juice.js';
import { createTrigger } from '../js/trigger.js';
import { whoosh } from '../js/whoosh.js';

const NEW = ['bat', 'pipe', 'brass', 'courier', 'breaker', 'longshot', 'marshal', 'bulwark'];
const target = (id, d, angle = 0, extra) => ({ id, x: -Math.sin(angle) * d, z: -Math.cos(angle) * d, health: 100, ...extra });
const armed = (id, people = [], options) => {
  const combat = createCombatSystem(options);
  for (const p of people) combat.register(p.id, p);
  combat.collect(id);
  return { combat, fire: (more = {}) => combat.fire({ x: 0, z: 0, yaw: 0, targets: people, ...more }) };
};

test('eight new things to buy, none with a real name in label or id', () => {
  for (const id of NEW) assert.ok(WEAPONS[id].price >= 90 && EQUIPMENT[id].name === WEAPONS[id].label, id);
  const real = /glock|\bak\b|ak-?\d|kalash|colt|beretta|sig\b|sauer|walther|ruger|smith|wesson|remington|winchester|barrett|uzi|\bm\d|hk|heckler|desert|steyr|mauser|luger|magnum|slugger|\d ?mm/i;
  for (const [id, { label }] of Object.entries(WEAPONS)) assert.doesNotMatch(id + ' ' + label, real);
  assert.equal(new Set(Object.values(WEAPONS).map(w => w.label)).size, Object.keys(WEAPONS).length);
});

test('no gun does much more per second than the ones before it', () => {
  const rate = w => w.damage / w.cooldown;
  for (const id of Object.keys(WEAPONS)) assert.ok(rate(WEAPONS[id]) <= 126, `${id} ${rate(WEAPONS[id])}`);
});

test('a swing needs no charge and no reload, reaches wide but not far, and stops at walls', () => {
  for (const id of ['bat', 'pipe', 'brass']) {
    const { range, cooldown, damage } = WEAPONS[id];
    const { combat, fire } = armed(id, []);
    assert.equal(combat.ammo, null); assert.equal(combat.melee, true);
    for (let i = 0; i < 30; i++) { assert.equal(fire().ok, true); assert.equal(fire().reason, 'Recharging'); combat.tick(cooldown + .01); }
    assert.equal(combat.reload(), false);
    const at = (d, angle, more) => { const p = target('p', d, angle); return armed(id, [p]).fire(more).hit && p.health === 100 - damage; };
    assert.equal(at(range - .1, SWING - .05), true);
    assert.equal(at(range - .1, SWING + .05), false);
    assert.equal(at(range + .1, 0), false);
    assert.equal(at(range - .1, 0, { losBlocked: () => true }), false);
  }
});

test('hitting with a bat is the same crime as hitting with a shot', () => {
  const crimes = id => { const list = [], { fire } = armed(id, [target('p', 1.5)], { onCrime: c => list.push(c.type) }); fire(); return list; };
  assert.deepEqual(crimes('bat'), crimes('pulse'));
});

test('a sidearm keeps eight rounds; a swing in between does not cost any', () => {
  const { combat, fire } = armed('courier');
  fire(); assert.equal(combat.ammo, 7); assert.equal(combat.melee, false);
  combat.select('bat'); combat.tick(2); assert.equal(fire().melee, true);
  combat.select('courier'); assert.equal(combat.ammo, 7);
});

test('an empty hand is told the name of what is selected', () => {
  const combat = createCombatSystem();
  assert.match(combat.fire({ targets: [], yaw: 0 }).reason, /equip the pulse sidearm/);
  combat.select('pipe');
  assert.match(combat.fire({ targets: [], yaw: 0 }).reason, /equip the steel pipe/);
});

test('aim help lets a swing reach its full width and still prefers whoever fights', () => {
  const by = target('by', 1.5, .4), foe = target('foe', 2, -.5, { intent: 'fight' });
  const aim = targets => helpShot({ x: 0, z: 0, yaw: 0, targets, range: 3.2, threat: n => n.intent === 'fight', swing: SWING });
  assert.deepEqual(aim([by]).targets, [by]);
  assert.equal(aim([by, foe]).locked, foe);
});

test('saves: old ones load, the three renamed ids are carried over, unknown ones are dropped', () => {
  const plain = readCommerce({ equipment: ['pulse', 'nova'], selected: 'nova', order: ['nova', 'water', 'meal', 'kit', 'pulse', 'dusk', 'ion'] });
  assert.deepEqual(plain.equipment, ['pulse', 'nova']);
  assert.equal(plain.selected, 'nova');
  assert.deepEqual(plain.order, ['nova', 'water', 'meal', 'kit', 'pulse', 'dusk', 'ion', ...NEW]);
  const theirs = readCommerce({ equipment: ['glock', 'ak', 'sniper', 'bat', 'railgun'], selected: 'ak', order: ['sniper', 'longshot', 'glock', 'railgun'] });
  assert.deepEqual(theirs.equipment, ['pulse', 'bat', 'courier', 'breaker', 'longshot']);
  assert.equal(theirs.selected, 'breaker');
  assert.deepEqual(theirs.order.slice(0, 2), ['longshot', 'courier']);
  assert.deepEqual(new Set(theirs.order), new Set(INVENTORY_SLOTS));
  assert.equal(theirs.order.length, INVENTORY_SLOTS.length);
  for (const id of Object.values(RENAMED)) assert.ok(WEAPONS[id]);
  for (const bad of ['constructor', '__proto__', 7, null, {}]) assert.equal(readCommerce({ equipment: [bad], selected: bad }).selected, 'pulse');
  assert.deepEqual(readCommerce(JSON.parse(JSON.stringify(theirs))), theirs);
});

test('each is bought once at its price', () => {
  const commerce = readCommerce(), player = { money: 90 + 125 + 160 + 260 + 520 + 780 + 340 + 1200, health: 100 };
  for (const id of NEW) assert.equal(transact({ kind: 'equipment', id, commerce, player, save: () => true }).ok, true, id);
  assert.equal(player.money, 0);
  assert.deepEqual(readCommerce(commerce).equipment.slice(1), NEW);
});

test('somebody who ran people over can always shake off the police', () => {
  const wanted = createWanted();
  for (let i = 0; i < 30; i++) wanted.addCrime('ped-hit');
  assert.equal(wanted.stars, 5);
  let t = 0;
  while (wanted.stars && t < 60) { wanted.update(.1); t += .1; }
  assert.ok(t <= 15.2, 'a getaway ends as before: ' + t);
});

test('every gun has its recoil, and a swing is only heard when there is sound', () => {
  for (const id of ['courier', 'breaker', 'longshot']) assert.ok(KICK[id] > 0 && KICK[id] < .04);
  assert.equal(whoosh({ output: () => null }), false);
  assert.match(readFileSync('js/ai-media.js', 'utf8'), /'weapon:swing'/);
});

test('a magazine holds what the table says, and a reload fills it', () => {
  for (const [id, { mag = 8, melee, cooldown }] of Object.entries(WEAPONS)) {
    if (melee) continue;
    const { combat, fire } = armed(id);
    assert.equal(combat.ammo, mag); assert.equal(combat.mag, mag); assert.equal(combat.reload(), false, 'full already');
    for (let i = 0; i < mag; i++) { assert.equal(fire().ok, true, id); combat.tick(cooldown + .01); }
    assert.equal(fire().ok, false); assert.equal(combat.reload(), true); combat.tick(1.1); assert.equal(combat.ammo, mag);
  }
});

test('only automatic guns go on while the trigger is held, and only after a real shot', () => {
  const on = {}, trigger = createTrigger({ target: { addEventListener: (type, run) => { on[type] = run; } }, pads: () => [] });
  const { combat, fire } = armed('breaker'), auto = id => WEAPONS[id].auto;
  on.keydown({ code: 'KeyF' });
  assert.equal(trigger.again(combat), false, 'nothing was fired yet');
  fire(); trigger.fired(auto('breaker'));
  assert.equal(trigger.again(combat), false, 'still cooling down');
  combat.tick(.2); assert.equal(trigger.again(combat), true);
  on.keyup({ code: 'KeyF' }); assert.equal(trigger.again(combat), false);
  on.keydown({ code: 'KeyF' }); combat.select('courier'); fire(); trigger.fired(auto('courier')); combat.tick(1);
  assert.equal(trigger.again(combat), false);
  on.blur(); combat.select('breaker'); combat.tick(1); assert.equal(trigger.again(combat), false);
});
