// The other players: people on foot from the crowd's models with a name over them, and their cars,
// which are ordinary cars of this city that their messages move.
import * as THREE from '../three.module.js';
import { clone } from '../../utils/SkeletonUtils.js';
import { characterBounds, contactShadow } from '../agents.js';
import { onRoad } from '../city-layout.js';
import { setGait } from '../street-life.js';
import { interactionRadius, specOf } from '../vehicle-classes.js';
import { COLORS } from './protocol.js';

const MAX_FOREIGN = 6; // cars that came from another player's city and stand about

function tag(name, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = '#0b1020'; g.strokeText(name, 128, 32, 240);
  g.fillStyle = color; g.fillText(name, 128, 32, 240);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false }));
  sprite.scale.set(2.2, 0.55, 1); sprite.name = 'crew_name';
  return sprite;
}

export function createCrewViews({ scene, models, vehicles, me }) {
  const people = new Map();

  function person(id, name) {
    let v = people.get(id);
    if (v && v.name !== name) { v.name = name; v.holder.remove(v.tag); v.tag.material.map.dispose(); v.holder.add(v.tag = tag(name, COLORS[id - 1])); }
    if (v) return v;
    const g = models.length ? models[(id * 5) % models.length] : null, holder = new THREE.Group(), body = new THREE.Group();
    if (g) { const model = clone(g.scene); characterBounds(model); body.add(model); }
    holder.add(body, contactShadow());
    holder.name = 'crew_player';
    const mixer = g && new THREE.AnimationMixer(body.children[0]);
    const action = kind => { const clip = g?.animations.find(a => a.name.toLowerCase() === kind); return clip ? mixer.clipAction(clip).play().setEffectiveWeight(0) : null; };
    v = { id: 'crew-' + id, peer: id, name, health: 100, holder, body, mixer, walk: action('walk'), run: action('run'), idle: action('idle'), tag: tag(name, COLORS[id - 1]) };
    holder.add(v.tag);
    scene.add(holder);
    people.set(id, v);
    return v;
  }

  // car-N stands in every city; anything else is known by who brought it along.
  function carId(peer, id) {
    if (/^car-\d+$/.test(id)) return id;
    const m = /^net-(\d)-(.+)$/.exec(id);
    return m ? (Number(m[1]) === me() ? m[2] : id) : `net-${peer}-${id}`;
  }
  function carOf(peer, car, at) {
    const id = carId(peer, car.id);
    let v = vehicles.list.find(c => c.id === id);
    if (!v) {
      const foreign = vehicles.list.filter(c => c.id.startsWith('net-') && !c.net && !c.playerDriving);
      if (foreign.length >= MAX_FOREIGN) { const old = foreign[0]; vehicles.scene.remove(old.holder); vehicles.list.splice(vehicles.list.indexOf(old), 1); }
      vehicles.place({ id, model: car.model, x: at.x, z: at.z, heading: car.h, speed: 0, health: car.hp, occupied: false, playerDriving: false });
      v = vehicles.list.at(-1);
    }
    return v;
  }
  function release(v) { v.net = 0; v.speed = 0; v.interactionRadius = interactionRadius(v); if (v.holder.userData.fleet) v.holder.userData.fleet.kind = 'parked'; }

  return {
    people,
    /** peers: [{ id, name, down, s }] with s from smooth.js, or null while nothing is known. */
    update(dt, peers, { inside = false } = {}) {
      const driven = new Set();
      for (const p of peers) {
        const v = person(p.id, p.name), s = p.s;
        v.car = null;
        if (s?.car) {
          const car = carOf(p.id, s.car, s);
          if (!car.playerDriving) {
            Object.assign(car, { x: s.x, z: s.z, heading: s.h, speed: s.v, health: s.car.hp, occupied: false, net: p.id });
            delete car.push;
            if (car.holder.userData.fleet) car.holder.userData.fleet.kind = 'traffic'; // lights on
            driven.add(car); v.car = car;
          }
        }
        const lift = s?.ride ? people.get(s.ride)?.car : null;
        v.x = s?.x ?? 0; v.z = s?.z ?? 0; v.incapacitated = !s || !!s.in || p.down;
        const h = v.holder;
        h.visible = !!s && !s.in && !inside;
        if (!h.visible) continue;
        const riding = s.car || s.ride, floor = onRoad(s.x, s.z) ? 0 : 0.4;
        h.position.set(s.x, floor + (riding ? 0 : s.y), s.z);
        for (const part of h.children) if (part !== v.tag) part.visible = !riding;
        v.tag.position.y = riding ? specOf(v.car ?? lift ?? { model: 'NormalCar1' }).H + (s.ride ? 1.1 : 0.6) : p.down ? 0.9 : 2.25;
        if (riding) continue;
        h.rotation.y = s.yaw;
        v.body.rotation.x = p.down ? -Math.PI / 2 : 0; v.body.position.y = p.down ? 0.25 : 0;
        setGait(v, Math.abs(s.v), !p.down && Math.abs(s.v) > 0.3, dt);
        v.mixer?.update(dt);
      }
      for (const [id, v] of people) if (!peers.some(p => p.id === id)) { scene.remove(v.holder); v.tag.material.map.dispose(); people.delete(id); }
      let moved = driven.size > 0;
      for (const c of vehicles.list) if (c.net && !driven.has(c)) { release(c); moved = true; }
      if (moved) vehicles.sync();
    },
    /** The car of a crewmate that stops close enough to get in. */
    liftAt(at) {
      return [...people.values()].find(v => v.car && Math.abs(v.car.speed) < 3 && Math.hypot(v.car.x - at.x, v.car.z - at.z) < (v.car.interactionRadius ?? 6)) ?? null;
    },
  };
}
