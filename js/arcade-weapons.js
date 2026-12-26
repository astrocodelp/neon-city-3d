// Bought at the armory or found in the city (js/gun-pickups.js). Names and ids are invented: ids end up in saves.
// melee: swung, not fired. No charge, no reload, a wider reach to the sides, and nobody hears a shot.
// mag: rounds before a reload (8 when absent). auto: keeps firing while the trigger is held.
// sound: which recording a shot plays; tone: its play rate.
export const SWING = .55; // radians to either side of the aim; a shot has .16
export const WEAPONS = {
  pulse: {label: 'Pulse sidearm', price: 0, range: 32, damage: 34, cooldown: .32, color: 0x43efff},
  nova: {label: 'Nova machine pistol', price: 180, range: 24, damage: 14, cooldown: .12, color: 0xff428c, mag: 24, auto: true, tone: 1.15},
  dusk: {label: 'Dusk pump shotgun', price: 285, range: 17, damage: 74, cooldown: .75, color: 0xffba68, mag: 6, sound: 'boom', tone: 1.25},
  ion: {label: 'Ion marksman rifle', price: 410, range: 47, damage: 42, cooldown: .48, color: 0xa9a1ff, mag: 12, sound: 'rifle', tone: .85},
  bat: {label: 'Baseball bat', price: 90, range: 3.2, damage: 30, cooldown: .75, color: 0xffa05c, melee: true},
  pipe: {label: 'Steel pipe', price: 125, range: 2.8, damage: 38, cooldown: .9, color: 0x7de3c8, melee: true},
  brass: {label: 'Brass knuckles', price: 160, range: 2.1, damage: 24, cooldown: .42, color: 0xffd45e, melee: true},
  courier: {label: 'Courier sidearm', price: 260, range: 34, damage: 30, cooldown: .3, color: 0x8dff9e, tone: 1.18},
  breaker: {label: 'Breaker carbine', price: 520, range: 42, damage: 16, cooldown: .14, color: 0xff7d4d, mag: 30, auto: true, sound: 'rifle', tone: 1.05},
  longshot: {label: 'Longshot rifle', price: 780, range: 70, damage: 88, cooldown: 1.2, color: 0x6fb8ff, mag: 5, sound: 'boom'},
  marshal: {label: 'Marshal revolver', price: 340, range: 36, damage: 64, cooldown: .62, color: 0xffd08a, mag: 6, tone: .74},
  bulwark: {label: 'Bulwark machine gun', price: 1200, range: 48, damage: 13, cooldown: .11, color: 0xc8d08a, mag: 60, auto: true, sound: 'rifle', tone: .9},
};
export const magazine = id => WEAPONS[id].mag ?? 8;
// An earlier build named three of them after real makes. Whoever bought one there keeps it.
export const RENAMED = Object.freeze({glock: 'courier', ak: 'breaker', sniper: 'longshot'});
