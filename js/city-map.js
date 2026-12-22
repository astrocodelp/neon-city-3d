// Draws the city plan on a 2D canvas: minimap, phone map and full map all use these. No DOM.
// T(x, z) -> [px, py] turns metres into pixels, T.scale is pixels per metre. Each function returns
// how many marks it drew, so a legend can leave out what is not in view.
import { streets, phase, AREAS, LANDMARKS, SPACING } from './city-layout.js';

// Where the water starts on the sea side: the beach wall, then the quay east of x = 77.6.
const SHORE_Z = 220.5, QUAY_X = 77.6, QUAY_Z = 258.5;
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

/** The sea fills everything south of the shore, out to the canvas edge, with the pier on top. */
export function drawSea(ctx, T, { color = '#0b2a3f', pier = '#49637b' } = {}) {
  if (phase() < 2) return 0;
  const { width, height } = ctx.canvas, [quayX, shoreY] = T(QUAY_X, SHORE_Z), quayY = T(QUAY_X, QUAY_Z)[1];
  const split = Math.max(0, Math.min(width, Math.round(quayX)));   // a whole pixel, or a seam shows
  let drawn = 0;
  for (const [x0, x1, y] of [[0, split, Math.max(0, shoreY)], [split, width, Math.max(0, quayY)]]) {
    if (x1 <= x0 || y >= height) continue;
    ctx.fillStyle = color; ctx.fillRect(x0, y, x1 - x0, height - y);
    drawn++;
  }
  const a = T(PIER.x0, PIER.z0), b = T(PIER.x1, PIER.z1);
  if (inView(ctx, a, b)) { ctx.fillStyle = pier; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  return drawn;
}
