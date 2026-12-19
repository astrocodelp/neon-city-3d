import * as T from './three.module.js';
import { prepareCharacter } from './material-fix.js';
import { SHOPS } from './commerce.js';
import { versioned } from './asset-version.js';

const WORKERS = {
  BEK_Studios: ['Inez', 'Studio coordinator'], Nexus_Cafe: ['Tara', 'Barista'],
  Neon_Bank: ['Jo', 'Teller'], After_Dark_Nightclub: ['Rhea', 'Host'],
  Neon_Motors_Garage: ['Mateo', 'Mechanic'], Police_Station: ['Dani', 'Desk officer'],
  Neon_Casino: ['Remy', 'Floor attendant'], Astrocode_HQ: ['Ellis', 'Receptionist'],
  Player_Apartment: ['Sal', 'Caretaker'], Skyline_Loft: ['Drew', 'Concierge'],
  Garden_Flat: ['Noor', 'Caretaker'], Switchback_Suite: ['Kit', 'Concierge'],
  Daybreak_Market: ['Rin', 'Cashier'], Prism_Strand_Salon: ['Yara', 'Stylist'],
  Ironcomb_Barber: ['Vik', 'Barber'], Meridian_Motors: ['Celia', 'Sales adviser'],
  Ionworks_Armory: ['Quinn', 'Shopkeeper'],
};

export async function loadVenueWorker(loader) {
  try {
    const gltf = await loader.loadAsync(versioned('assets/models/Characters/NC7_Pedestrian_04_001.glb'));
    const model = gltf.scene;
    prepareCharacter(model);
    return {model, idle: gltf.animations.find(clip => /^idle$/i.test(clip.name)) ?? gltf.animations[0]};
  } catch {
    const model = new T.Group();
    const body = new T.Mesh(new T.CapsuleGeometry(.25, .64, 4, 10), new T.MeshStandardMaterial({color: 0x506f80}));
    const head = new T.Mesh(new T.SphereGeometry(.17, 10, 8), new T.MeshStandardMaterial({color: 0xbd8a70}));
    body.position.y = .8;
    head.position.y = 1.49;
    model.add(body, head);
    return {model};
  }
}

export function placeVenueWorker(door, asset, spawn, blocked) {
  const [name, role] = WORKERS[door.file] ?? ['Lee', 'Attendant'];
  const candidates = [[-1.6, 3.1], [1.9, 3.0], [-2.3, 2.35], [2.1, 1.5], [0, -.5], [-1.8, .1]];
  const [x, z] = candidates.find(([x,z]) => !blocked(x,z) &&
    Math.hypot(x - spawn.x, z - spawn.z) > 1.35 && (!SHOPS[door.file] ||
    Math.hypot(x - SHOPS[door.file].counter.x, z - SHOPS[door.file].counter.z) > .9)) ?? [spawn.x, spawn.z];
  asset.model.position.set(x, 0, z);
  asset.model.rotation.y = Math.atan2(spawn.x - x, spawn.z - z);
  const mixer = asset.idle ? new T.AnimationMixer(asset.model) : null;
  if (mixer) mixer.clipAction(asset.idle).play();
  const tip = SHOPS[door.file] ? 'The marked counter opens the shop.' : door.action + '. Follow the floor light to find the exit.';
  return {model: asset.model, mixer, name, role, tip, x, z};
}
