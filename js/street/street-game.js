// Glue between the pure street rules (holdup.js, caller.js) and the running game. game.js talks
// to this file only: it owns the money, the police calls and what is on screen.
import { buildingName } from '../building-names.js';
import { SHOPS } from '../commerce.js';
import { doors } from '../interiors.js';
import { SERVICES } from '../services.js';
import { createCaller } from './caller.js';
import { CLERKS, CORNERED, HOT, SPOT_REACH, TARGETS, createHoldup, createStreetRecords, pickAction, planFor } from './holdup.js';
import { createArmPose, createCallerMark } from './pose.js';

const HINT_NEAR = 12;
const NO_COUNTER = 2.2; // m from the worker, where a room has no counter of its own
const CITY = 'The whole city is on guard. Try again later.';
const WALK = { terminal: 'Go to the accounts screen on the left.', vault: 'Go to the vault door.' };
const OPEN_FOR = 2.2; // s the clerk's manner stays on screen before the running commentary

export function createStreetGame({ state, wanted, wantedGame, events, toasts, say, sfx = () => {}, words, venues,
  save = () => {}, awardRep = () => {}, remember = () => {}, hud = () => {}, view, doc = globalThis.document }) {
  const records = createStreetRecords(), holdup = createHoldup(), caller = createCaller();
  const poses = new WeakMap();
  const mark = view.scene ? createCallerMark(view.scene) : null;
  const $ = id => doc.getElementById(id);
  const make = (tag, props) => Object.assign(doc.createElement(tag), props);

  const button = $('hold-up'), till = $('till'), nerve = $('till-nerve'), bag = $('till-bag');
  const act = $('street-act');

  // Help lines, added here so the shared help panel needs no markup of its own.
  for (const [kind, words_] of [
    ['keyboard-only', 'G: street action. Hold up a till, or stop somebody calling the police.'],
    ['pad-only', 'D-pad right (Y indoors) does the street action.'],
    ['touch-only', 'A second button appears when there is something else to do here.'],
  ]) $('help-note')?.before(make('p', { className: kind, textContent: words_ }));

  let shown = null, since = 0, mode = null, warned = false;

  const room = () => venues()?.current?.door.file ?? null;
  const stars = () => wanted.stars;
  const text = action => words(...action.label);
  const flat = () => {
    const p = view.pos();
    return { x: p.x, z: p.z };
  };
  function distanceTo(point) {
    const p = view.pos();
    return Math.hypot(point.x - p.x, point.z - p.z);
  }
  // A room of the running contract is never robbed, in whatever step the contract is.
  const contract = file => view.stageRoom() === file || !!view.contractRooms?.().includes(file);
  const today = file => records.get(file)?.day >= state.day && !contract(file);
  const lock = file => records.lock(file, { day: state.day, playtime: view.playtime() });
  /** Where you stand to hold a place up. */
  const counterOf = file => SHOPS[file]?.counter ?? SERVICES[file]?.counter ?? venues()?.current?.worker ?? { x: 0, z: 0 };
  /** The place whose till is before you, whatever keeps it shut. */
  function before() {
    const file = room(), v = venues();
    if (!TARGETS[file] || v.seated || contract(file)) return null;
    const near = SHOPS[file] || SERVICES[file] ? v.station : distanceTo(counterOf(file)) < NO_COUNTER;
    return near ? file : null;
  }
  const guarded = () => holdup.state === 'idle' && !view.hidden() && !!before() && lock(room()) === 'city';

  // What the counter has to offer: 'offer' | 'running' | null.
  function counter() {
    const file = room();
    if (!file) return null;
    if (holdup.state !== 'idle') return holdup.file === file && holdup.packing ? 'running' : null;
    return before() && !lock(file) ? 'offer' : null;
  }
  function offered() {
    const who = caller.active ? (caller.view.holder ?? caller.view.obj).position : null;
    return pickAction({
      hidden: view.hidden(), indoor: !!room(), counter: counter(), vault: !!TARGETS[room()]?.spots,
      caller: who && view.onFoot() ? { distance: distanceTo(who), how: view.armed() ? 'scare' : 'pay' } : null,
    });
  }

  /** How far you have walked off: from the counter, or from the middle of the room with a vault in it. */
  const away = file => distanceTo(TARGETS[file].spots ? { x: 0, z: 0 } : counterOf(file));

  function start(file) {
    const plan = planFor(file, records.get(file), { day: state.day, first: records.first });
    if (!holdup.start(file, plan)) return;
    since = 0;
    warned = false;
    records.mark(file, { day: state.day, playtime: view.playtime() });
    events.emit('holdup:start', { file });
    save(); // saved at once: a reload is not a second go
  }

  function stopCall() {
    const offer = caller.offerFor({ armed: view.armed(), money: state.money });
    if (offer.how === 'no') { say(offer.why); return; }
    if (offer.how === 'pay') { state.money -= offer.cost; say('They put the phone away.'); }
    else { awardRep({ notoriety: 3 }); say('They dropped the phone and ran.'); }
    caller.stop({ scared: offer.how === 'scare' });
    wantedGame()?.hush();
    events.emit('call:stopped', {});
    hud();
    save();
  }

  function payOut(out) {
    if (!out) return;
    const { file, amount, alarmed } = out;
    state.money += amount;
    toasts.push('money', alarmed
      ? (amount ? `$${amount} and the alarm is on. Lose the police.` : 'The alarm is on. Lose the police.')
      : (amount ? `Clean job. $${amount}. Nobody called it in.` : 'You walked out with nothing.'));
    awardRep({ notoriety: alarmed ? 4 : 2, community: -2 });
    remember(`${alarmed ? 'Loud' : 'Quiet'} hold-up at ${buildingName(file)}.`);
    events.emit('holdup:end', { file, shop: buildingName(file), amount, clean: !alarmed });
    hud();
    save();
  }

  function happened(list) {
    for (const event of list) {
      if (event === 'tell') sfx('ui-error');
      else if (event.startsWith('done:')) sfx('unlock');
      else if (event === 'alarm') {
        wanted.addHeat(HOT, 'store-robbery'); // no `crime`: nobody phoned, the till did
        events.emit('holdup:alarm', { file: holdup.file });
        sfx('ui-error');
      } else if (event === 'cornered') wanted.addHeat(Math.max(0, CORNERED - wanted.heat), 'store-robbery');
    }
  }

  // The line under the buttons while something is going on.
  function commentary() {
    const name = TARGETS[holdup.file].name;
    if (holdup.state === 'cornered') return 'Sirens outside. Leave now or be arrested.';
    if (holdup.state === 'alarm') return 'Click. That was the alarm. Get out.';
    if (holdup.full) return `The ${holdup.done ? 'vault' : 'till'} is empty. Walk to the door.`;
    if (!holdup.packing) return 'Walk to the door.';
    if (holdup.band === 'low') return since < OPEN_FOR ? CLERKS[holdup.temper].open.replace('{name}', name) : `${name} is stalling. Press them.`;
    if (holdup.band === 'high') return `${name} is about to panic. Wait.`;
    if (holdup.told) return `${name} glances under the counter. Go now or risk it.`;
    if (since < OPEN_FOR) return CLERKS[holdup.temper].open.replace('{name}', name);
    if (!holdup.done) return `${name} is packing. $${holdup.bag}`;
    const { spot } = holdup, share = Math.round(holdup.done[spot] * 100);
    if (!holdup.atSpot) return WALK[spot] ?? (holdup.done.cash >= 1 || holdup.done.gold >= 1 ? `Take the ${spot} too, or walk out now.` : 'Take the cash or the gold.');
    if (spot === 'terminal') return `${name} reads you the code. ${share}%`;
    return spot === 'vault' ? `The bolts are moving. ${share}%` : `Packing the ${spot}. $${holdup.bag}`;
  }

  // The venue panel during a run; `mode` lets the shop's own buttons come back afterwards.
  function paint() {
    const v = venues();
    const here = !!v?.current && holdup.state !== 'idle' && holdup.file === room();
    const next = here ? 'run' : null;
    if (v?.current?.worker) v.current.worker.handsUp = here;
    if (next !== mode) {
      mode = next;
      if (!next && v?.current) v.lastServiceRoom = null; // the shop writes its button and line again
    }
    const action = v?.current ? offered() : null;
    button.hidden = !action;
    if (action) {
      const label = text(action);
      if (button.textContent !== label) button.textContent = label;
    }
    till.hidden = !(here && holdup.packing);
    v?.current?.model?.userData?.step?.(here && holdup.packing ? { ...holdup.done, spot: TARGETS[holdup.file].spots?.[holdup.spot] } : null);
    if (!here) return;
    v.service.hidden = v.speak.hidden = true;
    nerve.value = holdup.nerve;
    bag.value = holdup.share * 100;
    const said = commentary();
    if (v.status.textContent !== said) v.status.textContent = said;
  }

  function paintStreet() {
    if (!act) return;
    const action = room() ? null : offered();
    act.hidden = !action;
    const label = action ? text(action) : '';
    if (label !== shown) act.textContent = shown = label;
  }

  function hint() {
    if (records.hinted || !view.quiet() || stars() || !view.onFoot()) return;
    const door = doors.find(d => d.file === 'Daybreak_Market');
    if (distanceTo(door) > HINT_NEAR) return;
    records.hint();
    toasts.push('objective', 'Rin works alone at Daybreak Market. The till is behind the counter.');
    save();
  }

  events.on?.('crime', e => {
    if (!e?.reported || e.witnessed || !view.onFoot() || !wantedGame()?.calling) return;
    caller.offer(e.type, view.peds(), flat(), { lineOfSight: view.lineOfSight, onStreet: view.onStreet });
  });
  events.on?.('police:call', () => {
    const clip = caller.landed();
    if (clip) events.emit('clip:posted', { type: clip });
  });
  for (const name of ['police:detained', 'police:fined', 'police:flatlined']) {
    events.on?.(name, () => { holdup.clear(); caller.reset(); });
  }

  return {
    holdup, caller,
    /** The key, the button or the D-pad. -> false when there is nothing here to do. */
    act() {
      const action = offered();
      if (!action) {
        if (!guarded()) return false;
        say(CITY);
        return true;
      }
      if (action.id === 'call') stopCall();
      else if (action.id === 'push') holdup.press();
      else if (stars()) say('Lose the police first.');
      else start(room());
      paint();
      return true;
    },
    action: offered,
    /** Hands are up in this room: its own menu waits. */
    get robbing() { return holdup.state !== 'idle' && holdup.file === room(); },
    /** Outdoors. */
    tick(dt) {
      caller.tick(dt, { calling: !!wantedGame()?.calling });
      since += dt;
      happened(holdup.tick(dt, { inside: false }));
      payOut(holdup.state === 'idle' ? null : holdup.exit()); // through the door
      if (holdup.state !== 'idle' && !stars()) holdup.clear();
      hint();
      paintStreet();
    },
    /** Indoors -> { hold: the police are not losing you, storm: they are coming in }. */
    tickIndoors(dt) {
      const file = room();
      caller.tick(dt, { calling: !!wantedGame()?.calling });
      let storm = false, inside = false;
      if (holdup.state !== 'idle') {
        since += dt;
        inside = holdup.file === file;
        const list = holdup.tick(dt, { inside, distance: inside ? away(file) : 0,
          reach: id => distanceTo(TARGETS[file].spots[id]) < SPOT_REACH });
        happened(list);
        storm = list.includes('storm');
        if (holdup.state === 'alarm' && !stars()) holdup.clear();
      }
      if (!warned && guarded()) { warned = true; say(CITY); } // once after each hold-up
      paint();
      paintStreet();
      // They wait at this door only: hiding anywhere else works as it always does.
      return { hold: inside && (holdup.state === 'alarm' || holdup.state === 'cornered') && stars() > 0, storm };
    },
    /** After the crowd has moved: the phone in the caller's hand. */
    frame() {
      const who = caller.active ? caller.view : null;
      if (who?.holder) {
        if (!poses.has(who)) poses.set(who, createArmPose(who.holder, 'film'));
        poses.get(who).apply(1);
      }
      mark?.follow(who);
      if (act && !act.hidden && view.hidden()) act.hidden = true;
    },
    /** A line instead of the shop, or null to shop as usual. */
    useBlocked(file) {
      if (holdup.state !== 'idle' && holdup.file === file) return commentary();
      return TARGETS[file] && today(file) ? `${TARGETS[file].name} will not serve you today.` : null;
    },
    callerPoint: () => (caller.active ? (caller.view.holder ?? caller.view.obj).position : null),
    serialize: () => records.serialize(),
    restore(data, { fresh } = {}) {
      records.restore(fresh ? null : data);
      holdup.clear();
      caller.reset();
      if (act) act.hidden = true;
      button.hidden = till.hidden = true;
      mode = null;
      warned = false;
    },
  };
}
