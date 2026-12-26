// Bought at the armory, never found lying about. Names and ids are invented: ids end up in saves.
// melee: swung, not fired. No charge, no reload, a wider reach to the sides, and nobody hears a shot.
// auto: keeps firing while the trigger is held. The sound of each gun is in js/gunshot.js.
export const SWING = .55; // radians to either side of the aim; a shot has .16
export const WEAPONS = {
  pulse: {label: 'Pulse sidearm', price: 0, range: 32, damage: 34, cooldown: .32, color: 0x43efff},
  nova: {label: 'Nova repeater', price: 180, range: 24, damage: 24, cooldown: .20, color: 0xff428c, auto: true},
  dusk: {label: 'Dusk scatter', price: 285, range: 17, damage: 52, cooldown: .53, color: 0xffba68},
  ion: {label: 'Ion lancer', price: 410, range: 47, damage: 42, cooldown: .48, color: 0xa9a1ff},
  bat: {label: 'Baseball bat', price: 90, range: 3.2, damage: 30, cooldown: .75, color: 0xffa05c, melee: true},
  pipe: {label: 'Steel pipe', price: 125, range: 2.8, damage: 38, cooldown: .9, color: 0x7de3c8, melee: true},
  brass: {label: 'Brass knuckles', price: 160, range: 2.1, damage: 24, cooldown: .42, color: 0xffd45e, melee: true},
  courier: {label: 'Courier sidearm', price: 260, range: 34, damage: 30, cooldown: .3, color: 0x8dff9e},
  breaker: {label: 'Breaker carbine', price: 520, range: 42, damage: 16, cooldown: .14, color: 0xff7d4d, auto: true},
  longshot: {label: 'Longshot rifle', price: 780, range: 70, damage: 88, cooldown: 1.2, color: 0x6fb8ff},
};
// An earlier build named three of them after real makes. Whoever bought one there keeps it.
export const RENAMED = Object.freeze({glock: 'courier', ak: 'breaker', sniper: 'longshot'});
