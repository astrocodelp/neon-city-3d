// GPS state for the HUD, minimap and ground chevrons. Pure logic plus two canvas helpers;
// routes come from js/heist-route.js.
//
// The route is recomputed when the goal changes, when the player strays more than
// REROUTE_OFF metres from it on foot (REROUTE_OFF_DRIVE in a car: driving routes follow the road
// centre line while the car keeps to a lane LANE = 3 m off it), and otherwise every
// REROUTE_EVERY seconds (not on every metre moved). Off-route recomputes are also limited to one
// per REROUTE_EVERY, and only one per REROUTE_CHIME_EVERY is reported as 'reroute' (the chime);
// the others count as a 'refresh'. If the router finds nothing, the last route to the same goal is kept and `lost`
// is set so the HUD can say "Return to the street" instead of pointing through buildings.
import { ROAD_HALF } from './traffic-sim.js';

export const REROUTE_OFF = 3;
export const REROUTE_OFF_DRIVE = ROAD_HALF + 1;
export const REROUTE_EVERY = 0.5;
export const REROUTE_CHIME_EVERY = 4;
const TURN_AHEAD = 3;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Closest point of a polyline to p: { seg, point, dist }. seg is the index of the segment start. */
export function project(path, p) {
  let best = { seg: 0, point: path[0], dist: path.length ? dist(path[0], p) : Infinity };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)) : 0;
    const q = { x: a.x + dx * t, z: a.z + dz * t }, d = dist(q, p);
    if (d < best.dist) best = { seg: i - 1, point: q, dist: d };
  }
  return best;
}

/** The part of the route still ahead of p: [projection of p, ...remaining vertices]. */
export function ahead(path, p) {
  if (!path || path.length < 2) return [];
  const { seg, point } = project(path, p);
  return [point, ...path.slice(seg + 1)];
}

/** Metres left along a polyline. */
export const polylineLength = pts => pts.reduce((s, q, i) => (i ? s + dist(pts[i - 1], q) : 0), 0);

export function createGps({ walk, drive, blocked = () => false }) {
  let path = [], goalKey = null, last = -Infinity, lastChime = -Infinity, lost = false, revision = 0, target = null;
  return {
    get path() { return path; },
    get lost() { return lost; },
    /** Changes whenever a new route is laid (for the chevrons and minimap). */
    get key() { return goalKey ? `${goalKey}#${revision}` : null; },
    clear() { path = []; goalKey = null; lost = false; target = null; lastChime = -Infinity; },
    /**
     * Update for this frame (`now` in seconds). Returns 'new' for a new goal, 'reroute' when the player left the
     * line, 'refresh' for the periodic refresh and '' when nothing was recomputed.
     */
    update(player, guide, driving, now) {
      if (!guide || guide.inside || !guide.target) { this.clear(); return ''; }
      target = guide.target;
      const goal = target.approach || target;
      const key = `${driving ? 'car' : 'foot'}:${goal.x}:${goal.z}`;
      const off = path.length > 1 ? project(path, player).dist : Infinity;
      const due = now - last >= REROUTE_EVERY;
      let why = key !== goalKey ? 'new' : off > (driving ? REROUTE_OFF_DRIVE : REROUTE_OFF) ? 'reroute' : due ? 'refresh' : '';
      // Off the line: recompute at once only when the last recompute was a while ago or this is the
      // first stray, so a car hugging the edge of the tolerance (or lost) is not rerouted every frame.
      if (why === 'reroute' && (lost || now - lastChime < REROUTE_CHIME_EVERY) && !due) return '';
      if (!why) return '';
      if (why === 'reroute') { if (now - lastChime < REROUTE_CHIME_EVERY) why = 'refresh'; else lastChime = now; }
      last = now;
      const route = (driving ? drive : walk)({ x: player.x, z: player.z }, { x: goal.x, z: goal.z }, key);
      goalKey = key;
      if (route.length < 2) { if (why === 'new') path = []; lost = true; return ''; }
      path = route; lost = !!route.partial; revision++;
      return why;
    },
    /** Remaining route from the player, ending on the target itself (door or ring centre). */
    ahead(player) {
      const pts = ahead(path, player);
      if (!lost && pts.length && target && dist(pts[pts.length - 1], target) > 0.05) pts.push({ x: target.x, z: target.z });
      return pts;
    },
    /** Metres to go along the route; null when there is no route. */
    remaining(player) { const pts = this.ahead(player); return pts.length ? polylineLength(pts) : null; },
    /** The next vertex more than 3 m away along the route (what the compass points at), or null. */
    nextTurn(player) {
      const pts = this.ahead(player);
      // Never skip a short corner if the shortcut would clip a facade.
      let safe = null;
      for (const q of pts) {
        if (dist(q,player) < .04) continue;
        if (blocked(player,q)) return safe;
        safe = q;
        if (dist(q,player) > TURN_AHEAD) break;
      }
      return safe || pts.at(-1) || null;
    },
  };
}

