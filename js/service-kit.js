// The shell and the light of the rooms in service-rooms.js: floor, walls and ceiling carry their light in
// vertex colours, everything of one material is one mesh, and all print of a room is on one picture.
import * as THREE from './three.module.js';
import { glowTexture } from './casino-art.js';
import { canvasTexture, createKit } from './casino-kit.js';
import { isLowEnd } from './settings.js';

export const HALF_X = 5.76, HALF_Z = 4.76;
export const STEEL = 0x8d97a3, DARK = 0x23272e;

/** Pictures of one room on one canvas. art: { name: [width, height, draw(ctx, w, h)] } in pixels, 1024 at most. */
function createAtlas(art, q) {
  const size = 1024, spots = {};
  // every picture drops to the lowest place it fits, counted in columns of four pixels
  const top = new Uint16Array(size / 4);
  for (const [name, [w, h]] of Object.entries(art).sort((a, b) => b[1][1] - a[1][1])) {
    const wide = Math.ceil(w / 4);
    let best = null;
    for (let c = 0; c + wide <= top.length; c++) {
      const y = Math.max(...top.subarray(c, c + wide));
      if (y + h <= size && (!best || y < best.y)) best = { c, y };
    }
    if (!best) throw new Error('the picture of the room is full: ' + name);
    top.fill(best.y + h + 4, best.c, Math.min(top.length, best.c + wide + 1));
    spots[name] = [best.c * 4, best.y, w, h];
  }
  const texture = canvasTexture(size, size, q, ctx => {
    for (const [name, [px, py, w, h]] of Object.entries(spots)) {
      ctx.save();
      ctx.translate(px, py);
      ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
      art[name][2](ctx, w, h);
      ctx.restore();
    }
  });
  const region = name => {
    const [px, py, w, h] = spots[name];
    return [(px + 1) / size, 1 - (py + h - 1) / size, (px + w - 1) / size, 1 - (py + 1) / size];
  };
  return { texture, region };
}

/** The whole floor as one picture. draw() works in metres of the room, x and z. */
const floorTexture = (q, draw) => canvasTexture(1152, 952, q, ctx => {
  ctx.scale(100, 100);
  ctx.translate(HALF_X, HALF_Z);
  draw(ctx);
});

function bake(geometry, { lamps, shades, ambient, y1 }) {
  const { position, normal, color } = geometry.attributes, tone = new THREE.Color();
  const lights = lamps.map(([x, y, z, hex, power]) => { tone.set(hex); return [x, y, z, tone.r * power, tone.g * power, tone.b * power]; });
  tone.set(ambient);
  const { r: ar, g: ag, b: ab } = tone;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
    let r = ar, g = ag, b = ab;
    for (const [lx, ly, lz, lr, lg, lb] of lights) {
      const dx = lx - x, dy = ly - y, dz = lz - z, d2 = dx * dx + dy * dy + dz * dz;
      const light = Math.max(0, .3 + .7 * (dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 1e-6)) / (.55 + d2 * .75);
      r += lr * light; g += lg * light; b += lb * light;
    }
    let shade = 1;
    if (y < .05) for (const [cx, cz, hx, hz, depth = .74] of shades) {
      const d = Math.hypot(Math.max(0, Math.abs(x - cx) - hx), Math.max(0, Math.abs(z - cz) - hz));
      shade = Math.min(shade, 1 - depth * (1 - Math.min(1, d / .6)));
    }
    const corner = Math.min(HALF_X - Math.abs(x), HALF_Z - Math.abs(z)) + (Math.abs(ny) > .5 ? 0 : Math.min(y, y1 - y) + .15);
    shade *= .55 + .45 * Math.min(1, Math.max(0, corner) / .8);
    color.setXYZ(i, color.getX(i) * r * shade, color.getY(i) * g * shade, color.getZ(i) * b * shade);
  }
}

/**
 * look: { height, floor(ctx), wall(ctx, w, h), wallSize (metres of one tile), art, lamps, ambient, sky: [up, down, power],
 *   key: [x, y, z, colour, power], fill, background }.
 * -> the workshop of a room; finish() merges it all.
 */
