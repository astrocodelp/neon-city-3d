// GPS routing for contracts. Pure logic (no three.js), so it runs and is tested in node.
//
// router(walls, driving) builds a 1 m navigation grid from the building colliders once:
//   * blocked: every lattice point within `margin` of a collider (0.96 m walking, 2.9 m
//     driving). A lattice square whose four corners are free cannot touch any collider grown
//     by the margin, so a segment that only crosses such squares keeps that clearance;
//   * comp: 4-connected component label per free point, so start and goal are always snapped
//     into the same walkable region (never "goal in a sealed courtyard, route empty");
//   * cost: walking prefers sidewalks (1) over alleys between buildings (2.5) and roads (3),
//     except near junctions where the crosswalks are (1). Driving prefers roads (1) over
//     everything else (5).
// A query snaps start and end with a ring search (nearest free point, at most 30 m away),
// runs A* with octile 8-neighbour moves (no corner cutting), then pulls the string with
// line-of-sight checks that also refuse shortcuts costing more than the grid path (so a
// route crosses the road at the junction instead of jaywalking diagonally).
// Driving queries follow the traffic-sim road lattice (roadRoute) and only use the grid for
// the legs from and to the road.
import { LINES, ROAD_HALF } from './traffic-sim.js';

const SNAP_RADIUS = 30;              // metres searched around start and end
const PARTIAL_GAP = 3;               // a route ending further than this from its goal is partial
const CROSSWALK = 4;                 // metres of road beyond a junction box that count as crosswalk
const ROAD_COST = 3, ALLEY_COST = 2.5, OFFROAD_COST = 5;
const SIDEWALK = 4.5;                // metres in from the kerb that count as sidewalk; deeper is an alley
const SQRT2 = Math.SQRT2;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LO = LINES[0], HI = LINES[LINES.length - 1];
// Block centres sit halfway between road lines, plus one ring of blocks outside the lattice.
const SPACING = LINES[1] - LINES[0], KERB = SPACING / 2 - ROAD_HALF;
const BLOCKS = [LO - SPACING / 2, ...LINES.slice(1).map((L, i) => (L + LINES[i]) / 2), HI + SPACING / 2];
const nearestBlock = v => BLOCKS.reduce((b, c) => (Math.abs(v - c) < Math.abs(v - b) ? c : b));
// Passages between the buildings of one block: walkable, but the GPS prefers the sidewalk.
function inAlley(x, z) {
  const r = KERB - SIDEWALK;
  return Math.abs(x - nearestBlock(x)) < r && Math.abs(z - nearestBlock(z)) < r;
}

/** Length of a polyline [{x,z}, ...] in metres. */
export function routeLength(path) {
  let s = 0;
  for (let i = 1; i < (path?.length || 0); i++) s += distance(path[i - 1], path[i]);
  return s;
}

/** True when (x, z) is on a road of the traffic lattice (within ROAD_HALF of a road centre line). */
export function onRoad(x, z, pad = 0) {
  const span = HI + ROAD_HALF + pad;
  for (const L of LINES) {
    if (Math.abs(x - L) < ROAD_HALF + pad && Math.abs(z) <= span) return true;
    if (Math.abs(z - L) < ROAD_HALF + pad && Math.abs(x) <= span) return true;
  }
  return false;
}

// Crosswalk band: the road just outside a junction box, so routes cross streets square-on
// next to the junction rather than diagonally through it or in the middle of a block.
function nearCrossing(x, z) {
  const r = ROAD_HALF + CROSSWALK;
  const dx = Math.min(...LINES.map(a => Math.abs(x - a))), dz = Math.min(...LINES.map(b => Math.abs(z - b)));
  return dx <= r && dz <= r && (dx >= ROAD_HALF || dz >= ROAD_HALF);
}

