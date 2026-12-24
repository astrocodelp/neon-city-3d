// Draws the city plan on a 2D canvas: minimap, phone map and full map all use these. No DOM.
// T(x, z) -> [px, py] turns metres into pixels, T.scale is pixels per metre. Each function returns
// how many marks it drew, so a legend can leave out what is not in view.
import { streets, phase, AREAS, LANDMARKS, SPACING } from './city-layout.js';
import { QUAY } from './harbor-plan.js';
import { BAYS, COURT, DECK, LAKE, LAKE_PATH, LOT_ENTRANCES, LOTS, PARK, WALK, parkOpen } from './park-plan.js';

// Where the water starts on the sea side: the beach wall, then the quay east of x = 77.6, and past
// x = 258.5 the harbour beside the port, up to where the port ends in the north.
const SHORE_Z = 220.5, QUAY_X = 77.6, QUAY_Z = 258.5, PORT_X = 258.5, PORT_Z = 134;
const PIER = { x0: -60, x1: -52, z0: 220, z1: 282 };

// Is the box between two map points at least partly on the canvas?
function inView(ctx, [ax, ay], [bx, by], pad = 0) {
  const { width, height } = ctx.canvas;
  return Math.max(ax, bx) >= -pad && Math.min(ax, bx) <= width + pad && Math.max(ay, by) >= -pad && Math.min(ay, by) <= height + pad;
}

export function drawStreets(ctx, T, { color = '#49637b', width = 3 } = {}) {
  // On the core map the asphalt goes on for half a block past the last junction. Later the ring ends
  // in corners, and half a line width closes them.
  const past = phase() === 0 ? SPACING / 2 : width / 2 / T.scale;
  let drawn = 0;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (const { axis, at, from, to } of streets()) {
    const a = axis === 'z' ? T(at, from - past) : T(from - past, at), b = axis === 'z' ? T(at, to + past) : T(to + past, at);
    if (!inView(ctx, a, b, width)) continue;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    drawn++;
  }
  return drawn;
}

/** District names outside the core. A name waits until the map is large enough to hold it. */
export function drawAreas(ctx, T, { color = '#7f94ad', font = '11px system-ui' } = {}) {
  let drawn = 0;
  ctx.save();
  ctx.fillStyle = color; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const { name, x0, x1, z0, z1 } of AREAS) {
    if (!inView(ctx, T(x0, z0), T(x1, z1)) || ctx.measureText(name).width > (x1 - x0) * T.scale) continue;
    const [x, y] = T((x0 + x1) / 2, (z0 + z1) / 2);
    // a landmark badge in the middle of its district would cover the name
    const badge = LANDMARKS.some(l => { const [lx, ly] = T(l.x, l.z); return Math.abs(lx - x) < 30 && Math.abs(ly - y) < 14; });
    ctx.fillText(name, x, badge ? y + 17 : y);
    drawn++;
  }
  ctx.restore();
  return drawn;
}

/**
 * District names. Those of the core are spaced capitals, so they never read as a place. A name moves
 * a little to miss marks and other names, and waits until the map is large enough to hold it.
 * districts: [{ name, x, z, r or box, color }], marks: [{ px, py, r }],
 * plates: boxes [x0, y0, x1, y1] that are written on already.
 */
export function drawDistricts(ctx, T, districts, marks = [], plates = []) {
  let drawn = 0;
  const taken = marks.map(m => [m.px - m.r - 2, m.py - m.r - 2, m.px + m.r + 2, m.py + m.r + 2]).concat(plates);
  const free = ([a, b, c, d]) => !taken.some(([e, f, g, h]) => a < g && c > e && b < h && d > f);
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const { name, x, z, r, box, color } of districts) {
    ctx.font = box ? '600 12px system-ui' : '700 11px system-ui';
    if ('letterSpacing' in ctx) ctx.letterSpacing = box ? '0px' : '1.5px';
    const p = T(x, z), text = box ? name : name.toUpperCase(), half = ctx.measureText(text).width / 2;
    const wide = (box ? box.x1 - box.x0 : 2 * r) * T.scale;
    if (!inView(ctx, p, p, half) || 2 * half > wide) continue;
    const places = [0, -15, 15, -30, 30, -45, 45].flatMap(dy => [0, -24, 24, -48, 48].map(dx => [p[0] + dx, p[1] + dy]));
    const at = places.find(([px, py]) => free([px - half, py - 8, px + half, py + 8]));
    if (!at) continue;
    taken.push([at[0] - half - 4, at[1] - 9, at[0] + half + 4, at[1] + 9]);
    // dark district colours are lifted until they can be read on the map
    const light = [color >> 16, color >> 8 & 255, color & 255].map(c => Math.round(c * 0.45 + 140));
    ctx.strokeStyle = 'rgba(14,23,40,.85)'; ctx.lineWidth = 4; ctx.strokeText(text, at[0], at[1]);
    ctx.fillStyle = `rgb(${light})`; ctx.fillText(text, at[0], at[1]);
    drawn++;
  }
  ctx.restore();
  return drawn;
}

