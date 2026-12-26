// Pure ranged-police rules. Officers own their telegraph/cooldown timers so the renderer can
// display `aim`; this module reports damage but never applies it to the player.
export const AIM_TIME = 0.7;
export const POLICE_COMBAT = Object.freeze({
  minStars: 2,
  aimTime: AIM_TIME,
  baseHitChance: 0.55,
  slowTargetSpeed: 2,
  slowTargetBonus: 0.25,
  fastTargetSpeed: 9,
  fastTargetPenalty: 0.35,
  minHitChance: 0.1,
  maxHitChance: 0.9,
  byStars: Object.freeze({
    2: Object.freeze({ range: 18, burst: 2, cooldown: 2.4, damage: 5 }),
    3: Object.freeze({ range: 22, burst: 2, cooldown: 1.9, damage: 7 }),
    4: Object.freeze({ range: 26, burst: 3, cooldown: 1.5, damage: 9 }),
    5: Object.freeze({ range: 30, burst: 3, cooldown: 1.1, damage: 12 }),
  }),
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const timer = value => Math.max(0, Number(value) || 0);

export function hitChanceForSpeed(speed = 0) {
  const magnitude = Math.abs(Number(speed) || 0);
  let chance = POLICE_COMBAT.baseHitChance;
  if (magnitude < POLICE_COMBAT.slowTargetSpeed) chance += POLICE_COMBAT.slowTargetBonus;
  if (magnitude > POLICE_COMBAT.fastTargetSpeed) chance -= POLICE_COMBAT.fastTargetPenalty;
  // Keep decimal rule boundaries exact for injected deterministic random values.
  chance = Math.round(chance * 100) / 100;
  return clamp(chance, POLICE_COMBAT.minHitChance, POLICE_COMBAT.maxHitChance);
}

function rulesForStars(stars) {
  if (!Number.isFinite(stars) || stars < POLICE_COMBAT.minStars) return null;
  return POLICE_COMBAT.byStars[Math.min(5, Math.floor(stars))];
}

/** The officers who may fire, marked the way update() reads them. */
export function shootersOf(list) {
  const shooters = [];
  for (const o of list) {
    const down = o.state === 'down' || o.view?.incapacitated || (o.view?.health !== undefined && o.view.health <= 0);
    o.incapacitated = down;
    o.engage = !down && ['chase', 'cover', 'arrest', 'order', 'investigate', 'stumble'].includes(o.state);
    if (o.engage) shooters.push(o);
  }
  return shooters;
}

export function createPoliceCombat({ random = Math.random } = {}) {
  const trackedOfficers = new Set();

  function reset() {
    for (const officer of trackedOfficers) {
      officer.aim = 0;
      officer.cooldown = 0;
      officer.policeBurst = 0;
    }
    trackedOfficers.clear();
  }

  function update(dt, { stars = 0, officers = [], player, losBlocked = null } = {}) {
    const result = { shots: [], damage: 0 };
    const elapsed = timer(dt);
    const rules = rulesForStars(stars);
    const isBlocked = typeof losBlocked === 'function' ? losBlocked : () => false;

    for (const officer of officers) {
      if (!officer || typeof officer !== 'object') continue;
      trackedOfficers.add(officer);
      const previousCooldown = timer(officer.cooldown);
      officer.aim = timer(officer.aim);
      officer.cooldown = Math.max(0, previousCooldown - elapsed);
      officer.policeBurst = 0;

      const eligible = rules && player && officer.engage !== false && !officer.incapacitated;
      if (!eligible) {
        officer.aim = 0;
        continue;
      }
      const distance = Math.hypot(officer.x - player.x, officer.z - player.z);
      if (distance > rules.range || isBlocked(officer, player) || officer.cooldown > 0) {
        officer.aim = 0;
        continue;
      }

      // Only time left after a cooldown can advance the aim. This keeps a large dt from
      // counting the same seconds toward both timers.
      const aimTime = previousCooldown > 0 ? Math.max(0, elapsed - previousCooldown) : elapsed;
      if (aimTime <= 0) continue;
      officer.aim = Math.min(AIM_TIME, officer.aim + aimTime);
      if (officer.aim < AIM_TIME) continue;

      officer.aim = 0;
      officer.cooldown = rules.cooldown;
      officer.policeBurst = rules.burst;
      const hitChance = hitChanceForSpeed(player.speed);
      for (let shot = 0; shot < rules.burst; shot++) {
        const hit = random() < hitChance;
        result.shots.push({
          officer,
          damage: rules.damage,
          hit,
          from: { x: officer.x, z: officer.z },
        });
        if (hit) result.damage += rules.damage;
      }
    }
    return result;
  }

  return { update, reset };
}
