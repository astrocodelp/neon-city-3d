// Five AI-authored heist contracts, with a small deterministic-friendly state machine.
// Coordinates are on open streets near the named landmark so every objective is reachable.

export const HEISTS = [
  {
    id: 'after-hours-ledger', title: 'The After-Hours Ledger', fixer: 'Mara Chen', district: 'Neon Strip',
    reward: 2500, rep: { notoriety: 4, influence: 2 },
    brief: 'Mara has sold the same private ledger to three buyers. Lift it before the club closes, then let the city argue over who was robbed.',
    stages: [
      { title: 'Lift the guest list', action: 'Photograph the guest list', text: 'The door staff change at midnight. Copy the names before the new shift arrives.', x: -10, z: 29, duration: 2.4, chance: 0.95, radius: 5 },
      { title: 'Loop the vault cameras', action: 'Plant the camera loop', text: 'Neon Bank keeps its real security offline. Patch the relay on the west side.', x: -84, z: -10, duration: 3.2, chance: 0.88, radius: 5 },
      { title: 'Open the private ledger', action: 'Crack the private ledger', text: 'The ledger is a physical book in a digital vault. Take photographs, leave no trace.', x: -84, z: -28, duration: 4, chance: 0.82, radius: 5 },
      { title: 'Disappear into After Dark', action: 'Drop the ledger with Mara', text: 'Return through the club crowd. By sunrise, three syndicates will blame each other.', x: -66, z: -28, duration: 2.2, chance: 0.95, radius: 5 },
    ],
  },
  {
    id: 'harbor-ghost', title: 'Harbor Ghost', fixer: 'Patch', district: 'The Harbor',
    reward: 1900, rep: { trust: 3, notoriety: 2 },
    brief: 'A container that officially does not exist is sitting in Patch’s yard. Move it, swap its manifest, and make the harbor cameras remember a different night.',
    stages: [
      { title: 'Borrow the service truck', action: 'Hotwire the service truck', text: 'Patch left the keys in the wrong truck on purpose. Make the mistake look convincing.', x: 62, z: -66, duration: 2.6, chance: 0.92, radius: 5 },
      { title: 'Swap the manifest', action: 'Swap the shipping manifest', text: 'The crane office still uses paper. Replace one page and the container becomes medical supplies.', x: 84, z: -72, duration: 3.4, chance: 0.86, radius: 5 },
      { title: 'Move the ghost container', action: 'Move the unmarked container', text: 'Drive the marked route, not the short one. The cameras need a story they can agree on.', x: 62, z: -84, duration: 4.2, chance: 0.8, radius: 5 },
      { title: 'Lose the dock tail', action: 'Lose the dock tail', text: 'A harbor patrol car has taken an interest. Double back and leave the truck clean.', x: 84, z: -28, duration: 3, chance: 0.85, radius: 5 },
    ],
  },
  {
    id: 'void-frequency', title: 'Void Frequency', fixer: 'Dex Holloway', district: 'The Void',
    reward: 3400, rep: { influence: 4, notoriety: 3 },
    brief: 'Dex wants ninety seconds on a frequency the city deleted from its maps. The broadcast will expose a land grab, embarrass three officials, and make you very unpopular.',
    stages: [
      { title: 'Buy the dead frequency', action: 'Buy the dead frequency', text: 'The seller only takes cash and only speaks in riddles. Dex insists that is a fair price.', x: 20, z: 20, duration: 2.2, chance: 0.95, radius: 5 },
      { title: 'Plant the pirate relay', action: 'Plant the pirate relay', text: 'A rooftop relay will carry the signal into the financial district for exactly ninety seconds.', x: -28, z: -28, duration: 3.4, chance: 0.84, radius: 5 },
      { title: 'Broadcast from The Void', action: 'Start the broadcast', text: 'Read the ledger on air. Keep the transmitter alive while the city tries to find it.', x: -84, z: -84, duration: 4.6, chance: 0.78, radius: 5 },
      { title: 'Burn the transmitter', action: 'Erase the transmitter', text: 'The evidence must survive; the hardware must not. Pull the core and leave the shell.', x: -84, z: -28, duration: 2.8, chance: 0.9, radius: 5 },
    ],
  },
  {
    id: 'heights-ransom', title: 'The Heights Ransom', fixer: 'Victor Sato', district: 'The Heights',
    reward: 4200, rep: { prestige: 3, notoriety: 5, influence: 2 },
    brief: 'Victor calls it an audit. Someone in The Heights has been buying debts and people. Take the archive before the next payment clears.',
    stages: [
      { title: 'Clone the executive key', action: 'Clone the executive key', text: 'Victor’s old credentials open the service lift. The new ones open everything else.', x: 0, z: 22, duration: 2.8, chance: 0.9, radius: 5 },
      { title: 'Blind the mansion grid', action: 'Blind the mansion grid', text: 'A rolling blackout will look like bad weather if you trip the right three substations.', x: -56, z: -74, duration: 3.6, chance: 0.82, radius: 5 },
      { title: 'Take the blackmail archive', action: 'Copy the blackmail archive', text: 'Do not delete the originals. Copy them, then leave the door exactly as you found it.', x: -84, z: -74, duration: 4.4, chance: 0.76, radius: 5 },
      { title: 'Make the rooftop exchange', action: 'Make the rooftop exchange', text: 'The buyer is waiting above the fog. Hand over the drive and keep the leverage.', x: -56, z: -28, duration: 3, chance: 0.86, radius: 5 },
    ],
  },
  {
    id: 'eastside-dawn', title: 'Eastside Dawn', fixer: 'Luna Reyes', district: 'Eastside',
    reward: 1600, rep: { community: 6, trust: 3 },
    brief: 'Luna’s community fund was stolen and laundered through a market ledger. Steal it back quietly, then put the neighborhood’s name back on the wall.',
    stages: [
      { title: 'Collect the plans', action: 'Collect the paint and plans', text: 'Luna has a route, three lookouts and no patience for speeches. Pick up the kit.', x: -34, z: 62, duration: 2.2, chance: 0.96, radius: 5 },
      { title: 'Recover the community fund', action: 'Recover the community fund', text: 'The money is moving through a showroom account. Redirect it before the nightly close.', x: 66, z: -28, duration: 3.4, chance: 0.86, radius: 5 },
      { title: 'Replace the market ledger', action: 'Replace the market ledger', text: 'Put the original names back in the book. The market will balance; nobody will know why.', x: 66, z: -18, duration: 3.6, chance: 0.84, radius: 5 },
      { title: 'Light the mural', action: 'Light the mural', text: 'Return to Luna and throw the switch. For one night, Eastside gets to see itself clearly.', x: -34, z: 62, duration: 2.4, chance: 0.97, radius: 5 },
    ],
  },
];

