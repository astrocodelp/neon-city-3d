// The three places that sell a service and no goods: the second bank, the gym and The Pit. Pure rules, saved as `services`.
// They are not in SHOPS: the shop window would open without anything in it.
import { FRONTS } from './places-plan.js';

export const BANK = 'Meridian_Bank', GYM = 'Neon_Gym', PIT = 'Underground_Fight_Club';
// counter: where you stand. clerk: where the worker stands, behind the desk at z `desk`.
export const SERVICES = {
  [BANK]: { counter: { x: 3.1, z: .05 }, desk: -.72, clerk: { x: 3.1, z: -2 }, action: 'Check balance' },
  [GYM]: { counter: { x: 0, z: -2.4 }, desk: -3.35, clerk: { x: 0, z: -4.15 }, action: 'Train · $20' },
  [PIT]: { counter: { x: 0, z: -2.4 }, desk: -3.35, clerk: { x: 0, z: -4.15 }, action: 'Fight one bout · $25' },
};
for (const [file, service] of Object.entries(SERVICES)) {
  service.color = FRONTS[file].color;
  service.station = { id: 'service', label: service.action };
}
// The ring of The Pit: its middle, half its width, how high the canvas is, and where the two corners stand in a bout.
export const RING = { x: -2.75, z: .7, half: 2.3, deck: .75, boxer: { x: -2.75, z: -.15 }, you: { x: -2.75, z: 1.4 } };
export const isService = file => Object.hasOwn(SERVICES, file);
export const isBank = file => file === 'Neon_Bank' || file === BANK;
export function serviceStation(file, { x, z }) {
  if (!isService(file)) return undefined;
  const { counter, station } = SERVICES[file];
  return Math.hypot(x - counter.x, z - counter.z) < 1.8 ? station : undefined;
}

export const TRAINING = { price: 20, health: 15 };
export const BOUT = { stake: 25, prize: 60, hurt: 10, floor: 20, band: .22, sweeps: [1.4, 1.2, 1.0], need: 2, wait: 7 };
const say = (message, more = {}) => ({ message, ...more });

/** One session and one bout a game day, so neither is an income: a won bout leaves $35. */
export function createServices(rand = Math.random) {
  let trained = 0, fought = 0, bout = null;                // the last game day each was used
  const at = now => {                                      // the marker runs to the end of the bar and back
    const t = (now - bout.since) / BOUT.sweeps[bout.round] % 2;
    return t < 1 ? t : 2 - t;
  };
  function next(now) { bout.since = now; bout.band = .2 + rand() * (.8 - BOUT.band - .2); }
  return {
    /** null, or what the bar shows: { round, hits, at, from, to }, each place from 0 to 1. */
    view: now => bout && { round: bout.round + 1, hits: bout.hits, at: at(now), from: bout.band, to: bout.band + BOUT.band },
    /** player: { money, health, day }, changed here. -> { message, paid } */
    train(player) {
      if (trained === player.day) return say('You are done for today. Muscles grow while you sleep.');
      if (player.health >= 100) return say('You are in top shape already. Come back tired.');
      if (player.money < TRAINING.price) return say(`One hour costs $${TRAINING.price}.`);
      trained = player.day;
      player.money -= TRAINING.price;
      const before = player.health;
      player.health = Math.min(100, before + TRAINING.health);
      return say(`Good hour · −$${TRAINING.price} · +${Math.round(player.health - before)} health`, { paid: true });
    },
    /** Nobody can stand in the ring for ever: a round without a strike is lost after `wait` seconds. */
    tick(player, now) { return bout && now - bout.since > BOUT.wait ? this.fight(player, now) : null; },
    /** Starts the bout, or throws the punch of this round. -> { message, paid, over, act } */
    fight(player, now) {
      if (bout) {
        const spot = at(now), late = now - bout.since > BOUT.wait, hit = !late && spot >= bout.band && spot <= bout.band + BOUT.band;
        const word = hit ? 'Clean hit' : late ? 'Too slow' : 'Missed', act = hit ? 'hit' : 'miss';
        bout.hits += hit;
        if (++bout.round < BOUT.sweeps.length) { next(now); return say(`${word} · round ${bout.round + 1} of ${BOUT.sweeps.length}`, { act }); }
        const won = bout.hits >= BOUT.need;
        bout = null;
        if (won) player.money += BOUT.prize;
        else if (player.health > BOUT.floor) player.health = Math.max(BOUT.floor, player.health - BOUT.hurt);
        return say(won ? `${word} · You win $${BOUT.prize}` : `${word} · You lost this one. Rest, and come back tomorrow.`, { paid: true, over: true, act: won ? 'won' : 'lost' });
      }
      if (fought === player.day) return say('One bout a day. House rule.');
      if (player.health <= BOUT.floor) return say('Not in that state. Eat something first.');
      if (player.money < BOUT.stake) return say(`The stake is $${BOUT.stake}.`);
      fought = player.day;
      player.money -= BOUT.stake;
      bout = { round: 0, hits: 0, since: now, band: 0 };
      next(now);
      return say('Round 1 of 3 · strike when the marker is in the bright part', { paid: true, act: 'start' });
    },
    /** Walking out ends it: the stake is gone, nothing else happens. */
    leave() { bout = null; },
    serialize: () => ({ v: 1, trained, fought }),
    restore(saved) {
      const day = n => (Number.isSafeInteger(n) && n > 0 ? n : 0);
      trained = day(saved?.trained); fought = day(saved?.fought); bout = null;
    },
  };
}
