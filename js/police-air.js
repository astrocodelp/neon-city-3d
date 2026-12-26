// Police helicopter simulation. The core uses plain objects and injected random/view functions,
// so it runs without WebGL; createHelicopterViews is the optional procedural rendering adapter.
export const MAX_HELICOPTERS = 2;
export const ORBIT_ALTITUDE = 30;
export const MIN_ALTITUDE = 18;
export const WORLD_LIMIT = 175;
export const AIM_TIME = 1.2;
export const SIGHT_RANGE = 45;
export const SHOT_RANGE = 42;
// Hiding: a crew needs a moment to pick somebody out, and it only knows where it last saw them. After
// LOSE_AFTER unseen seconds it circles that place, wider and wider, and sees less far.
export const NOTICE_TIME = 0.7;
export const LOSE_AFTER = 1.5;
export const SEARCH_RANGE = 32;

const SPAWN_DISTANCE = 70;
const ORBIT_SPEED = 22;
const LEAVE_SPEED = 25;
const BEAM = 0.12;               // radius of the light on the ground for each metre of beam
const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const approach = (value, target, amount) => value + clamp(target - value, -amount, amount);
const wantedForStars = stars => stars >= 5 ? 2 : stars >= 4 ? 1 : 0;

export function createPoliceAir({ spawn = null, random = Math.random } = {}) {
  const helicopters = [];
  let nextId = 1;
  let time = 0;
  let summonTimer = 0;
  let lastPlayer = null;
  let lastStars = 0;
  let known = null;   // where the crews last saw the player
  let unseen = 0;

  function spawnHelicopter(player, slot) {
    // Opposing initial bearings keep the two-ship flight from stacking. At a world edge, try
    // other bearings before falling back to a clamped position rather than spawning in the player.
    const initial = random() * TAU + slot * Math.PI;
    let point = null;
    for (let attempt = 0; attempt < 32; attempt++) {
      const angle = initial + attempt * TAU / 32;
      const candidate = {
        x: player.x + Math.cos(angle) * SPAWN_DISTANCE,
        z: player.z + Math.sin(angle) * SPAWN_DISTANCE,
      };
      if (Math.abs(candidate.x) <= WORLD_LIMIT && Math.abs(candidate.z) <= WORLD_LIMIT) {
        point = candidate;
        break;
      }
    }
    point ||= {
      x: clamp(player.x + Math.cos(initial) * SPAWN_DISTANCE, -WORLD_LIMIT, WORLD_LIMIT),
      z: clamp(player.z + Math.sin(initial) * SPAWN_DISTANCE, -WORLD_LIMIT, WORLD_LIMIT),
    };
    const heli = {
      id: nextId++, x: point.x, y: ORBIT_ALTITUDE, z: point.z,
      heading: Math.atan2(player.x - point.x, player.z - point.z),
      rotor: 0, mode: 'orbit', cooldown: 0, aim: 0,
      searchlight: { x: player.x, y: player.y || 0, z: player.z },
      phase: Math.atan2(point.z - player.z, point.x - player.x),
      turn: slot % 2 === 0 ? 1 : -1,
      age: 0, glimpse: 0, leaveFor: 0, away: null, view: null,
    };
    heli.view = spawn ? spawn(heli) : null;
    helicopters.push(heli);
    return heli;
  }

  function despawn(heli) {
    heli.view?.dispose?.();
    heli.view = null;
    const index = helicopters.indexOf(heli);
    if (index >= 0) helicopters.splice(index, 1);
  }

  function leave(heli, player) {
    if (heli.mode === 'leave') return;
    heli.mode = 'leave';
    heli.aim = 0;
    heli.leaveFor = 0;
    let dx = heli.x - player.x;
    let dz = heli.z - player.z;
    const length = Math.hypot(dx, dz) || 1;
    if (length === 1 && dx === 0 && dz === 0) {
      dx = Math.sin(heli.heading);
      dz = Math.cos(heli.heading);
    }
    heli.away = { x: dx / length, z: dz / length };
  }

  function maintain(stars, player) {
    const wanted = Math.max(wantedForStars(stars), summonTimer > 0 ? 1 : 0);
    let orbiting = helicopters.filter(heli => heli.mode === 'orbit');
    // A ship already climbing out can resume duty if the wanted level rises again.
    while (orbiting.length < wanted) {
      const returning = helicopters.find(heli => heli.mode === 'leave');
      if (!returning) break;
      returning.mode = 'orbit';
      returning.away = null;
      returning.leaveFor = 0;
      orbiting.push(returning);
    }
    if (orbiting.length > wanted) {
      orbiting.sort((a, b) => distance(b, player) - distance(a, player));
      for (const heli of orbiting.slice(wanted)) leave(heli, player);
    }
    orbiting = helicopters.filter(heli => heli.mode === 'orbit');
    while (orbiting.length < wanted) {
      orbiting.push(spawnHelicopter(player, orbiting.length));
    }
  }

  function steer(heli, vx, vz, dt) {
    if (Math.hypot(vx, vz) < 1e-8) return;
    const wanted = Math.atan2(vx, vz);
    const error = wrap(wanted - heli.heading);
    heli.heading = wrap(heli.heading + clamp(error, -2.8 * dt, 2.8 * dt));
  }

  function moveOrbit(heli, player, stars, dt) {
    const radius = (stars >= 5 ? 16 : 20) + clamp((unseen - LOSE_AFTER) * 1.5, 0, 18);
    heli.phase += heli.turn * (stars >= 5 ? 0.55 : 0.45) * dt;
    const target = {
      x: clamp(player.x + Math.cos(heli.phase) * radius, -WORLD_LIMIT, WORLD_LIMIT),
      z: clamp(player.z + Math.sin(heli.phase) * radius, -WORLD_LIMIT, WORLD_LIMIT),
    };
    const dx = target.x - heli.x;
    const dz = target.z - heli.z;
    const length = Math.hypot(dx, dz);
    const step = Math.min(length, ORBIT_SPEED * dt);
    if (length > 1e-8) {
      heli.x += dx / length * step;
      heli.z += dz / length * step;
      steer(heli, dx, dz, dt);
    }
    heli.y = Math.max(MIN_ALTITUDE, approach(heli.y, ORBIT_ALTITUDE, 8 * dt));
  }

  function moveAway(heli, player, dt) {
    heli.leaveFor += dt;
    heli.x += heli.away.x * LEAVE_SPEED * dt;
    heli.z += heli.away.z * LEAVE_SPEED * dt;
    heli.y = Math.max(MIN_ALTITUDE, approach(heli.y, 40, 6 * dt));
    steer(heli, heli.away.x, heli.away.z, dt);
    // The timeout also handles a ship whose outward route meets the world boundary.
    if (distance(heli, player) >= 115 || heli.leaveFor >= 12) despawn(heli);
  }

  function hitChance(player) {
    const speed = Math.abs(player.speed || 0);
    return clamp(0.45 + (speed < 2 ? 0.2 : 0) - (speed > 9 ? 0.3 : 0), 0.1, 0.9);
  }

  // `radio`: officers on the ground can see the player and tell the crews where.
  function update(dt, { stars = 0, player, losBlocked = null, radio = false } = {}) {
    dt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (!player) return { seen: false, shots: [], count: helicopters.length, state: 'clear' };
    lastPlayer = player;
    lastStars = stars;
    time += dt;
    summonTimer = Math.max(0, summonTimer - dt);
    maintain(stars, player);

    const active = stars >= 4;
    if (!known || !active || radio) { known = { x: player.x, z: player.z }; unseen = 0; }
    const searching = unseen > LOSE_AFTER;

    const result = { seen: false, shots: [], count: helicopters.length, state: 'clear' };
    for (const heli of [...helicopters]) {
      heli.age += dt;
      heli.rotor += dt * 28;
      if (heli.mode === 'leave') {
        moveAway(heli, player, dt);
        continue;
      }
      moveOrbit(heli, known, stars, dt);
      const horizontal = distance(heli, player);
      const clearLOS = horizontal <= (searching ? SEARCH_RANGE : SIGHT_RANGE) && !(losBlocked && losBlocked(heli, player));
      heli.glimpse = clamp(heli.glimpse + (clearLOS ? dt : -2 * dt), 0, NOTICE_TIME);
      if (active && clearLOS && (!searching || heli.glimpse >= NOTICE_TIME)) result.seen = true;

      const previousCooldown = heli.cooldown;
      heli.cooldown = Math.max(0, heli.cooldown - dt);
      const canShoot = active && horizontal <= SHOT_RANGE && clearLOS && (!searching || result.seen);
      if (!canShoot || heli.cooldown > 0) {
        heli.aim = 0;
        continue;
      }
      // If the cooldown ends partway through this tick, only the remainder is aiming time.
      heli.aim += Math.max(0, dt - previousCooldown);
      if (heli.aim + 1e-9 >= AIM_TIME) {
        heli.aim = 0;
        heli.cooldown = stars >= 5 ? 1.6 : 2.2;
        result.shots.push({
          heli,
          damage: stars >= 5 ? 9 : 6,
          hit: random() < hitChance(player),
          from: { x: heli.x, y: heli.y, z: heli.z },
        });
      }
    }

    if (result.seen) { known = { x: player.x, z: player.z }; unseen = 0; } else if (active) unseen += dt;
    const lost = unseen > LOSE_AFTER;
    result.lost = lost && !searching && helicopters.length > 0;
    for (const heli of helicopters) {
      // The light shows what the crew looks at: the player, or a slow sweep round the last sighting.
      const sweep = lost ? 9 : 0, angle = time * 0.7 * heli.turn;
      heli.searchlight = { x: known.x + Math.cos(angle) * sweep, y: 0, z: known.z + Math.sin(angle) * sweep };
      heli.x = clamp(heli.x, -WORLD_LIMIT, WORLD_LIMIT);
      heli.z = clamp(heli.z, -WORLD_LIMIT, WORLD_LIMIT);
      heli.y = Math.max(MIN_ALTITUDE, heli.y);
      heli.view?.sync?.(heli, time);
    }
    result.count = helicopters.length;
    result.state = !active ? 'clear' : result.seen ? 'pursuit' : 'search';
    return result;
  }

  // Timed override for the HELICOPTER cheat: keep at least one ship on station even at zero
  // stars. Once the timer expires, normal wanted-level staffing decides whether it stays.
  function summon(seconds = 30) {
    const duration = Number(seconds);
    summonTimer = Math.max(0, Number.isFinite(duration) ? duration : 0);
    if (summonTimer > 0 && lastPlayer) maintain(lastStars, lastPlayer);
  }

  function clear() {
    for (const heli of [...helicopters]) despawn(heli);
    time = 0;
    summonTimer = 0;
    lastPlayer = null;
    lastStars = 0;
    known = null;
    unseen = 0;
  }

  function reset() {
    clear();
    nextId = 1;
  }

  return {
    update, clear, reset, summon,
    get helicopters() { return helicopters; },
    get count() { return helicopters.length; },
  };
}

