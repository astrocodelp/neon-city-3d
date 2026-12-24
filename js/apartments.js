import { buildingName } from './building-names.js';
import { DEFAULT_TV_VOLUME, readTvChannel, readTvVolume, TV_CHANNELS } from './tv-channels.js';
import { readFurniture } from './furniture.js';
import { editPieces, readPieces, ORIGINAL_LAYOUT, GARDEN_LAYOUT, SWITCHBACK_LAYOUT } from './furniture-layout.js';
import { versioned } from './asset-version.js';
import { MARKERS, spotOf } from './places-plan.js';

export const STARTER_HOME = 'Player_Apartment';
export const SKYLINE_LOFT = 'Skyline_Loft';
export const GARDEN_FLAT = 'Garden_Flat';
export const SWITCHBACK_SUITE = 'Switchback_Suite';
export const LOFT_PRICE = 850;
export const MEAL_PRICE = 6;

const bed = {id: 'rest', x: -2.45, z: -2.75, label: 'Sleep 8 hours'};
const kitchen = {id: 'meal', x: 3.55, z: -1.28, label: 'Cook a meal · $' + MEAL_PRICE};
const lamp = {id: 'lights', x: -2.55, z: 2.75, label: 'Change lighting'};
const desk = {id: 'save', x: 2.12, z: 2.55, label: 'Save at the terminal'};
const at = (station, x, z) => ({...station, x, z});
const stations = [
  bed, kitchen, lamp, desk,
];
export const APARTMENTS = {
  [STARTER_HOME]: {hours: 8, heal: 40, price: 0, description: 'Starter studio',
    color: 0xffce98, layout: ORIGINAL_LAYOUT, stations},
  [SKYLINE_LOFT]: {hours: 6, heal: 60, price: LOFT_PRICE, owner: 'loft', description: 'Open-plan loft',
    color: 0x85dfe5, layout: ORIGINAL_LAYOUT, stations},
  [GARDEN_FLAT]: {hours: 7, heal: 48, price: 425, owner: 'garden', description: 'Divided bedroom and garden lounge',
    color: 0xa6dfb0, layout: GARDEN_LAYOUT,
    stations: [at(bed, -1.65, -3.04), at(kitchen, -3.63, .45), at(lamp, 3.75, 2.65), at(desk, -2.7, 2.05)]},
  [SWITCHBACK_SUITE]: {hours: 5, heal: 72, price: 1400, owner: 'switchback', description: 'L-shaped suite with two furnishing bays',
    color: 0xd6b5ff, layout: SWITCHBACK_LAYOUT,
    stations: [at(bed, -2.0, -2.93), at(kitchen, -.12, -2.94), at(lamp, -3.9, -.55), at(desk, 3.55, -.42)]},
};
for (const [file, home] of Object.entries(APARTMENTS)) {
  Object.assign(home, spotOf(file), {marker: MARKERS[file]});
  home.actions = [{...home.stations[0], label: 'Sleep ' + home.hours + ' hours'}, ...home.stations.slice(1)];
  home.deed = [{...home.stations[3], id: 'buy', label: 'Buy home · $' + home.price}];
}

export const isApartment = file => Object.hasOwn(APARTMENTS, file);
export const apartmentAssetPath = file => versioned(`assets/models/Interiors/${file}.glb`);
export const apartmentOwned = (file, homes) => isApartment(file) && (file === STARTER_HOME || homes[APARTMENTS[file].owner]);

export function readApartments(value) {
  return {
    loft: value?.loft === true,
    garden: value?.garden === true,
    switchback: value?.switchback === true,
    lights: Object.fromEntries(Object.keys(APARTMENTS).map(file => [file, value?.lights?.[file] === true])),
    pieces: Object.fromEntries(Object.entries(APARTMENTS).map(([file, home]) => [file, readPieces(value?.pieces?.[file], home.layout)])),
    mealDay: Number.isSafeInteger(value?.mealDay) && value.mealDay > 0 ? value.mealDay : 0,
    starterCool: value?.starterCool === true,
    loftCool: value?.loftCool === true,
    furniture: Object.fromEntries(Object.keys(APARTMENTS).map(file => [file, readFurniture(value?.furniture?.[file])])),
  };
}

export function saveApartmentFurniture(file, choices, homes, save) {
  if (!isApartment(file) || !apartmentOwned(file, homes)) return 'Own this home to customize it.';
  const previous = homes.furniture[file];
  homes.furniture[file] = readFurniture(choices);
  if (save()) return 'Furniture saved.';
  homes.furniture[file] = previous;
  return 'Save unavailable. Try again.';
}