/** Round letter badges, so they do not look like the square door markers. */
export function drawLandmarks(ctx, T) {
  let drawn = 0;
  ctx.save();
  ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 1.5;
  for (const { x, z, letter } of LANDMARKS) {
    const p = T(x, z);
    if (!inView(ctx, p, p, 9)) continue;
    ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
    ctx.fillStyle = '#10192a'; ctx.fill();
    ctx.strokeStyle = '#ffbc64'; ctx.stroke();
    ctx.fillStyle = '#ffdcaa'; ctx.fillText(letter, p[0], p[1] + 0.5);
    drawn++;
  }
  ctx.restore();
  return drawn;
}

/** Phase 1 has the sea in the east only, from the edge of the quay out. */
function drawHarbor(ctx, T, color, deck) {
  const { width, height } = ctx.canvas, a = T(QUAY.x0, QUAY.z0), b = T(QUAY.x1, QUAY.z1);
  const x = Math.max(0, a[0]), bottom = Math.min(height, b[1]);
  if (x >= width || bottom <= 0) return 0;
  ctx.fillStyle = color; ctx.fillRect(x, 0, width - x, bottom);
  ctx.fillStyle = deck; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  return 1;
}

/** The sea fills everything south of the shore, out to the canvas edge, with the pier on top. */
export function drawSea(ctx, T, { color = '#0b2a3f', pier = '#49637b' } = {}) {
  if (phase() === 1) return drawHarbor(ctx, T, color, pier);
  if (phase() < 2) return 0;
  const { width, height } = ctx.canvas, [quayX, shoreY] = T(QUAY_X, SHORE_Z), quayY = T(QUAY_X, QUAY_Z)[1];
  const split = Math.max(0, Math.min(width, Math.round(quayX)));   // a whole pixel, or a seam shows
  let drawn = 0;
  for (const [x0, x1, y] of [[0, split, Math.max(0, shoreY)], [split, width, Math.max(0, quayY)]]) {
    if (x1 <= x0 || y >= height) continue;
    ctx.fillStyle = color; ctx.fillRect(x0, y, x1 - x0, height - y);
    drawn++;
  }
  const [portX, portY] = T(PORT_X, PORT_Z), top = Math.max(0, portY), east = Math.max(0, portX);
  if (east < width && quayY > top && top < height) {
    ctx.fillStyle = color; ctx.fillRect(east, top, width - east, Math.min(height, quayY) - top);
    drawn++;
  }
  const a = T(PIER.x0, PIER.z0), b = T(PIER.x1, PIER.z1);
  if (inView(ctx, a, b)) { ctx.fillStyle = pier; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  return drawn;
}

/** Riverside Park with its lake, court and parking lot, over the walls it is made of. */
export function drawPark(ctx, T, { water = '#12456a', grass = '#1f5a3c', path = '#8a8470', road = '#2f3f5e', court = '#b8683c', line = '#e8eefc' } = {}) {
  if (!parkOpen() || !inView(ctx, T(-300, PARK.z0), T(PARK.x1, PARK.z1))) return 0;
  const s = T.scale, fill = (color, x0, x1, z0, z1) => { const [x, y] = T(x0, z0); ctx.fillStyle = color; ctx.fillRect(x, y, (x1 - x0) * s, (z1 - z0) * s); };
  const ring = ([rx, rz], color) => { const [x, y] = T(LAKE.x, LAKE.z); ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx * s, rz * s, 0, 0, Math.PI * 2); ctx.fill(); };
  ctx.save();
  fill(water, -420, PARK.x0, PARK.z0, PARK.z1);
  fill(grass, PARK.x0, PARK.x1, PARK.z0, PARK.z1);
  fill(path, WALK.x0, WALK.x1, WALK.z0, WALK.z1);
  fill(path, COURT.x - 1.2, COURT.x + 1.2, COURT.z, WALK.z0);
  ring(LAKE_PATH.outer, path);
  ring(LAKE_PATH.inner, grass);
  ring([LAKE.rx, LAKE.rz], water);
  fill(path, DECK.x0, DECK.x1, DECK.z0, DECK.z1);
  for (const { x0, x1, z0, z1 } of LOTS) fill(road, x0, x1, z0, z1);
  for (const [a, b] of LOT_ENTRANCES) fill(road, PARK.x1 - 1, -146, a, b);
  fill(court, COURT.x - COURT.w / 2, COURT.x + COURT.w / 2, COURT.z - COURT.l / 2, COURT.z + COURT.l / 2);
  if (s >= 1.2) {                                          // lines only where they are wider than a hair
    ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, 0.25 * s); ctx.beginPath();
    const stroke = (x0, z0, x1, z1) => { ctx.moveTo(...T(x0, z0)); ctx.lineTo(...T(x1, z1)); };
    stroke(COURT.x - COURT.w / 2, COURT.z, COURT.x + COURT.w / 2, COURT.z);
    for (const z of BAYS.z) for (const e of [-1, 1]) stroke(BAYS.x - BAYS.long / 2, z + e * BAYS.wide / 2, BAYS.x + BAYS.long / 2, z + e * BAYS.wide / 2);
    ctx.stroke();
    const [x, y] = T(COURT.x, COURT.z); ctx.beginPath(); ctx.arc(x, y, 1.8 * s, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  return 1;
}

// ---------- marks on the full map and the phone ----------

/** A square letter badge for a home or a shop. */
export function drawDoor(ctx, x, y, size, letter, chosen, color = '#eac18c') {
  ctx.fillStyle = chosen ? '#8cddff' : color;
  ctx.strokeStyle = '#0b1120'; ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - size / 2, y - size / 2, size, size, size / 4);
  else ctx.rect(x - size / 2, y - size / 2, size, size);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#0e1927';
  ctx.font = `800 ${Math.round(size * 0.62)}px system-ui`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(letter, x, y + 1);
}

