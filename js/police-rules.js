// The numbers of the police response, in one place. Pure: `random` comes in as an argument.
import { CRIMES } from './wanted-system.js';

// By star level. sight: how far an officer on foot sees by day (m). lock: how long a sighting takes to
// count (s). foot: officers on foot at once, patrols included. run: their pace (m/s; the player walks
// 4.2 and sprints 8.5, so a sprint always gets away and a walk never does). arrest: seconds one
// officer needs. stun: what a pulse costs, how often the whole squad fires one, and the health it leaves.
// gap: m a following car keeps behind a player who drives.
export const POLICE = [null,
  { sight: 38, lock: 0.9, gap: 14, foot: 1, run: 4.8, arrest: 4, stun: null },
  { sight: 40, lock: 0.8, gap: 12, foot: 2, run: 5.4, arrest: 3.6, stun: null },
  { sight: 42, lock: 0.7, gap: 9, foot: 3, run: 5.8, arrest: 3, stun: { hp: 6, every: 3, floor: 20 } },
  { sight: 45, lock: 0.6, gap: 7, foot: 4, run: 6.2, arrest: 2.5, stun: { hp: 8, every: 2.8, floor: 5 } },
  { sight: 45, lock: 0.5, gap: 6, foot: 4, run: 6.6, arrest: 2.2, stun: { hp: 8, every: 2.4, floor: 5 } },
];
export const rulesFor = stars => POLICE[Math.max(1, Math.min(5, stars | 0))];
// m at which a man on foot knows a passing car. Played out over 200 getaways: with his full range a
// driver took 41 s to shake two stars, with none 15 s, with this 19 s.
export const CAR_SIGHT = 18;
export const NIGHT_LOSS = 0.25;                 // share of every sight range lost in full night

// Every roll is bounded, so a run differs from the last one but never turns unfair.
export const TEMPER = [0.8, 1.25];              // how quickly one officer takes notice
export const PATIENCE = [4, 7];                 // s he waits after a warning
export const REACTION = [0.35, 0.9];            // s before a seen crime counts
export const CALL = [4, 9];                     // s a witness spends on the phone
export const between = (random, lo, hi) => lo + random() * (hi - lo);

export const INCIDENT_SECONDS = 30;             // quiet time after which earlier hits are forgotten
export const CALL_FAR = 60;                     // m from the scene at which a call is worth half
export const WARNING_HEAT = 12;                 // one star

// An arrest is never silent: an officer walks up, says so, and a bar counts it down.
export const FINE = 40;                         // $ at one star, paid on the spot
export const HURT_FINE = 120;                   // $ at one star once somebody has been hurt
/** The fine on the spot: never more than half of the cash. */
export const spotFine = (money, hurt = false) => Math.min(hurt ? HURT_FINE : FINE, Math.max(0, Math.floor(money / 2) || 0));
export const ORDER_SECONDS = 2.5;               // s between "Stop" and the first hand on you
export const STUN_WARNING = 0.8;                // s a pulse charges in plain sight
export const STAR_GRACE = 6;                    // s after a new star before an arrest may start: time to read it
export const ENTER_GRACE = 4;                   // s after getting into a car
export const RESUME_CALM = 8;                   // s after Continue in which nobody close by is on to you
export const STREET = [56, 75];                 // m: how far off the cars are when a hunt is taken up again
export const SCENE_RADIUS = 20;                 // m around an alarm that they still comb
export const SCENE_SECONDS = 20;                // s the unseen clock waits, in all, while you stay inside it

/** Share of a crime's heat that counts. `hits` = earlier hits on this person in this incident. */
export function crimeScale({ type, officer = type === 'assault-officer', hits = 0 }) {
  if (type === 'death') return hits ? 0.5 : 1;
  if (type !== 'assault' && type !== 'assault-officer') return 1;
  return !hits ? 1 : officer ? 0.25 : 0.4;
}
export const callHeat = (type, scale) => (CRIMES[type] || 0) * scale * 0.5; // nobody official saw it
