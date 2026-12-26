import * as T from './three.module.js';
import { prepareCharacter } from './material-fix.js';
import { SHOPS } from './commerce.js';
import { RING, SERVICES } from './services.js';
import { TARGETS } from './street/holdup.js';
import { versioned } from './asset-version.js';

// Name, role, body (number of the character model) and what they say when you walk up to them.
const WORKERS = {
  BEK_Studios: ['Inez', 'Studio coordinator', '06', 'One shift a day at the studio desk. It pays, and nobody asks questions.'],
  Nexus_Cafe: ['Tara', 'Barista', '05', 'You look like you need a coffee. Five dollars, and you walk out steadier.'],
  Neon_Bank: ['Jo', 'Teller', '08', 'You can pay your debt here, as much or as little as you like.'],
  After_Dark_Nightclub: ['Rhea', 'Host', '07', 'Welcome to Violet Hour. Rose light or ice light tonight? You choose.'],
  Neon_Motors_Garage: ['Mateo', 'Mechanic', '02', 'Leave the car outside. Rook decides what we build into it, and what you still owe.'],
  Police_Station: ['Dani', 'Desk officer', '18', 'Want to know where you stand with us? Ask at the desk.'],
  Neon_Casino: ['Remy', 'Floor attendant', '04', 'Walk up to any table. The house is patient.'],
  Astrocode_HQ: ['Ellis', 'Receptionist', '03', 'The diagnostics terminal is open to visitors.'],
  Player_Apartment: ['Sal', 'Caretaker', '04', 'It is not big, but the door locks. Get some sleep.'],
  Skyline_Loft: ['Drew', 'Concierge', '03', 'Best view in the building. The entry desk handles the papers.'],
  Garden_Flat: ['Noor', 'Caretaker', '08', 'Quiet street, good neighbours. The entry desk handles the papers.'],
  Switchback_Suite: ['Kit', 'Concierge', '02', 'The suite sells itself. The entry desk handles the papers.'],
  Daybreak_Market: ['Rin', 'Cashier', '06'], Prism_Strand_Salon: ['Yara', 'Stylist', '05'],
  Ironcomb_Barber: ['Vik', 'Barber', '04'], Meridian_Motors: ['Celia', 'Sales adviser', '07'],
  Ionworks_Armory: ['Quinn', 'Shopkeeper', '08'],
  Sunburst_Market: ['Omar', 'Cashier', '03', 'Fresh in from the yard. Bags are free.'],
  Meridian_Bank: ['Petra', 'Teller', '05', 'You can pay your debt here too.'],
  Neon_Gym: ['Bo', 'Trainer', '02', 'Twenty dollars, one hour, no excuses.'],
  Underground_Fight_Club: ['Saskia', 'Host', '07', 'Three rounds. Gloves stay on.'],
};
// The model files are numbered through: 02-16 walk the streets, 17 and 18 are the police, 24-28 work the night.
const person = body => versioned(`assets/models/Characters/NC7_${body > 23 ? 'Club' : body > 16 ? 'Police' : 'Pedestrian'}_${body}_001.glb`);
const idleOf = gltf => gltf.animations.find(clip => /^idle$/i.test(clip.name)) ?? gltf.animations[0];

// Guests: [body, x, z, turn, height, role]. They stand where nobody has to squeeze past.
const GUESTS = {
  // Two show dancers on the podiums, the DJ, five on the floor, two who talk, the bartender and the doorman. A role is a dance (js/club-dance.js).
  After_Dark_Nightclub: [['24', -3.55, -3.15, .5, .52, 'show'], ['25', 2, -3.15, -.35, .52, 'show'], ['11', -.78, -4.15, 0, .4, 'groove'],
    ['09', -2.1, -.7, .7, 0, 'high'], ['08', -1.0, -1.35, 2.6, 0, 'groove'], ['03', .3, -1.0, -.6, 0, 'high'], ['14', -1.9, .75, 1.9, 0, 'groove'], ['06', .75, .55, -2.2, 0, 'groove'],
    ['02', 4.9, 2.5, -2.2], ['12', 4.2, 3.1, 1.0], ['26', -5.22, .5, 1.57], ['27', 2, 4.15, 3.5]],
  // A croupier behind each table, players at the machines and the wheel, a doorman.
  Neon_Casino: [['28', -2.7, -1.62, 0], ['26', 2.8, -1.68, 0], ['12', -4.55, -2.55, 3.3], ['13', 4.75, -.3, -1.75], ['10', 4.05, .55, -2.7], ['27', 2.3, 4.1, 3.4]],
  Underground_Fight_Club: [['11', RING.boxer.x, RING.boxer.z, 0, RING.deck, 'boxer'],
    ['05', 4.75, -.75, -1.45, .37], ['09', 5.05, .35, -1.6, .37], ['14', 4.7, 1.35, -1.75, .37], ['08', 5.0, 2.4, -1.95, .37], ['12', 3.15, 3.35, -2.1]],
};
/** The people already in the room: [{ model, mixer, x, z }]. A model that fails to load is left out. */
export async function loadGuests(file, loader) {
  const loaded = await Promise.allSettled((GUESTS[file] ?? []).map(async ([body, x, z, turn, y = 0, role], i) => {
    const gltf = await loader.loadAsync(person(body));
    prepareCharacter(gltf.scene);
    gltf.scene.position.set(x, y, z);
    gltf.scene.rotation.y = turn;
    const mixer = new T.AnimationMixer(gltf.scene), idle = idleOf(gltf);
    if (idle) { mixer.clipAction(idle).play(); mixer.update(i * .7); } // not all in step
    return { model: gltf.scene, mixer, x, z, role };
  }));
  return loaded.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
}

export async function loadVenueWorker(loader, file) {
  try {
    const gltf = await loader.loadAsync(person(WORKERS[file]?.[2] ?? '04'));
    const model = gltf.scene;
    prepareCharacter(model);
    return {model, idle: idleOf(gltf)};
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
  const [name, role, , line] = WORKERS[door.file] ?? ['Lee', 'Attendant'];
  const candidates = [[-1.6, 3.1], [1.9, 3.0], [-2.3, 2.35], [2.1, 1.5], [0, -.5], [-1.8, .1]];
  // Where there is a counter to stand behind the clerk stands there, facing you over it.
  const behind = TARGETS[door.file]?.clerk ?? SERVICES[door.file]?.clerk;
  const [x, z] = behind ? [behind.x, behind.z] : candidates.find(([x,z]) => !blocked(x,z) &&
    Math.hypot(x - spawn.x, z - spawn.z) > 1.35 && (!SHOPS[door.file] ||
    Math.hypot(x - SHOPS[door.file].counter.x, z - SHOPS[door.file].counter.z) > .9)) ?? [spawn.x, spawn.z];
  asset.model.position.set(x, 0, z);
  asset.model.rotation.y = behind ? 0 : Math.atan2(spawn.x - x, spawn.z - z);
  const mixer = asset.idle ? new T.AnimationMixer(asset.model) : null;
  if (mixer) mixer.clipAction(asset.idle).play();
  const tip = line ?? 'Have a look around. I am at the counter when you are ready.';
  return {model: asset.model, mixer, name, role, tip, x, z};
}
