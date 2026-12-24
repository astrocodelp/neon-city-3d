// One place worth the trip in each outer district. Pure rules, saved as `places`; js/outer-views.js draws them.
// They cost money or are free. The first visit to each pays a small tip once, so they never beat a job.
// Once a game day each of them has something for you, a reason to come round again.
import { STAR_THRESHOLDS } from './wanted-system.js';

export const PLACES = [
  { id: 'noodles', name: 'Night Owl Noodles', area: 'Eastgate', x: 130.6, z: -9, turn: 1, size: [2.2, .9], price: 12, letter: 'N', action: 'eat' },
  { id: 'repair', name: 'Westgate Repairs', area: 'Westgate', x: -130.6, z: 10, turn: 3, size: [2.4, .9], price: 60, letter: 'R', action: 'fix your car' },
  { id: 'scanner', name: 'Scanner Shack', area: 'Foundry Row', x: -42.9, z: 130.1, turn: 0, size: [2, .9], price: 150, letter: 'S', action: 'lose a star' },
  { id: 'lookout', name: 'Skyline Lookout', area: 'Skyline Row', x: 18.4, z: -127, turn: 1, size: [.8, .6], price: 0, letter: 'L', action: 'look over the city' },
];
export const TIP = 100, HEAL = 25, REST = 15, NEWS = 40, REACH = 2.4, CAR_REACH = 16;

/** Where you stand to use a place: on the pavement in front of it. */
export function standOf({ x, z, turn, size }) {
  const out = size[1] / 2 + 1, a = turn * Math.PI / 2;
  return { x: x + Math.round(Math.sin(a)) * out, z: z + Math.round(Math.cos(a)) * out };
}
export const placeNear = (x, z) => PLACES.find(p => { const s = standOf(p); return Math.hypot(s.x - x, s.z - z) <= REACH; }) ?? null;

const VIEWS = [
  'From here the whole Strip fits between two fingers. Somewhere down there your name is on a list.',
  'The harbor lights blink in the same order every night. Patch says that is no accident.',
  'You can count five roofs where the people who owe and the people who collect are the same people.',
  'The towers in The Heights leave their lights on. Nobody up there is home.',
];
const refuse = message => ({ ok: false, message });

export function createPlaces() {
  let seen = new Set(), looks = 0, daily = {};            // daily: the last day each place gave its special
  let moved = false;                                      // this save knows that the shops have new addresses
  const special = (id, day) => day > 0 && daily[id] !== day;
  const priceOf = ({ id, price }, day) => (!special(id, day) ? price : { noodles: 0, repair: price / 2 }[id] ?? price);
  return {
    get seen() { return [...seen]; },
    /** True once: the save is older than the new addresses, and somebody has to say so. */
    tellMoved() { const old = !moved; moved = true; return old; },
    special,
    /** What the prompt says now: { action, price }. */
    offer(id, day, { stars }) {
      const place = PLACES.find(p => p.id === id);
      if (id === 'scanner' && !stars) return { action: special(id, day) ? 'sell street news' : 'ask about the police', price: 0 };
      return { action: place.action, price: priceOf(place, day) };
    },
    serialize: () => ({ v: 1, seen: [...seen], looks, daily: { ...daily }, ...(moved ? { moved: 1 } : {}) }),
    // Unknown names are dropped: a saved file is only read, never trusted.
    restore(saved, { fresh = false } = {}) {
      moved = fresh || saved?.moved === 1;
      const list = Array.isArray(saved?.seen) ? saved.seen : [];
      seen = new Set(PLACES.map(p => p.id).filter(id => list.includes(id)));
      looks = Number.isSafeInteger(saved?.looks) && saved.looks > 0 ? saved.looks % VIEWS.length : 0;
      daily = Object.fromEntries(PLACES.map(p => [p.id, saved?.daily?.[p.id]]).filter(([, day]) => Number.isSafeInteger(day) && day > 0));
    },
    /** player: { money, health, day } and wanted are changed here. cars: the player's cars, with x, z and health. */
    use(id, { player, wanted, cars = [], at = { x: 0, z: 0 } }) {
      const place = PLACES.find(p => p.id === id);
      if (!place) return refuse('Nothing here.');
      const today = special(id, player.day), price = priceOf(place, player.day);
      const poor = player.money < price;
      let message, gave = today, pay = -price;
      if (id === 'noodles') {
        if (player.health >= 100) return refuse('You are full. Come back hungry.');
        if (poor) return refuse(`A bowl costs $${price}.`);
        player.health = Math.min(100, player.health + HEAL);
        message = `Hot noodles · ${price ? '−$' + price : 'the first bowl today is free'} · health ${Math.round(player.health)}`;
      } else if (id === 'repair') {
        const car = cars.filter(c => Math.hypot(c.x - at.x, c.z - at.z) <= CAR_REACH)
          .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
        if (!car) return refuse('Park your car by the stand, then ask again.');
        if ((car.health ?? 100) >= 100) return refuse('Your car is fine. Save your money.');
        if (poor) return refuse(`The repair costs $${price}.`);
        car.health = 100; delete car.dent;
        message = `Car repaired · −$${price}${today ? ' · half price once a day' : ''}`;
      } else if (id === 'scanner') {
        if (!wanted.stars && today) {
          pay = NEWS;
          message = `He buys street news once a day · +$${NEWS}`;
        } else {
          if (!wanted.stars) return refuse('The police band is quiet. Nobody is looking for you.');
          if (wanted.stars > 3) return refuse('Too hot. Not even I can talk three cars off you.');
          if (wanted.state === 'pursuit') return refuse('They can see you. Get out of sight first.');
          if (poor) return refuse(`A false report costs $${price}.`);
          wanted.reduce(wanted.heat - STAR_THRESHOLDS[wanted.stars - 1] + 1);
          gave = false;                                     // the news can still be sold today
          message = `False report sent · −$${price} · ${wanted.stars ? wanted.stars + (wanted.stars === 1 ? ' star' : ' stars') + ' left' : 'no stars left'}`;
        }
      } else {
        message = VIEWS[looks];
        looks = (looks + 1) % VIEWS.length;
        gave = today && player.health < 100;
        if (gave) {
          player.health = Math.min(100, player.health + REST);
          message += ` · You catch your breath: health ${Math.round(player.health)}`;
        }
      }
      player.money += pay;
      if (gave) daily = { ...daily, [id]: player.day };
      const first = !seen.has(id);
      if (first) {
        seen.add(id); player.money += TIP;
        message += seen.size === PLACES.length ? ` · All four outer districts found: +$${TIP}` : ` · First visit to ${place.area}: +$${TIP}`;
      }
      return { ok: true, message, first };
    },
  };
}