// Two reusable low-poly helicopters, built entirely from injected THREE primitives. The holder
// stays world-aligned so the searchlight can point at a world target; only the aircraft turns.
export function createHelicopterViews({ scene, THREE, size = MAX_HELICOPTERS }) {
  const pool = [];
  const bodyGeometry = new THREE.SphereGeometry(1, 8, 5);
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const boomGeometry = new THREE.CylinderGeometry(0.16, 0.3, 4.5, 6);
  const hubGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.25, 8);
  const coneGeometry = new THREE.ConeGeometry(1, 1, 16, 1, true);
  coneGeometry.translate(0, -0.5, 0); // apex at the helicopter, open base below it

  const dark = new THREE.MeshStandardMaterial({ color: 0x111820, roughness: 0.65, flatShading: true });
  const white = new THREE.MeshStandardMaterial({ color: 0xdde7ef, roughness: 0.55, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18364c, roughness: 0.2, metalness: 0.25, flatShading: true });
  const rotorMaterial = new THREE.MeshStandardMaterial({ color: 0x14191f, roughness: 0.8 });
  const redMaterial = new THREE.MeshBasicMaterial({ color: 0xff2038, toneMapped: false });
  const blueMaterial = new THREE.MeshBasicMaterial({ color: 0x2670ff, toneMapped: false });
  const coneMaterial = new THREE.MeshBasicMaterial({
    color: 0xc9e8ff, transparent: true, opacity: 0.035, depthWrite: false,
    side: THREE.FrontSide, blending: THREE.AdditiveBlending, // from inside the beam there is nothing to see through
  });
  const poolGeometry = new THREE.CircleGeometry(1, 24);
  poolGeometry.rotateX(-Math.PI / 2);
  const poolMaterial = new THREE.MeshBasicMaterial({ color: 0xc9e8ff, transparent: true, opacity: 0.018, depthWrite: false, blending: THREE.AdditiveBlending });

  function box(parent, name, material, scale, position) {
    const mesh = new THREE.Mesh(boxGeometry, material);
    mesh.name = name;
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }

  for (let i = 0; i < size; i++) {
    const holder = new THREE.Group();
    holder.name = 'police_helicopter';
    const craft = new THREE.Group();
    craft.name = 'police_helicopter_body';
    holder.add(craft);

    const body = new THREE.Mesh(bodyGeometry, white);
    body.name = 'fuselage';
    body.scale.set(1.15, 0.9, 2.05);
    craft.add(body);
    const cabin = new THREE.Mesh(bodyGeometry, glass);
    cabin.name = 'cabin';
    cabin.scale.set(0.95, 0.65, 0.9);
    cabin.position.set(0, 0.15, 1.25);
    craft.add(cabin);
    box(craft, 'police_stripe', dark, [2.15, 0.25, 2.4], [0, -0.25, 0]);

    const boom = new THREE.Mesh(boomGeometry, dark);
    boom.name = 'tail_boom';
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 0.15, -3.6);
    craft.add(boom);
    box(craft, 'tail_fin', white, [0.12, 1.25, 0.8], [0, 0.75, -5.65]);

    for (const side of [-1, 1]) {
      box(craft, 'skid', dark, [0.14, 0.14, 3.8], [side * 1.05, -1.35, 0]);
      box(craft, 'skid_strut', dark, [0.12, 0.85, 0.12], [side * 0.85, -0.9, 0.9]);
      box(craft, 'skid_strut', dark, [0.12, 0.85, 0.12], [side * 0.85, -0.9, -0.9]);
    }

    const mainRotor = new THREE.Group();
    mainRotor.name = 'main_rotor';
    mainRotor.position.y = 1.25;
    const hub = new THREE.Mesh(hubGeometry, rotorMaterial);
    mainRotor.add(hub);
    box(mainRotor, 'main_blade', rotorMaterial, [0.16, 0.05, 8.5], [0, 0.12, 0]);
    const crossBlade = box(mainRotor, 'main_blade', rotorMaterial, [0.16, 0.05, 8.5], [0, 0.12, 0]);
    crossBlade.rotation.y = Math.PI / 2;
    craft.add(mainRotor);

    const tailRotor = new THREE.Group();
    tailRotor.name = 'tail_rotor';
    tailRotor.position.set(0.28, 0.4, -5.55);
    box(tailRotor, 'tail_blade', rotorMaterial, [0.06, 2, 0.12], [0, 0, 0]);
    const tailCross = box(tailRotor, 'tail_blade', rotorMaterial, [0.06, 2, 0.12], [0, 0, 0]);
    tailCross.rotation.x = Math.PI / 2;
    craft.add(tailRotor);

    const red = new THREE.Mesh(bodyGeometry, redMaterial);
    red.name = 'red_strobe';
    red.scale.setScalar(0.16);
    red.position.set(-0.85, 0.75, 0);
    const blue = new THREE.Mesh(bodyGeometry, blueMaterial);
    blue.name = 'blue_strobe';
    blue.scale.setScalar(0.16);
    blue.position.set(0.85, 0.75, 0);
    craft.add(red, blue);

    const searchlight = new THREE.Mesh(coneGeometry, coneMaterial);
    searchlight.name = 'searchlight_cone';
    searchlight.renderOrder = 2;
    holder.add(searchlight);
    const lit = new THREE.Mesh(poolGeometry, poolMaterial);
    lit.name = 'searchlight_ground';
    holder.add(lit);
    holder.visible = false;
    scene.add(holder);
    pool.push({
      holder, craft, mainRotor, tailRotor, red, blue, searchlight, lit, used: false,
      direction: new THREE.Vector3(), down: new THREE.Vector3(0, -1, 0),
    });
  }

  function spawn(heli) {
    const slot = pool.find(candidate => !candidate.used);
    if (!slot) return null;
    slot.used = true;
    slot.holder.visible = true;
    const view = {
      sync(current, t = 0) {
        slot.holder.position.set(current.x, current.y, current.z);
        slot.craft.rotation.y = current.heading;
        slot.mainRotor.rotation.y = current.rotor;
        slot.tailRotor.rotation.x = current.rotor * 1.7;
        const redOn = Math.floor(t * 5) % 2 === 0;
        slot.red.visible = redOn;
        slot.blue.visible = !redOn;
        const target = current.searchlight || { x: current.x, y: 0, z: current.z };
        slot.direction.set(target.x - current.x, target.y - current.y, target.z - current.z);
        const length = Math.max(0.1, slot.direction.length());
        slot.searchlight.quaternion.setFromUnitVectors(slot.down, slot.direction.normalize());
        slot.searchlight.scale.set(length * BEAM, length, length * BEAM);
        slot.lit.position.set(target.x - current.x, 0.46 - current.y, target.z - current.z); // just over the pavement
        slot.lit.scale.setScalar(length * BEAM);
        slot.searchlight.visible = slot.lit.visible = current.mode === 'orbit';
      },
      dispose() {
        slot.used = false;
        slot.holder.visible = false;
      },
    };
    view.sync(heli, 0);
    return view;
  }

  return { spawn, pool };
}