/** A round dot for a person. */
export function drawPerson(ctx, x, y, color) {
  ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
}

/** A pin whose point is on the spot. */
export function drawPin(ctx, x, y, color) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y - 16, 9, Math.PI * 0.75, Math.PI * 0.25);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y - 16, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill();
}

/**
 * Names under the marks, on a dark plate. A name that would cover another name or a mark is left
 * out; the chosen one is first in line. marks: [{ px, py, r, name, chosen }]; one with no name is
 * only kept clear of. The plates it drew are added to `plates`, for whoever draws after it.
 */
export function drawNames(ctx, marks, plates = []) {
  ctx.font = '600 12px system-ui';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const taken = marks.map(m => [m.px - m.r, m.py - m.r, m.px + m.r, m.py + m.r]);
  const free = ([a, b, c, d]) => !taken.some(([e, f, g, h]) => a < g && c > e && b < h && d > f);
  let drawn = 0;
  for (const mark of marks.filter(m => m.name).sort((a, b) => Boolean(b.chosen) - Boolean(a.chosen))) {
    const half = ctx.measureText(mark.name).width / 2 + 4;
    // under the mark, else over it, else beside it, else one line further off
    const side = mark.r + half + 2;
    const box = [[0, mark.r + 9], [0, -mark.r - 9], [side, 0], [-side, 0], [0, mark.r + 26], [0, -mark.r - 26]]
      .map(([dx, dy]) => [mark.px + dx - half, mark.py + dy - 8, mark.px + dx + half, mark.py + dy + 8]).find(free);
    if (!box) continue;
    taken.push(box); plates.push(box);
    ctx.fillStyle = 'rgba(9,13,26,0.85)';
    ctx.fillRect(box[0], box[1], half * 2, 16);
    ctx.fillStyle = mark.chosen ? '#8cddff' : '#e8eefc';
    ctx.fillText(mark.name, (box[0] + box[2]) / 2, box[1] + 8.5);
    drawn++;
  }
  return drawn;
}
