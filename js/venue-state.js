// Only store stable world facts. Old v1 saves need no migration.
export function readVenueState(data, day) {
  return {ice: data?.ice === true, shiftDay: Number.isInteger(day) && data?.shiftDay === day ? day : 0};
}

export function checkIn(state, world) {
  if (world.shiftDay === state.day) return 'Shift complete. Return tomorrow.';
  if (state.health <= 8) return 'Too tired. Rest or visit Copper Kettle first.';
  world.shiftDay = state.day;
  state.health -= 8;
  state.money += 60;
  return 'Studio shift complete · +$60 · −8 health · 4 hours';
}

export function nearestSpeaker(list, position) {
  let best = null, distance = 3.2;
  for (const npc of list) {
    if (npc.incapacitated || npc.intent) continue;
    const d = Math.hypot(position.x - npc.def.x, position.z - npc.def.z);
    if (d < distance) { best = npc; distance = d; }
  }
  return best;
}