/**
 * String-pull a polyline. `clear(a, b)` returns the cost of walking the straight segment a-b,
 * or Infinity when it is blocked; `g[i]` is the cost of the original path up to vertex i.
 * A shortcut is taken only when it is clear and not dearer than the path it replaces.
 */
export function smooth(path, clear, g) {
  if (path.length < 3) return path.slice();
  const out = [path[0]];
  let anchor = 0;
  for (let i = 2; i < path.length; i++) {
    const c = clear(path[anchor], path[i]);
    const ok = Number.isFinite(c) && (!g || c <= g[i] - g[anchor] + 1e-6);
    if (!ok) { anchor = i - 1; out.push(path[anchor]); }
  }
  out.push(path[path.length - 1]);
  return out;
}

// Road graph: the 4 x 4 junction lattice of js/traffic-sim.js.
function projectToRoad(p) {
  let best = null;
  for (const L of LINES) {
    for (const q of [{ x: L, z: Math.max(LO, Math.min(HI, p.z)) }, { x: Math.max(LO, Math.min(HI, p.x)), z: L }]) {
      const d = distance(p, q);
      if (!best || d < best.d) best = { ...q, d };
    }
  }
  return best;
}
const onLine = v => LINES.includes(v);
// Junctions at the ends of the road segment holding q (q itself if it is a junction).
function segmentEnds(q) {
  const ends = [];
  const around = v => { let k = 0; while (k < LINES.length - 2 && v > LINES[k + 1]) k++; return [LINES[k], LINES[k + 1]]; };
  if (onLine(q.x) && onLine(q.z)) return [{ x: q.x, z: q.z }];
  if (onLine(q.x)) for (const z of around(q.z)) ends.push({ x: q.x, z });
  else for (const x of around(q.x)) ends.push({ x, z: q.z });
  return ends;
}
const key = p => `${p.x},${p.z}`;
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
// Two road points see each other along one road centre line.
const sameRoad = (a, b) => (a.x === b.x && onLine(a.x)) || (a.z === b.z && onLine(a.z));

/**
 * Driving route over the road lattice: [start, snapStart, ...junctions, snapEnd, end].
 * Dijkstra over the 16 junctions plus the two snapped points, Manhattan edge costs.
 */
export function roadRoute(start, end) {
  const s = projectToRoad(start), e = projectToRoad(end);
  const S = { x: s.x, z: s.z }, E = { x: e.x, z: e.z };
  const isJunction = n => onLine(n.x) && onLine(n.z);
  const toE = new Set(segmentEnds(E).map(key));
  const edges = n => {
    const out = [];
    if (isJunction(n)) {
      const i = LINES.indexOf(n.x), j = LINES.indexOf(n.z);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (LINES[i + di] !== undefined && LINES[j + dj] !== undefined) out.push({ x: LINES[i + di], z: LINES[j + dj] });
      }
      if (toE.has(key(n))) out.push(E);
    } else if (n === S) out.push(...segmentEnds(S));
    if (n === S && sameRoad(S, E)) out.push(E);
    return out;
  };
  const dist = new Map([[key(S), 0]]), prev = new Map(), nodes = new Map([[key(S), S]]), done = new Set();
  let mid = [];
  for (;;) {
    let n = null, best = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < best) { best = d; n = nodes.get(k); }
    if (!n || n === E) break;
    done.add(key(n));
    for (const m of edges(n)) {
      const id = m === E ? 'E' : key(m), c = best + manhattan(n, m);
      if (c < (dist.get(id) ?? Infinity)) { dist.set(id, c); prev.set(id, n === S ? 'S' : key(n)); nodes.set(id, m); }
    }
  }
  for (let id = prev.get('E'); id && id !== 'S'; id = prev.get(id)) mid.unshift(nodes.get(id));
  const out = [{ x: start.x, z: start.z }];
  for (const p of [S, ...mid, E, { x: end.x, z: end.z }]) {
    if (distance(out[out.length - 1], p) > 1e-6) out.push({ x: p.x, z: p.z });
  }
  return out;
}

