import { SWING, WEAPONS, magazine } from './arcade-weapons.js';
import { react } from './street-life.js';
// Non-graphic arcade combat: range, cooldown, incapacitation and consequences.
// `wanted` (js/wanted-system.js) makes police heat shared: combat then reads it, never adds or decays
// its own (crimes reach the wanted system through onCrime). Without it heat stays local, for tests.
// Story fixers (npc.nonLethal) can be hurt but never killed: a hit makes them run, then hostile for 3 minutes.
export const HOSTILE_SECONDS = 180;
export function createCombatSystem({ onCrime = () => {}, onDefeated = () => {}, onPlayerDamage = () => {}, wanted = null } = {}) {
  let equipped = false;
  let cooldown = 0, remaining = 0, shots=0;
  const charge=Object.fromEntries(Object.keys(WEAPONS).map(id => [id,magazine(id)]));
  function reload(){
    if(!equipped || weapons[active].melee || remaining || charge[active]===magazine(active)) return false;
    remaining=1; return true;
  }
  let localHeat = 0;
  let alertTimer = 0;
  const getHeat = () => (wanted ? wanted.heat : localHeat);
  const npcs = new Map();
  let active = 'pulse';
  const weapons = WEAPONS;
  function register(id, npc) { if (npc.peer || !npcs.has(id)) npcs.set(id, npc); }
  function equip(value = !equipped) { equipped = !!value; return equipped; }
  function tick(dt) {
    if(remaining && (remaining=Math.max(0,remaining-dt))===0) charge[active]=magazine(active);
    cooldown = Math.max(0, cooldown - dt);
    alertTimer = Math.max(0, alertTimer - dt);
    if (!wanted) localHeat = Math.max(0, localHeat - dt * (alertTimer > 0 ? 0.04 : 0.55));
    for (const npc of npcs.values()) if (npc.hostile > 0) npc.hostile = Math.max(0, npc.hostile - dt);
    const reactions = [];
    if (alertTimer > 0 && getHeat() >= 15) {
      for (const [id, npc] of npcs) {
        if (npc.incapacitated || !npc.police || npc.reactionCooldown > 0) continue;
        reactions.push({ type: 'police-pressure', id, npc });
      }
    }
    return reactions;
  }
  function fire({ x, z, yaw, targets, blocked = false, losBlocked = () => false }) {
    if (!equipped) return { ok: false, reason: 'Press Q to equip the ' + weapons[active].label.toLowerCase() };
    if (blocked) return { ok: false, reason: 'Holstered while a menu is open' };
    const { melee = false } = weapons[active];
    if (cooldown > 0) return { ok: false, reason: 'Recharging' };
    if(!melee && (remaining || !charge[active])) return {ok:false,reason:remaining?'Reloading…':'R · Reload'};
    if (!melee) charge[active]--;
    shots++;
    cooldown = weapons[active].cooldown;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let hit = null, nearest = Infinity;
    for (const target of targets) {
      if (target.incapacitated) continue;
      const dx = target.x - x, dz = target.z - z;
      const distance = Math.hypot(dx, dz);
      if (distance > weapons[active].range || distance < 0.01) continue;
      const dot = (dx * fx + dz * fz) / distance;
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      // The wall test is the costly one, so it runs only for a target that would otherwise be hit.
      if (angle <= (melee ? SWING : 0.16) && distance < nearest && !losBlocked(target)) { hit = target; nearest = distance; }
    }
    if (!hit) return { ok: true, hit: false, melee };
    const result = damage(hit.id, weapons[active].damage, { x, z, witnessed: true });
    return { ok: true, hit: true, melee, ...result };
  }
  function damage(id, amount, source = {}) {
    const npc = npcs.get(id);
    if (npc?.peer) return { ok: true, id, peer: npc.peer }; // another player: their own game takes the hit
    if (!npc || npc.incapacitated) return { ok: false, reason: 'Target is already incapacitated' };
    const repeat = npc.nonLethal && npc.health <= 1 && npc.hostile > 0; // a fixer already at 1 HP is running or hostile: more hits are no new crime
    npc.health = Math.max(npc.nonLethal ? 1 : 0, npc.health - Math.max(0, amount));
    react(npc); npc.flinch=.28;
    if (npc.nonLethal) { npc.intent = 'run'; npc.remaining = 6; npc.hostile = HOSTILE_SECONDS; }
    if (!repeat) onCrime({ type: npc.police ? 'assault-officer' : 'assault', x: source.x ?? npc.x, z: source.z ?? npc.z, target: npc });
    if (!wanted && !repeat) localHeat = Math.min(100, localHeat + (npc.police ? 24 : 14));
    alertTimer = 35;
    if (npc.health === 0) {
      npc.dead=true; npc.incapacitated = true; npc.fleeing = false;
      onDefeated({ npc, nonGraphic: true });
    }
    return { ok: true, id, health: npc.health, incapacitated: npc.incapacitated, ...(npc.nonLethal ? { nonLethal: true, hostile: true } : {}) };
  }
  return { reload, get remaining(){return remaining},get shots(){return shots},get ammo(){return weapons[active].melee ? null : charge[active]}, get mag(){return magazine(active)}, get melee(){return !!weapons[active].melee}, get active() { return active; }, select(id) { if (Object.hasOwn(weapons,id)) { remaining=0; active=id; } }, collect(id) { if (Object.hasOwn(weapons,id)) { remaining=0; active=id; equipped=true; } }, register, equip, tick, fire, damage, weapons,
    get equipped() { return equipped; }, get heat() { return getHeat(); }, get cooldown() { return cooldown; },
    setHeat(value) { if (wanted) wanted.set(value); else localHeat = Math.max(0, Math.min(100, value)); alertTimer = getHeat() >= 15 ? 35 : alertTimer; } };
}
