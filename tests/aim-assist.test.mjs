import test from 'node:test';
import assert from 'node:assert/strict';
import { helpShot, crowdCone, HELP_CONE } from '../js/aim-assist.js';
import { createCombatSystem } from '../js/combat-system.js';

// yaw 0 looks down -z; a positive angle is to the left.
const at = (id, d, angle, extra) => ({ id, x: -Math.sin(angle) * d, z: -Math.cos(angle) * d, health: 100, ...extra });
const threat = n => n.intent === 'fight' || n.officer;
const shot = (targets, more) => helpShot({ x: 0, z: 0, yaw: 0, targets, range: 32, threat, ...more });

test('someone fighting inside the cone takes the aim, a civilian in front never does', () => {
  const civilian = at('civilian', 4, 0), officer = at('officer', 15, 0.2, { officer: true });
  const { yaw, targets, locked } = shot([civilian, officer]);
  assert.equal(locked, officer);
  assert.deepEqual(targets, [officer]);
  assert.ok(Math.abs(yaw - 0.2) < 1e-9);
  const combat = createCombatSystem();
  for (const n of [civilian, officer]) combat.register(n.id, n);
  combat.equip(true);
  combat.fire({ x: 0, z: 0, yaw, targets });
  assert.ok(officer.health < 100);
  assert.equal(civilian.health, 100);
});

test('in any crowd the help never locks onto a civilian while an officer fights', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 500; i++) {
    const crowd = Array.from({ length: 8 }, (_, n) => at('c' + n, 1 + random() * 30, (random() - 0.5) * 0.6));
    const officer = at('officer', 1 + random() * 30, (random() - 0.5) * 2 * HELP_CONE * 0.99, { officer: true });
    assert.equal(shot([...crowd, officer]).locked, officer);
  }
});

test('the nearest to the aim wins, and one behind a wall or out of range is left alone', () => {
  const a = at('a', 10, 0.25, { intent: 'fight' }), b = at('b', 20, -0.1, { intent: 'fight' });
  assert.equal(shot([a, b]).locked, b);
  assert.equal(shot([a, b], { losBlocked: n => n === b }).locked, a);
  assert.equal(shot([a, b], { range: 15 }).locked, a);
  assert.equal(shot([at('wide', 10, 0.3, { intent: 'fight' })]).locked, null);
  assert.equal(shot([{ ...b, incapacitated: true }]).locked, null);
});

test('without a threat the yaw stays, a loose shot spares a bystander and an aimed one does not', () => {
  const loose = at('loose', 10, 0.12), aimed = at('aimed', 10, 0.05);
  const { yaw, targets, locked } = shot([loose, aimed]);
  assert.deepEqual([yaw, targets, locked], [0, [aimed], null]);
  assert.equal(crowdCone(2), 0.16, 'close by, as wide as combat itself');
  assert.equal(crowdCone(30), 0.08);
});

test('aim behind you works across the wrap of the angle', () => {
  const back = at('back', 8, Math.PI - 0.1, { intent: 'fight' });
  assert.equal(helpShot({ x: 0, z: 0, yaw: -Math.PI + 0.05, targets: [back], range: 32, threat }).locked, back);
});