/**
 * Build a router for a collider set. Returns route(start, end, goalId?) -> [{x,z}, ...]
 * (empty only when start is more than 30 m from any walkable point). A result that could not
 * reach the end's walkable region carries `partial = true` and stops as close as it can.
 */
export function router(walls, driving = false) {
  const margin = driving ? 2.9 : 0.96;
  let x0 = -152, x1 = 152, z0 = -152, z1 = 152;
  for (const c of walls) {
    x0 = Math.min(x0, c.x - c.hx - 4); x1 = Math.max(x1, c.x + c.hx + 4);
    z0 = Math.min(z0, c.z - c.hz - 4); z1 = Math.max(z1, c.z + c.hz + 4);
  }
  // Colliders far outside the playable map (skyline props) must not blow the grid up.
  x0 = Math.max(-400, Math.floor(x0)); z0 = Math.max(-400, Math.floor(z0));
  x1 = Math.min(400, Math.ceil(x1)); z1 = Math.min(400, Math.ceil(z1));
  const NX = x1 - x0 + 1, NZ = z1 - z0 + 1, SIZE = NX * NZ;
  const index = (x, z) => (x - x0) + (z - z0) * NX;
  const point = i => ({ x: (i % NX) + x0, z: Math.floor(i / NX) + z0 });
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

  const blocked = new Uint8Array(SIZE);
  for (let x = 0; x < NX; x++) { blocked[x] = 1; blocked[x + (NZ - 1) * NX] = 1; }
  for (let z = 0; z < NZ; z++) { blocked[z * NX] = 1; blocked[NX - 1 + z * NX] = 1; }
  for (const c of walls) {
    const ax = Math.max(x0, Math.ceil(c.x - c.hx - margin)), bx = Math.min(x1, Math.floor(c.x + c.hx + margin));
    const az = Math.max(z0, Math.ceil(c.z - c.hz - margin)), bz = Math.min(z1, Math.floor(c.z + c.hz + margin));
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) blocked[index(x, z)] = 1;
  }
  const cost = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const { x, z } = point(i), road = onRoad(x, z);
    cost[i] = driving ? (road ? 1 : OFFROAD_COST)
      : road ? (nearCrossing(x, z) ? 1 : ROAD_COST) : inAlley(x, z) ? ALLEY_COST : 1;
  }
  // Connected components (4-neighbour reachability equals 8-neighbour without corner cutting).
  const comp = new Int32Array(SIZE).fill(-1), sizes = [];
  const queue = new Int32Array(SIZE);
  for (let s = 0; s < SIZE; s++) {
    if (blocked[s] || comp[s] >= 0) continue;
    const id = sizes.length; let head = 0, tail = 0; queue[tail++] = s; comp[s] = id;
    while (head < tail) {
      const i = queue[head++];
      for (const j of [i + 1, i - 1, i + NX, i - NX]) if (!blocked[j] && comp[j] < 0) { comp[j] = id; queue[tail++] = j; }
    }
    sizes.push(tail);
  }
  const main = sizes.indexOf(Math.max(...sizes, 0));

  // Free lattice square test: (x, z) is clear if every lattice corner around it is free.
  const freeAt = (x, z) => {
    const fx = Math.floor(x), fz = Math.floor(z);
    if (!inside(fx, fz) || !inside(fx + 1, fz + 1)) return false;
    const i = index(fx, fz);
    return !blocked[i] && (fx === x || !blocked[i + 1]) && (fz === z || !blocked[i + NX]) &&
      (fx === x || fz === z || !blocked[i + NX + 1]);
  };
  // Cost of the straight segment a-b, Infinity if it leaves the free space.
  const clear = (a, b) => {
    const L = distance(a, b), n = Math.max(1, Math.ceil(L / 0.25));
    let c = 0;
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      if (!freeAt(x, z)) return Infinity;
      if (k) c += cost[index(Math.round(x), Math.round(z))] * L / n;
    }
    return c;
  };

  // Nearest free lattice point to p (Euclidean) accepted by want(i), within SNAP_RADIUS.
  function snap(p, want) {
    const cx = Math.round(p.x), cz = Math.round(p.z);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= SNAP_RADIUS; r++) {
      if (r - 1 > bestD) break;
      for (let dz = -r; dz <= r; dz++) {
        const edge = Math.abs(dz) === r;
        for (let dx = -r; dx <= r; dx += edge ? 1 : 2 * r) {
          const x = cx + dx, z = cz + dz;
          if (!inside(x, z)) { if (!r) break; continue; }
          const i = index(x, z);
          if (blocked[i] || !want(i)) { if (!r) break; continue; }
          const d = Math.hypot(x - p.x, z - p.z);
          if (d < bestD) { bestD = d; best = i; }
          if (!r) break;
        }
      }
    }
    return best;
  }

  // A* over the lattice (octile moves, no corner cutting).
  const gScore = new Float64Array(SIZE), from = new Int32Array(SIZE), seen = new Uint32Array(SIZE), closed = new Uint32Array(SIZE);
  let stamp = 0;
  const heap = [], heapF = [];
  const push = (i, f) => {
    let k = heap.length; heap.push(i); heapF.push(f);
    while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heap[k] = heap[p]; heapF[k] = heapF[p]; k = p; }
    heap[k] = i; heapF[k] = f;
  };
  const pop = () => {
    const top = heap[0], last = heap.pop(), lf = heapF.pop(), n = heap.length;
    if (n) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1; if (c >= n) break;
        if (c + 1 < n && heapF[c + 1] < heapF[c]) c++;
        if (heapF[c] >= lf) break;
        heap[k] = heap[c]; heapF[k] = heapF[c]; k = c;
      }
      heap[k] = last; heapF[k] = lf;
    }
    return top;
  };
  const MOVES = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];
  function astar(s, t) {
    stamp++; heap.length = 0; heapF.length = 0;
    const tp = point(t);
    const h = i => { const dx = Math.abs((i % NX) + x0 - tp.x), dz = Math.abs(Math.floor(i / NX) + z0 - tp.z); return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz); };
    gScore[s] = 0; from[s] = -1; seen[s] = stamp; push(s, h(s));
    while (heap.length) {
      const i = pop();
      if (closed[i] === stamp) continue;
      closed[i] = stamp;
      if (i === t) break;
      for (const [dx, dz, len] of MOVES) {
        const j = i + dx + dz * NX;
        if (blocked[j] || closed[j] === stamp) continue;
        if (dx && dz && (blocked[i + dx] || blocked[i + dz * NX])) continue;
        const g = gScore[i] + len * (cost[i] + cost[j]) / 2;
        if (seen[j] === stamp && g >= gScore[j]) continue;
        seen[j] = stamp; gScore[j] = g; from[j] = i; push(j, g + h(j));
      }
    }
    if (closed[t] !== stamp) return null;
    const cells = [];
    for (let i = t; i >= 0; i = from[i]) cells.push(i);
    return cells.reverse();
  }

  const cache = new Map();
  function walk(start, end, goalId) {
    let s = snap(start, i => comp[i] === main);
    if (s < 0) s = snap(start, () => true);
    if (s < 0) return [];
    const region = comp[s];
    let t = snap(end, i => comp[i] === region);
    if (t < 0) { // the end is sealed off from the start: get as close as the start's region allows
      let bestD = Infinity;
      for (let i = 0; i < SIZE; i++) if (comp[i] === region) { const d = distance(point(i), end); if (d < bestD) { bestD = d; t = i; } }
    }
    // More than PARTIAL_GAP short of the end means the end is walled off from the start.
    const partial = distance(point(t), end) > PARTIAL_GAP;
    const key = `${goalId ?? t}:${s}`;
    let core = cache.get(key);
    if (!core) {
      const cells = astar(s, t) || [s];
      const pts = cells.map(point), g = cells.map(i => gScore[i]);
      core = smooth(pts, clear, g);
      // A second pass over the pulled vertices removes the leftover lattice wiggles.
      const g2 = [0];
      for (let k = 1; k < core.length; k++) g2.push(g2[k - 1] + clear(core[k - 1], core[k]));
      if (g2.every(Number.isFinite)) core = smooth(core, clear, g2);
      cache.set(key, core);
      if (cache.size > 256) cache.delete(cache.keys().next().value);
    }
    const out = [{ x: start.x, z: start.z }, ...core.map(p => ({ ...p }))];
    // Finish exactly on the end point when it is itself on free ground in sight of the route.
    if (!partial && freeAt(end.x, end.z) && distance(out[out.length - 1], end) > 1e-6 &&
        Number.isFinite(clear(out[out.length - 2] || out[0], end))) {
      if (out.length > 2) out[out.length - 1] = { x: end.x, z: end.z }; else out.push({ x: end.x, z: end.z });
    }
    // Drop the first lattice point if the start already sees the second one.
    if (out.length > 2 && freeAt(start.x, start.z) && Number.isFinite(clear(out[0], out[2]))) out.splice(1, 1);
    const result = out.filter((p, i) => i === 0 || distance(p, out[i - 1]) > 1e-6);
    if (result.length < 2) result.push({ ...result[0] });
    if (partial) result.partial = true;
    return result;
  }

  // Driving: follow the road lattice, reaching it (and leaving it) over the grid when the
  // straight leg would cut through a building.
  function drive(start, end, goalId) {
    const road = roadRoute(start, end);
    const legs = (a, b) => { if (Number.isFinite(clear(a, b))) return [a, b]; const p = walk(a, b); return p.length > 1 && !p.partial ? p : [a, b]; };
    if (road.length < 3) return walk(start, end, goalId);
    const first = legs(road[0], road[1]), last = legs(road[road.length - 2], road[road.length - 1]);
    const out = [...first, ...road.slice(2, -2), ...last];
    return out.filter((p, i) => i === 0 || distance(p, out[i - 1]) > 1e-6);
  }

  const route = driving ? drive : walk;
  Object.assign(route, {
    grid: { x0, z0, NX, NZ, blocked, comp, cost, main, margin },
    free: freeAt, clear, routeLength, walk,
  });
  return route;
}