export function createWorkshop(name, look, quality = 'medium') {
  const low = isLowEnd(quality), q = low ? .5 : 1, room = new THREE.Group(), solids = new THREE.Group();
  room.name = name;
  const print = createAtlas(look.art, q), shades = [], halos = [], moving = [];
  const tiled = canvasTexture(512, 512, q, look.wall);
  tiled.wrapS = tiled.wrapT = THREE.RepeatWrapping;
  const standard = options => new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
  const basic = options => new THREE.MeshBasicMaterial({ vertexColors: true, ...options });
  const materials = {
    floor: basic({ map: floorTexture(q, look.floor) }), wall: basic({ map: tiled }), plaster: basic(),
    metal: standard({ metalness: .85, roughness: .34 }), gloss: standard({ roughness: .3, metalness: .05 }),
    soft: standard({ roughness: .85, side: THREE.DoubleSide }), glow: basic({ toneMapped: false }),
    sign: basic({ map: print.texture, toneMapped: false }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: .16, roughness: .08, metalness: .2, depthWrite: false }),
    beam: basic({ transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
  };
  const kit = createKit(materials, low ? .6 : 1), H = look.height;

  const shop = {
    room, kit, low, height: H, materials, region: print.region,
    /** A plain box the player walks against, with its shadow on the floor. */
    solid(x, z, w, d, { height = 1.2, shade = .74 } = {}) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d));
      mesh.position.set(x, height / 2, z);
      solids.add(mesh);
      if (shade) shades.push([x, z, w / 2 - .05, d / 2 - .05, shade]);
      return shop;
    },
    /** A picture of the room on a flat board; turn is the way it faces. */
    picture: (name_, x, y, z, w, h, turn = 0, tint, tilt = 0) => { kit.panel('sign', w, h, print.region(name_), { x, y, z, ry: turn, rx: tilt }, tint); return shop; },
    halo(x, y, z, hex, power = 1) { halos.push([x, y, z, hex, power]); return shop; },
    /** Parts that move: build(kit) into one mesh per material, hung in a group of its own. */
    mover(build, x = 0, y = 0, z = 0) {
      const own = createKit(materials, low ? .6 : 1), group = new THREE.Group();
      build(own);
      own.build(group);
      group.position.set(x, y, z);
      room.add(group);
      moving.push(group);
      return group;
    },
    walls({ hole = null, dado = null, skirt = 0x14171d } = {}) {
      const floor = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 58, 48);
      kit.add('floor', floor, { rx: -Math.PI / 2 }, 0xffffff);
      kit.add('plaster', new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 40, 34), { y: H, rx: Math.PI / 2 }, look.ceiling ?? 0x30343d);
      const sheet = (w, h, along, y, on) => {
        const g = new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w * 4)), Math.max(1, Math.round(h * 4))), { uv } = g.attributes;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (along - w / 2 + uv.getX(i) * w) / look.wallSize, (y - h / 2 + uv.getY(i) * h) / look.wallSize);
        kit.add('wall', g, on(along, y, 0));
      };
      for (const [side, half, x, z, ry] of [['back', HALF_X, 0, -HALF_Z, 0], ['front', HALF_X, 0, HALF_Z, Math.PI], ['left', HALF_Z, -HALF_X, 0, Math.PI / 2], ['right', HALF_Z, HALF_X, 0, -Math.PI / 2]]) {
        const cos = Math.cos(ry), sin = Math.sin(ry), on = (along, y, out) => ({ x: x + along * cos + out * sin, y, z: z - along * sin + out * cos, ry });
        if (hole?.side === side) {
          const { from, to, low: y0, high: y1 } = hole;
          sheet(from + half, H, (from - half) / 2, H / 2, on); sheet(half - to, H, (to + half) / 2, H / 2, on);
          sheet(to - from, y0, (from + to) / 2, y0 / 2, on); sheet(to - from, H - y1, (from + to) / 2, (y1 + H) / 2, on);
        } else sheet(half * 2, H, 0, H / 2, on);
        kit.add('gloss', new THREE.BoxGeometry(half * 2, .14, .05), on(0, .07, .025), skirt);
        if (dado) kit.add('gloss', new THREE.BoxGeometry(half * 2, .05, .05), on(0, dado.y, .025), dado.color);
      }
      return shop;
    },
    /** The way out: a glass double door in its frame, with the sign over it. */
    exit(frame = STEEL, leaf = 0x1b2430) {
      const z = HALF_Z;
      kit.box('metal', 0, 1.28, z - .03, 2.36, 2.6, .1, frame);
      for (const side of [-1, 1]) {
        kit.box('gloss', side * .54, 1.25, z - .08, 1.04, 2.44, .06, leaf);
        kit.box('glow', side * .54, 1.42, z - .113, .74, 1.66, .01, 0x1f4a63);
        kit.box('glow', side * .54, .78, z - .118, .74, .3, .01, 0x2f6f86);
        kit.box('gloss', side * .54, 1.05, z - .125, .8, .05, .02, leaf);
        kit.tube('metal', side * .12, 1.15, z - .17, .018, .62, 0xc7ced8, 8);
      }
      kit.box('gloss', 0, 2.84, z - .05, .92, .3, .08, 0x0c1a20);
      shop.picture('exit', 0, 2.84, z - .096, .84, .23, Math.PI);
      return shop;
    },
    /** hands: what the running game calls on this room. */
    finish(hands = {}) {
      const meshes = kit.build(room);
      const light = { lamps: look.lamps, shades, ambient: look.ambient, y1: H };
      for (const key of ['floor', 'wall', 'plaster']) if (meshes[key]) bake(meshes[key].geometry, light);
      for (const [key, mesh] of Object.entries(meshes)) mesh.name = name + ' ' + key;
      let halo = null;
      if (!low && halos.length) {
        const g = new THREE.BufferGeometry(), tone = new THREE.Color();
        g.setAttribute('position', new THREE.Float32BufferAttribute(halos.flatMap(([x, y, z]) => [x, y, z]), 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(halos.flatMap(([, , , hex, power]) => tone.set(hex).multiplyScalar(power * .4).toArray()), 3));
        halo = new THREE.Points(g, new THREE.PointsMaterial({ size: .9, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        halo.name = name + ' halo';
        room.add(halo);
      }
      Object.assign(room.userData, {
        solids, ...hands,
        light(scene, key, fill) {
          const sky = scene.children.find(child => child.isHemisphereLight), [up, down, power] = look.sky;
          scene.background.set(look.background ?? 0x07090d);
          sky.color.set(up); sky.groundColor.set(down); sky.intensity = power;
          for (const [lamp, [x, y, z, hex, strength]] of [[key, look.key], [fill, look.fill]]) {
            lamp.color.set(hex); lamp.intensity = strength; lamp.distance = 10; lamp.position.set(x, y, z);
          }
          hands.light?.(scene);
        },
        dispose() {
          halo?.geometry.dispose(); halo?.material.map.dispose(); halo?.material.dispose();
          room.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        },
      });
      return { room, meshes };
    },
  };
  return shop;
}
