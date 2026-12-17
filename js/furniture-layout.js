import { DEFAULT_TV_VOLUME, readTvChannel, readTvVolume } from './tv-channels.js';

export const ORIGINAL_LAYOUT = {
  width: 5.56, depth: 4.56,
  zones: [[-2.05, -1.0, -2.5, 1.35], [1.0, 2.9, -2.5, 1.35]],
  fixtures: [
    ['Bed', -4.27, -2.77, 1.92, 2.67], ['Kitchen', 4.92, -1.28, .98, 3.35],
    ['Sofa', -3.86, .16, 1.92, 1.16], ['Lamp', -4.68, 2.83, 1.16, 2.02],
    ['Terminal', 3.75, 2.57, 1.22, 1.38],
  ],
};

export const GARDEN_LAYOUT = {
  width: 5.56, depth: 4.56,
  zones: [[1.25, 4.75, -2.15, 1.35]],
  fixtures: [
    ['Divider', -3.15, -1.28, 4.8, .18], ['Bed', -3.47, -3.15, 2.1, 2.3],
    ['Kitchen', -4.89, .45, 1.01, 2.4], ['Lamp', 4.96, 2.65, .75, 1.0],
    ['Terminal', -2.7, 3.38, 1.55, .82],
  ],
};

export const SWITCHBACK_LAYOUT = {
  width: 5.56, depth: 4.56,
  zones: [[-4.85, -1.3, .9, 3.15], [1.3, 4.85, .9, 3.15]],
  voids: [[1.55, 5.56, -4.56, -1.1]],
  fixtures: [
    ['Wing wall', 1.55, -2.85, .16, 3.5], ['Wing wall', 3.6, -1.1, 4.1, .16],
    ['Bed', -3.54, -2.98, 1.94, 2.58], ['Kitchen', -.12, -4.12, 2.3, .8],
    ['Lamp', -5.11, -.55, .64, .7], ['Terminal', 4.9, -.42, .9, .9],
  ],
};

export const CATALOG = {
  chair: {name: 'Club chair', price: 95, width: .92, depth: .92},
  table: {name: 'Coffee table', price: 75, width: 1.35, depth: .62},
  shelf: {name: 'Bookshelf', price: 110, width: 1.2, depth: .38},
  ottoman: {name: 'Ottoman', price: 45, width: .64, depth: .64},
  bed: {name: 'Platform bed', price: 190, width: 1.45, depth: 2.07},
  sofa: {name: 'Two-seat sofa', price: 165, width: 1.65, depth: .83},
  tv: {name: 'TV and console', price: 140, width: 1.28, depth: .46},
};

const LIMIT = 16;
const SNAP = .25;
export const snapFurniture = number => Math.round(number / SNAP) * SNAP;

export function furnitureFootprint(type, {x, z, turn}, margin = 0) {
  const item = CATALOG[type];
  const hx = (turn % 2 ? item.depth : item.width) / 2 + margin;
  const hz = (turn % 2 ? item.width : item.depth) / 2 + margin;
  return {minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz};
}

const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

export function placementError(layout, items, item, pose, player) {
  if (!Number.isFinite(pose?.x) || !Number.isFinite(pose?.z) ||
      !Number.isInteger(pose.turn) || pose.turn < 0 || pose.turn > 3) return 'Choose a position and angle.';
  const box = furnitureFootprint(item.type, pose, .06);
  if (!layout.zones.some(([left, right, back, front]) =>
    box.minX >= left && box.maxX <= right && box.minZ >= back && box.maxZ <= front)) {
    return 'Keep the whole piece inside a highlighted furnishing area.';
  }
  if (items.some(other => other.id !== item.id && other.pose &&
    overlaps(box, furnitureFootprint(other.type, other.pose, .06)))) return 'That piece overlaps other furniture.';
  if (player) {
    const clearance = furnitureFootprint(item.type, pose, .32);
    if (player.x >= clearance.minX && player.x <= clearance.maxX &&
        player.z >= clearance.minZ && player.z <= clearance.maxZ) return 'Step away from that spot before placing furniture.';
  }
  return '';
}

