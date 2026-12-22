// The numbers of the police response, in one place. Pure: `random` comes in as an argument.
import { CRIMES } from './wanted-system.js';

// By star level: how far an officer on foot sees by day (m) and how long a sighting takes to count (s).
export const POLICE = [null,
  { sight: 38, lock: 0.9 }, { sight: 40, lock: 0.8 }, { sight: 42, lock: 0.7 }, { sight: 45, lock: 0.6 }, { sight: 45, lock: 0.5 },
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

// An arrest is never silent: the notice counts it down and moving away stops it.
export const ARREST_SECONDS = 3.5;
export const STAR_GRACE = 6;                    // s after a new star before an arrest may start: time to read it
export const ENTER_GRACE = 4;                   // s after getting into a car
export const SURRENDER_RANGE = 8;               // m: an officer on foot takes someone who stands or sits still, gun away
export const REACH_DIST = 12;                   // m a crew walks up from a cruiser that has parked short of you
export const REACH_AFTER = 3;                   // s it has to stand there first
export const SCENE_RADIUS = 20;                 // m around an alarm that they still comb
export const SCENE_SECONDS = 20;                // s the unseen clock waits, in all, while you stay inside it

/** Share of a crime's heat that counts. `hits` = earlier hits on this person in this incident. */
export function crimeScale({ type, officer = type === 'assault-officer', hits = 0 }) {
  if (type === 'death') return hits ? 0.5 : 1;
  if (type !== 'assault' && type !== 'assault-officer') return 1;
  return !hits ? 1 : officer ? 0.25 : 0.4;
}
export const callHeat = (type, scale) => (CRIMES[type] || 0) * scale * 0.5; // nobody official saw it
