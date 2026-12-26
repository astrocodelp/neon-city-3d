import { RENAMED, WEAPONS } from './arcade-weapons.js';
import { buildingName } from './building-names.js';
import { DELIVERY, FRONTS, MARKERS, spotOf } from './places-plan.js';

export const MARKET = 'Daybreak_Market';
export const SUNBURST = 'Sunburst_Market';
export const SALON = 'Prism_Strand_Salon';
export const BARBER = 'Ironcomb_Barber';
export const ARMORY = 'Ionworks_Armory';
export const DEALER = 'Meridian_Motors';

// Where the clerk stands behind the counter is in js/street/holdup.js, with the hold-up of each shop.
export const SHOPS = {
  [MARKET]: {counter: {x: 2.5, z: -.95}, action: 'Browse market'},
  [SUNBURST]: {counter: {x: 2.5, z: -.95}, action: 'Browse market'},
  [SALON]: {counter: {x: .1, z: -1.65}, action: 'Choose a hairstyle'},
  [BARBER]: {counter: {x: .1, z: -1.65}, action: 'Choose facial hair'},
  [ARMORY]: {counter: {x: .1, z: -1.65}, action: 'Browse arcade equipment'},
  [DEALER]: {counter: {x: 0, z: 1.6}, action: 'Browse vehicles'},
};
for (const [file, shop] of Object.entries(SHOPS)) {
  Object.assign(shop, spotOf(file), {color: FRONTS[file].color, marker: MARKERS[file], station: {id: 'shop', label: shop.action}});
}
export const isShop = file => Object.hasOwn(SHOPS, file);
export const shopStation = (file, {x, z}) => {
  if (!isShop(file)) return undefined;
  const shop = SHOPS[file];
  if (Math.hypot(x - shop.counter.x, z - shop.counter.z) < 1.8) return shop.station;
};

export const SUPPLIES = {
  water: {name: 'Mineral water', price: 4, healing: 8},
  meal: {name: 'Rice bowl', price: 14, healing: 22},
  kit: {name: 'First-aid kit', price: 36, healing: 45},
  shot: {name: 'Adrenaline injection', healing: 25, limit: 3, immunity: true}, // found in the city, never sold (js/injections.js)
};
/** What the markets sell. */
export const GROCERIES = Object.fromEntries(Object.entries(SUPPLIES).filter(([, item]) => item.price));
export const HAIR = {
  crop: {name: 'Clean Crop', price: 22},
  sweep: {name: 'Copper Sweep', price: 34},
  curls: {name: 'Midnight Curls', price: 38},
  braids: {name: 'Indigo Braids', price: 45},
};
export const BEARDS = {
  shave: {name: 'Clean Shave', price: 12},
  stubble: {name: 'Close Stubble', price: 18},
  goatee: {name: 'Sculpted Goatee', price: 25},
  beard: {name: 'Full Beard', price: 30},
};
export const DEALERSHIP = {
  city: {name: 'Meridian City', model: 'NormalCar1', price: 320, ...DELIVERY.city, speed: 24,
    description: 'Sensible daily driver'},
  ridge: {name: 'Meridian Ridge', model: 'SUV', price: 750, ...DELIVERY.ridge, speed: 26,
    description: 'Utility SUV'},
  vector: {name: 'Meridian Vector', model: 'SportsCar', price: 1450, ...DELIVERY.vector, speed: 32,
    description: 'High-speed coupe'},
  dart: {name: 'Meridian Dart', model: 'Compact', price: 240, ...DELIVERY.dart, speed: 23,
    description: 'Small and easy to park'},
  volt: {name: 'Meridian Volt', model: 'Bike', price: 900, ...DELIVERY.volt, speed: 31,
    description: 'Fast motorcycle, little protection'},
  hauler: {name: 'Meridian Hauler', model: 'BoxTruck', price: 1100, ...DELIVERY.hauler, speed: 19,
    description: 'Slow, heavy, hard to stop', collect: 'at the kerb round the corner'},
};
export const EQUIPMENT = Object.fromEntries(Object.entries(WEAPONS).map(([id, weapon]) =>
  [id, {...weapon, name: weapon.label}]));
export const INVENTORY_SLOTS = [...Object.keys(SUPPLIES), ...Object.keys(EQUIPMENT)];
export const BAG_LIMIT = 8;
export const CARRY_LIMIT = 3; // weapons on you; the others you own wait at the armory
export const shopName = buildingName;

const current = id => (typeof id === 'string' && Object.hasOwn(RENAMED, id) ? RENAMED[id] : id);
/** Takes an owned weapon along. Hands full: it takes the place of the one in use, whose id is returned. */
export function carry(commerce, id) {
  if (commerce.carried.includes(id)) return null;
  if (commerce.carried.length < CARRY_LIMIT) { commerce.carried = [...commerce.carried, id]; return null; }
  const left = commerce.selected;
  commerce.carried = commerce.carried.map(w => (w === left ? id : w));
  commerce.selected = id;
  return left;
}
/** A finished heist pays with a gun never owned. It comes along if a hand is free, else it waits at the armory.
 *  -> { id, carried }, or null when every one is owned. */