export function manageApartmentPieces({file, homes, state, action, key, pose, player, save}) {
  if (!apartmentOwned(file, homes)) return {message: 'Own this home to furnish it.'};
  const pieces = homes.pieces[file];
  return editPieces({layout: APARTMENTS[file].layout, pieces, balance: state.money, action, key, pose, player,
    commit(next, change) {
      const balance = state.money;
      homes.pieces[file] = next;
      state.money += change;
      if (save()) return true;
      homes.pieces[file] = pieces;
      state.money = balance;
      return false;
    },
  });
}

function updateApartmentTv(file, id, homes, save, update) {
  if (!apartmentOwned(file, homes)) return {message: 'Own this home to use its TV.'};
  const pieces = homes.pieces[file];
  const tv = pieces.find(piece => piece.id === id && piece.type === 'tv' && piece.pose);
  if (!tv) return {message: 'Place the TV before using it.'};
  const replacement = {...tv};
  const result = update(replacement);
  homes.pieces[file] = pieces.map(piece => piece === tv ? replacement : piece);
  if (save()) return result;
  homes.pieces[file] = pieces;
  return {message: 'Save unavailable. TV settings are unchanged.'};
}

export function switchApartmentTv(file, id, homes, save, step = 0) {
  return updateApartmentTv(file, id, homes, save, tv => {
    const powered = step !== 0 || tv.powered !== true;
    const current = readTvChannel(tv.channel);
    const channel = (current + Math.sign(step) + TV_CHANNELS.length) % TV_CHANNELS.length;
    if (powered) tv.powered = true;
    else delete tv.powered;
    if (channel) tv.channel = channel;
    else delete tv.channel;
    return {powered, channel, message: powered ? 'TV on · ' + TV_CHANNELS[channel] : 'TV off'};
  });
}

export function adjustApartmentTv(file, id, homes, save, action, value) {
  return updateApartmentTv(file, id, homes, save, tv => {
    if (action === 'mute') {
      const muted = tv.muted !== true;
      if (muted) tv.muted = true;
      else delete tv.muted;
      return {volume: readTvVolume(tv.volume), muted, message: muted ? 'TV muted' : 'TV unmuted'};
    }
    const volume = readTvVolume(action === 'volume-step' ? readTvVolume(tv.volume) + value : value);
    if (volume === DEFAULT_TV_VOLUME) delete tv.volume;
    else tv.volume = volume;
    return {volume, muted: tv.muted === true, message: 'TV volume · ' + volume + '%'};
  });
}

export const apartmentCool = (file, homes) => file === STARTER_HOME ? homes.starterCool
  : file === SKYLINE_LOFT ? homes.loftCool : homes.lights[file];

export function apartmentStation(file, homes, {x, z}) {
  if (!isApartment(file)) return undefined;
  const home = APARTMENTS[file];
  const available = apartmentOwned(file, homes) ? home.actions : home.deed;
  return available.find(station => Math.hypot(station.x - x, station.z - z) < 1.27);
}

export function useApartment({file, action, homes, state, advanceTime, save, restBonus = 0}) {
  if (!isApartment(file)) return 'Apartment unavailable.';
  if (!apartmentOwned(file, homes) && action !== 'buy') return 'Tour this home or buy it at the entry desk.';
  const home = APARTMENTS[file];
  const name = buildingName(file);
  const previousHome = {...homes};
  const previousPlayer = {...state};
  let message;
  switch (action) {
    case 'buy':
      if (apartmentOwned(file, homes)) return 'You already own ' + name + '.';
      if (state.money < home.price) return name + ' costs $' + home.price + '.';
      state.money -= home.price;
      homes[home.owner] = true;
      message = name + ' is now yours.';
      break;
    case 'meal': {
      if (homes.mealDay === state.day) return 'You already cooked today.';
      if (state.health >= 100) return 'You are already at full health.';
      if (state.money < MEAL_PRICE) return 'Cooking costs $' + MEAL_PRICE + '.';
      const health = Math.min(18, 100 - state.health);
      state.money -= MEAL_PRICE;
      state.health += health;
      homes.mealDay = state.day;
      advanceTime(30);
      message = 'Meal cooked · +' + Math.round(health) + ' health · 30 minutes';
      break;
    }
    case 'rest': {
      const {hours, heal} = home;
      const health = Math.min(heal + restBonus, 100 - state.health);
      state.health += health;
      advanceTime(hours * 60);
      message = 'Rested ' + hours + ' hours · +' + Math.round(health) + ' health';
      break;
    }
    case 'lights': {
      const cool = !apartmentCool(file, homes);
      if (file === STARTER_HOME) homes.starterCool = cool;
      else if (file === SKYLINE_LOFT) homes.loftCool = cool;
      else homes.lights = {...homes.lights, [file]: cool};
      message = cool ? 'Cool lighting' : 'Warm lighting';
      break;
    }
    case 'save':
      message = 'Progress saved.';
      break;
    default:
      return 'Walk up to an apartment station.';
  }
  if (save()) return message;
  Object.assign(homes, previousHome);
  Object.assign(state, previousPlayer);
  return 'Save unavailable. Try again.';
}