/**
 * Pre-render collider footprints (dark fill, neon edge) once, at `scale` px per metre.
 * Blit with ctx.drawImage(layer.canvas, cx + (layer.x0 - px) * scale, cy + (layer.z0 - pz) * scale).
 */
export function footprintLayer(walls, scale, makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const c of walls) { x0 = Math.min(x0, c.x - c.hx); z0 = Math.min(z0, c.z - c.hz); x1 = Math.max(x1, c.x + c.hx); z1 = Math.max(z1, c.z + c.hz); }
  if (!walls.length) { x0 = z0 = -1; x1 = z1 = 1; }
  x0 -= 2; z0 -= 2; x1 += 2; z1 += 2;
  const canvas = makeCanvas(Math.ceil((x1 - x0) * scale), Math.ceil((z1 - z0) * scale));
  const g = canvas.getContext('2d');
  g.fillStyle = 'rgba(28,22,52,0.95)';
  g.strokeStyle = 'rgba(255,61,196,0.75)'; g.lineWidth = 1;
  for (const c of walls) {
    const x = (c.x - c.hx - x0) * scale, y = (c.z - c.hz - z0) * scale, w = 2 * c.hx * scale, h = 2 * c.hz * scale;
    g.fillRect(x, y, w, h);
  }
  for (const c of walls) {
    const x = (c.x - c.hx - x0) * scale, y = (c.z - c.hz - z0) * scale, w = 2 * c.hx * scale, h = 2 * c.hz * scale;
    if (w > 2 && h > 2) g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  return { canvas, x0, z0, scale };
}

/** Glowing route line with an arrowhead at the next turn. T maps world (x, z) to canvas [x, y]. */
export function drawRoute(g, T, pts, color = '#ffe156') {
  if (pts.length < 2) return;
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.shadowColor = color; g.shadowBlur = 8;
  g.strokeStyle = color; g.lineWidth = 3;
  g.beginPath(); g.moveTo(...T(pts[0].x, pts[0].z));
  for (let i = 1; i < pts.length; i++) g.lineTo(...T(pts[i].x, pts[i].z));
  g.stroke();
  // Arrowhead at the first corner (or the end), pointing along the leg that follows it.
  const k = pts.length > 2 ? 1 : pts.length - 1;
  const a = pts[k - (k === pts.length - 1 ? 1 : 0)], b = pts[k === pts.length - 1 ? k : k + 1];
  const [hx, hy] = T(pts[k].x, pts[k].z), ang = Math.atan2(b.z - a.z, b.x - a.x);
  g.shadowBlur = 0; g.fillStyle = color;
  g.translate(hx, hy); g.rotate(ang);
  g.beginPath(); g.moveTo(6, 0); g.lineTo(-4, 4.5); g.lineTo(-4, -4.5); g.closePath(); g.fill();
  g.restore();
}