export function heistById(id) { return HEISTS.find(h => h.id === id) || null; }

export function createHeistSystem({ onChange = () => {}, rng = Math.random } = {}) {
  const progress = Object.fromEntries(HEISTS.map(h => [h.id, { status: 'available', stage: 0 }]));
  let activeId = null;
  let busy = null;
  let heat = 0;
  let revision = 0;

  const get = id => ({ ...progress[id] });
  const active = () => (activeId ? heistById(activeId) : null);
  const stage = () => {
    const h = active();
    return h ? h.stages[progress[h.id].stage] || null : null;
  };
  const changed = () => { revision++; onChange(); };
  const isBusy = () => !!busy;

  function accept(id) {
    const h = heistById(id);
    if (!h || progress[id].status === 'complete') return false;
    if (activeId && activeId !== id) return false;
    activeId = id;
    progress[id].status = 'active';
    changed();
    return true;
  }

  function abandon(id = activeId) {
    if (!id || progress[id].status !== 'active') return false;
    progress[id] = { status: 'available', stage: 0 };
    if (activeId === id) activeId = null;
    busy = null;
    changed();
    return true;
  }

  function canInteract(x, z) {
    const s = stage();
    if (!s || busy || progress[activeId].status !== 'active') return false;
    return Math.hypot(x - s.x, z - s.z) <= (s.radius || 5);
  }

  function begin(x, z) {
    if (!canInteract(x, z)) return null;
    const h = active(), s = stage();
    busy = { id: h.id, index: progress[h.id].stage, remaining: s.duration, total: s.duration };
    heat = Math.min(100, heat + 4);
    changed();
    return { heist: h, stage: s, index: busy.index };
  }

  function tick(dt) {
    heat = Math.max(0, heat - dt * 0.3);
    if (!busy) return null;
    busy.remaining -= dt;
    if (busy.remaining > 0) return null;
    const h = heistById(busy.id), index = busy.index;
    const s = h.stages[index];
    busy = null;
    if (rng() <= s.chance) {
      const p = progress[h.id];
      if (index + 1 >= h.stages.length) {
        p.status = 'complete'; p.stage = h.stages.length;
        activeId = null;
        heat = Math.min(100, heat + 18);
        changed();
        return { type: 'heist-complete', heist: h, stage: s, reward: h.reward };
      }
      p.stage = index + 1;
      changed();
      return { type: 'stage-complete', heist: h, stage: s, next: h.stages[p.stage] };
    }
    heat = Math.min(100, heat + 12);
    changed();
    return { type: 'failed', heist: h, stage: s, damage: 8 + Math.round((1 - s.chance) * 40) };
  }

  function serialize() {
    return { activeId, heat, progress: Object.fromEntries(Object.entries(progress).map(([id, p]) => [id, { ...p }])) };
  }

  function restore(data) {
    if (!data || typeof data !== 'object') return false;
    for (const h of HEISTS) {
      const p = data.progress && data.progress[h.id];
      if (!p) continue;
      const status = ['available', 'active', 'complete'].includes(p.status) ? p.status : 'available';
      progress[h.id] = {
        status,
        stage: Math.max(0, Math.min(h.stages.length, Number(p.stage) || 0)),
      };
      if (status === 'complete') progress[h.id].stage = h.stages.length;
    }
    activeId = HEISTS.some(h => h.id === data.activeId && progress[h.id].status === 'active') ? data.activeId : null;
    if (!activeId) {
      const found = HEISTS.find(h => progress[h.id].status === 'active');
      if (found) activeId = found.id;
    }
    heat = Math.max(0, Math.min(100, Number(data.heat) || 0));
    busy = null;
    changed();
    return true;
  }

  return { HEISTS, get, active, stage, accept, abandon, canInteract, begin, tick, isBusy, serialize, restore,
    get activeId() { return activeId; }, get busy() { return busy; }, get heat() { return heat; }, get revision() { return revision; } };
}