export function awardWeapon(commerce, random = Math.random) {
  const open = Object.keys(WEAPONS).filter(id => !commerce.equipment.includes(id));
  if (!open.length) return null;
  const id = open[Math.floor(random() * open.length)], room = commerce.carried.length < CARRY_LIMIT;
  commerce.equipment = Object.keys(WEAPONS).filter(w => w === id || commerce.equipment.includes(w));
  if (room) commerce.carried = [...commerce.carried, id];
  return { id, carried: room };
}
/** The carried weapon after (or before) the one in use. */
export const nextCarried = ({ carried, selected }, step = 1) => carried[(carried.indexOf(selected) + (step < 0 ? -1 : 1) + carried.length) % carried.length];
const list = value => (Array.isArray(value) ? value.map(current) : []);
export function readCommerce(value) {
  const owned = list(value?.equipment), chosen = current(value?.selected);
  const equipment = Object.keys(EQUIPMENT).filter(id => id === 'pulse' || owned.includes(id));
  const selected = equipment.includes(chosen) ? chosen : 'pulse';
  // A save from before the limit has no list: the one in use and the first others come along.
  const carried = [...new Set(Array.isArray(value?.carried) ? list(value.carried) : [selected, ...equipment])].filter(id => equipment.includes(id)).slice(0, CARRY_LIMIT);
  if (!carried.includes(selected)) carried.splice(CARRY_LIMIT - 1, 1, selected);
  return {
    bag: Object.fromEntries(Object.keys(SUPPLIES).map(id => {
      const count = value?.bag?.[id];
      return [id, Number.isInteger(count) ? Math.max(0, Math.min(SUPPLIES[id].limit ?? BAG_LIMIT, count)) : 0];
    })),
    hair: Object.hasOwn(HAIR, value?.hair) ? value.hair : 'crop',
    beard: Object.hasOwn(BEARDS, value?.beard) ? value.beard : 'shave',
    equipment, selected, carried,
    order: [...new Set([...list(value?.order).filter(id => INVENTORY_SLOTS.includes(id)), ...INVENTORY_SLOTS])],
    garage: Object.keys(DEALERSHIP).filter(id => Array.isArray(value?.garage) && value.garage.includes(id)),
  };
}

export function transact({kind, id, commerce, player, save}) {
  const catalog = {supply: GROCERIES, hair: HAIR, beard: BEARDS, vehicle: DEALERSHIP, equipment: EQUIPMENT, consume: SUPPLIES}[kind];
  if (!catalog || !Object.hasOwn(catalog, id)) return {message: 'Choose an available item or service.'};
  const item = catalog[id];
  if (kind === 'supply' && commerce.bag[id] >= BAG_LIMIT) return {message: 'Your bag is full for this item.'};
  if (kind === 'equipment' && commerce.carried.includes(id)) return {message: 'You already own this equipment.'};
  const kept = kind === 'equipment' && commerce.equipment.includes(id); // yours, waiting at the armory
  if (kind === 'vehicle' && commerce.garage.includes(id)) return {message: 'You already own this vehicle.'};
  if ((kind === 'hair' || kind === 'beard') && commerce[kind] === id) return {message: 'You already have this style.'};
  if (kind === 'consume' && !commerce.bag[id]) return {message: 'You do not have this item.'};
  if (kind === 'consume' && player.health >= 100 && !item.immunity) return {message: 'You are already at full health.'};
  if (kind !== 'consume' && !kept && player.money < item.price) return {message: 'You need $' + item.price + ' in-game cash.'};

  const previous = {...commerce};
  const {money, health} = player;
  let left = null;
  if (kind === 'supply' || kind === 'consume') {
    commerce.bag = {...commerce.bag, [id]: commerce.bag[id] + (kind === 'consume' ? -1 : 1)};
  }
  if (kind === 'equipment') {
    if (!kept) commerce.equipment = [...commerce.equipment, id];
    left = carry(commerce, id);
  }
  if (kind === 'vehicle') commerce.garage = [...commerce.garage, id];
  if (kind === 'hair' || kind === 'beard') commerce[kind] = id;
  if (kind === 'consume') player.health = Math.min(100, player.health + item.healing);
  else if (!kept) player.money -= item.price;

  if (!save()) {
    Object.assign(commerce, previous);
    Object.assign(player, {money, health});
    return {message: 'Save unavailable. Nothing was charged or used.'};
  }
  const message = kind === 'consume' ? item.name + ' used · +' + Math.round(player.health - health) + ' health' + (item.immunity ? ' · nothing hurts you for 30 seconds' : '')
    : kind === 'vehicle' ? item.name + ' purchased. Collect it ' + (item.collect ?? 'at the kerb outside') + '.'
    : kind === 'equipment' ? item.name + (left ? ' taken. Your ' + EQUIPMENT[left].name + ' stays here.' : ' added to equipment slots.')
    : kind === 'supply' ? item.name + ' added to your bag.' : item.name + ' applied.';
  return {ok: true, message};
}
