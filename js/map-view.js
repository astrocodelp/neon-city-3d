// Zoom, pan and picking for the city map. Pure: screen numbers in, screen numbers out.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** bounds is read every time: the city layout refills the same object when the map grows. */
export function createMapView({ bounds, min = 0.8, max = 6 }) {
  let w = 1, h = 1, cx = 0, cz = 0, scale = 1;
  const whole = () => Math.min(w / (bounds.x1 - bounds.x0), h / (bounds.z1 - bounds.z0));
  // The whole city must always fit, also on a canvas too small for `min`.
  const limit = s => clamp(s, Math.min(min, whole()), Math.max(max, whole()));
  function centre(x, z) {
    cx = clamp(x, bounds.x0, bounds.x1);
    cz = clamp(z, bounds.z0, bounds.z1);
  }
  const toScreen = (x, z) => [w / 2 + (x - cx) * scale, h / 2 + (z - cz) * scale];
  const toWorld = (px, py) => ({ x: cx + (px - w / 2) / scale, z: cz + (py - h / 2) / scale });
  return {
    toScreen, toWorld, centre,
    get scale() { return scale; },
    resize(width, height) { w = Math.max(1, width); h = Math.max(1, height); scale = limit(scale); },
    fit() { scale = whole(); centre((bounds.x0 + bounds.x1) / 2, (bounds.z0 + bounds.z1) / 2); },
    /** The map follows the finger: dx and dy are screen pixels. */
    pan(dx, dy) { centre(cx - dx / scale, cz - dy / scale); },
    /** The spot under (px, py) stays there, unless the edge of the city stops it. */
    zoomAt(factor, px = w / 2, py = h / 2) {
      const held = toWorld(px, py);
      scale = limit(scale * factor);
      centre(held.x - (px - w / 2) / scale, held.z - (py - h / 2) / scale);
    },
    /** A transform for the map layers: T(x, z) -> [px, py] with T.scale. */
    transform() { return Object.assign((x, z) => toScreen(x, z), { scale }); },
  };
}

/** The place drawn nearest to (px, py) within reach pixels, or null. Places carry px and py. */
export function pick(places, px, py, reach = 22) {
  let best = null, least = reach;
  for (const place of places) {
    const away = Math.hypot(place.px - px, place.py - py);
    if (away <= least) { best = place; least = away; }
  }
  return best;
}

/**
 * Keeps marks from piling up: each moves off the ones before it until their radii clear.
 * Takes [{ px, py, r }] in order of importance and returns copies with the new px and py.
 */
export function spread(marks) {
  const placed = [];
  for (const mark of marks) {
    let { px, py } = mark;
    for (let turn = 0; turn < 8; turn++) {
      const hit = placed.find(p => Math.hypot(p.px - px, p.py - py) < p.r + mark.r - 0.01);
      if (!hit) break;
      const dx = px - hit.px, dy = py - hit.py, d = Math.hypot(dx, dy), gap = hit.r + mark.r;
      px = hit.px + (d ? dx / d : 1) * gap;
      py = hit.py + (d ? dy / d : 0) * gap;
    }
    placed.push({ ...mark, px, py });
  }
  return placed;
}
