import { RENAMED, WEAPONS } from './arcade-weapons.js';
import { buildingName } from './building-names.js';
import { DELIVERY, FRONTS, MARKERS, spotOf } from './places-plan.js';

export const MARKET = 'Daybreak_Market';
export const SUNBURST = 'Sunburst_Market';
export const SALON = 'Prism_Strand_Salon';
export const BARBER = 'Ironcomb_Barber';
export const ARMORY = 'Ionworks_Armory';
export const DEALER = 'Meridian_Motors';

export const SHOPS = {
  [MARKET]: {counter: {x: 2.5, z: -.95}, action: 'Browse market'},
  // clerk: behind the counter. A shop that can be held up has that place in js/street/holdup.js.
  [SUNBURST]: {counter: {x: 2.5, z: -.95}, clerk: {x: 2.5, z: -3.25}, action: 'Browse market'},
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
};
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
export const shopName = buildingName;

const current = id => (typeof id === 'string' && Object.hasOwn(RENAMED, id) ? RENAMED[id] : id);
const list = value => (Array.isArray(value) ? value.map(current) : []);
export function readCommerce(value) {
  const owned = list(value?.equipment), selected = current(value?.selected);
  return {
    bag: Object.fromEntries(Object.keys(SUPPLIES).map(id => {
      const count = value?.bag?.[id];
      return [id, Number.isInteger(count) ? Math.max(0, Math.min(BAG_LIMIT, count)) : 0];
    })),
    hair: Object.hasOwn(HAIR, value?.hair) ? value.hair : 'crop',
    beard: Object.hasOwn(BEARDS, value?.beard) ? value.beard : 'shave',
    equipment: Object.keys(EQUIPMENT).filter(id => id === 'pulse' || owned.includes(id)),
    selected: Object.hasOwn(EQUIPMENT, selected) && owned.includes(selected) ? selected : 'pulse',
    order: [...new Set([...list(value?.order).filter(id => INVENTORY_SLOTS.includes(id)), ...INVENTORY_SLOTS])],
    garage: Object.keys(DEALERSHIP).filter(id => Array.isArray(value?.garage) && value.garage.includes(id)),
  };
}

export function transact({kind, id, commerce, player, save}) {
  const catalog = {supply: SUPPLIES, hair: HAIR, beard: BEARDS, vehicle: DEALERSHIP, equipment: EQUIPMENT, consume: SUPPLIES}[kind];
  if (!catalog || !Object.hasOwn(catalog, id)) return {message: 'Choose an available item or service.'};
  const item = catalog[id];
  if (kind === 'supply' && commerce.bag[id] >= BAG_LIMIT) return {message: 'Your bag is full for this item.'};
  if (kind === 'equipment' && commerce.equipment.includes(id)) return {message: 'You already own this equipment.'};
  if (kind === 'vehicle' && commerce.garage.includes(id)) return {message: 'You already own this vehicle.'};
  if ((kind === 'hair' || kind === 'beard') && commerce[kind] === id) return {message: 'You already have this style.'};
  if (kind === 'consume' && !commerce.bag[id]) return {message: 'You do not have this item.'};
  if (kind === 'consume' && player.health >= 100) return {message: 'You are already at full health.'};
  if (kind !== 'consume' && player.money < item.price) return {message: 'You need $' + item.price + ' in-game cash.'};

  const previous = {...commerce};
  const {money, health} = player;
  if (kind === 'supply' || kind === 'consume') {
    commerce.bag = {...commerce.bag, [id]: commerce.bag[id] + (kind === 'consume' ? -1 : 1)};
  }
  if (kind === 'equipment') commerce.equipment = [...commerce.equipment, id];
  if (kind === 'vehicle') commerce.garage = [...commerce.garage, id];
  if (kind === 'hair' || kind === 'beard') commerce[kind] = id;
  if (kind === 'consume') player.health = Math.min(100, player.health + item.healing);
  else player.money -= item.price;

  if (!save()) {
    Object.assign(commerce, previous);
    Object.assign(player, {money, health});
    return {message: 'Save unavailable. Nothing was charged or used.'};
  }
  const message = kind === 'consume' ? item.name + ' used · +' + Math.round(player.health - health) + ' health'
    : kind === 'vehicle' ? item.name + ' purchased. Collect it ' + (item.collect ?? 'at the kerb outside') + '.'
    : kind === 'equipment' ? item.name + ' added to equipment slots.'
    : kind === 'supply' ? item.name + ' added to your bag.' : item.name + ' applied.';
  return {ok: true, message};
}