export function guidance(h,player,car,cars,room,doors,touch){
  const s=h.stage();if(!s)return null;
  const door=doors.find(d=>d.file===s.room);
  const pad=touch==='pad', use=pad?'A':touch?'Use / Car':'E';
  if(room){
    const task=room.door===door;
    return {target:room.spawn, action:task?s.action:'Exit '+room.door.name,key:pad?'A':task?(touch?'Task':'R'):(touch?'Exit':'E'),inside:true};
  }
  if(door){return {target:door,action:car?'Park and exit':'Enter '+door.name,key:!pad&&touch&&!car?'Enter':use};}
  if(s.kind==='getaway'&&!car){
    // Prefer a parked car: taking an occupied one is theft and adds stars.
    const taken=c=>c.occupied&&!c.playerOwned, cost=c=>distance(c,player)+(taken(c)?60:0);
    const target=cars.reduce((best,c)=>!best||cost(c)<cost(best)?c:best,null);
    return {target:target||s,action:!target?'Find a stopped car':taken(target)?'Steal the marked car':'Get in the marked car',key:use};
  }
  if((s.kind==='handover'||s.kind==='getaway')&&h.stars>0)return {target:s,action:'Lose the police first',key:h.stars+(h.stars===1?' star':' stars')};
  return {target:s,action:s.kind==='getaway'?'Stop in the gold ring':s.action,key:use};
}