export function initialFurniturePose(layout, pieces, item) {
  for (const [left, right, back, front] of layout.zones) {
    const center = {x: snapFurniture((left + right) / 2), z: snapFurniture((back + front) / 2)};
    let closest = null, distance = Infinity;
    for (const turn of [0, 1]) {
      for (let x = Math.ceil(left / SNAP) * SNAP; x < right; x += SNAP) {
        for (let z = Math.ceil(back / SNAP) * SNAP; z < front; z += SNAP) {
          const candidate = {x, z, turn};
          const away = (x - center.x) ** 2 + (z - center.z) ** 2;
          if (away >= distance || placementError(layout, pieces, item, candidate)) continue;
          closest = candidate;
          distance = away;
        }
      }
    }
    if (closest) return closest;
  }
  return null;
}

export function readPieces(value, layout) {
  if (!Array.isArray(value)) return [];
  const pieces = [];
  for (const entry of value.slice(0, LIMIT)) {
    if (!entry || !Number.isSafeInteger(entry.id) || entry.id < 1 || entry.id >= Number.MAX_SAFE_INTEGER ||
        !Object.hasOwn(CATALOG, entry.type) || pieces.some(piece => piece.id === entry.id)) continue;
    const {x, z, turn} = entry.pose || {};
    const piece = {id: entry.id, type: entry.type, pose: null};
    const channel = entry.type === 'tv' ? readTvChannel(entry.channel) : 0;
    if (channel) piece.channel = channel;
    if (piece.type === 'tv') {
      const volume = readTvVolume(entry.volume);
      if (volume !== DEFAULT_TV_VOLUME) piece.volume = volume;
      if (entry.muted === true) piece.muted = true;
    }
    if (Number.isFinite(x) && Number.isFinite(z)) {
      const pose = {x: snapFurniture(x), z: snapFurniture(z), turn};
      if (!placementError(layout, pieces, piece, pose)) {
        piece.pose = pose;
        if (piece.type === 'tv' && entry.powered === true) piece.powered = true;
      }
    }
    pieces.push(piece);
  }
  return pieces;
}

export function editPieces({layout, pieces, balance, action, key, pose, player, commit}) {
  if (action === 'buy') {
    if (!Object.hasOwn(CATALOG, key)) return {message: 'Choose a piece from the catalog.'};
    const {name, price} = CATALOG[key];
    if (balance < price) return {message: name + ' costs $' + price + '.'};
    if (pieces.length >= LIMIT) return {message: 'This property has reached its furniture limit.'};
    const id = Math.max(0, ...pieces.map(piece => piece.id)) + 1;
    return commit([...pieces, {id, type: key, pose: null}], -price)
      ? {message: name + ' purchased. Choose where to place it.', id}
      : {message: 'Save unavailable. No money was spent.'};
  }
  const item = pieces.find(piece => piece.id === key);
  if (!item) return {message: 'Select a piece you own.'};
  let next = null;
  if (action === 'place') {
    const x = Number.isFinite(pose?.x) ? snapFurniture(pose.x) : NaN;
    const z = Number.isFinite(pose?.z) ? snapFurniture(pose.z) : NaN;
    next = {x, z, turn: pose?.turn};
    const problem = placementError(layout, pieces, item, next, player);
    if (problem) return {message: problem};
  } else if (action !== 'store') {
    return {message: 'Choose a furniture action.'};
  }
  const replacement = {...item, pose: next};
  if (!next) delete replacement.powered;
  return commit(pieces.map(piece => piece === item ? replacement : piece), 0)
    ? {message: next ? 'Furniture placement saved.' : 'Furniture moved to storage.', id: item.id}
    : {message: 'Save unavailable. Layout unchanged.'};
}
