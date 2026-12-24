import * as THREE from './three.module.js';
import { buildingName } from './building-names.js';
import { ARMORY, BARBER, DEALER, MARKET, SALON, SHOPS, SUNBURST } from './commerce.js';
import { GYM, isService, PIT, SERVICES } from './services.js';
import { drawPortrait } from './portrait.js';
import { versioned } from './asset-version.js';

export async function createShopRoom(file, loader) {
  const room = new THREE.Group(), place = SHOPS[file] ?? SERVICES[file];
  const accent = new THREE.MeshStandardMaterial({color: place.color, roughness: .45});
  const wall = new THREE.MeshStandardMaterial({color: 0x323139});
  const floor = new THREE.MeshStandardMaterial({color: 0x232735, roughness: .67});
  const wood = new THREE.MeshStandardMaterial({color: 0x733f33, roughness: .56});
  const metal = new THREE.MeshStandardMaterial({color: 0x303841, roughness: .32, metalness: .48});
  const paper = new THREE.MeshStandardMaterial({color: 0xe3dbc4});
  const light = new THREE.MeshBasicMaterial({color: 0xffe6c7});
  const produce = [accent, paper, wood];
  function box(material, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    room.add(mesh);
    return mesh;
  }
  box(floor, 0, -.08, 0, 11.4, .16, 9.3);
  box(wall, 0, 3.38, 0, 11.5, .16, 9.3);
  for (const x of [-5.66, 5.66]) box(wall, x, 1.6, 0, .16, 3.4, 9.3);
  for (const z of [-4.64, 4.64]) box(wall, 0, 1.6, z, 11.4, 3.4, .18);
  for (const x of [-3.3, 3.3]) box(light, x, 3.25, -.3, .12, .06, 5.9);
  box(accent, 0, .018, 3.3, 1.6, .02, .035);
  box(accent, place.counter.x, .018, place.counter.z, .9, .02, .05);
  const sign = document.createElement('canvas');
  sign.width = 512; sign.height = 96;
  const ctx = sign.getContext('2d');
  ctx.fillStyle = '#1b1427'; ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#ffe7d2'; ctx.textAlign = 'center'; ctx.font = 'bold 43px system-ui';
  ctx.fillText(buildingName(file).toUpperCase(), 256, 63, 480);
  const banner = new THREE.CanvasTexture(sign);
  banner.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshBasicMaterial({map: banner, toneMapped: false});
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.3, .81), signMat);
  signMesh.position.set(0, 2.6, -4.51);
  room.add(signMesh);

  if (file === MARKET || file === SUNBURST) {
    for (const z of [-1.7, 1.0]) {
      for (const y of [.26, .72, 1.19]) box(wood, -2.8, y, z, 2.72, .1, .84);
      box(metal, -2.8, .77, z - .41, 2.72, 1.5, .09);
      for (let i = 0; i < 12; i++) {
        const x = -3.85 + i % 6 * .42;
        const y = .45 + Math.floor(i / 6) * .46;
        box(produce[i % 3], x, y, z + .16, .26, .22, .31);
      }
    }
    box(wood, 2.5, .5, -2.36, 3.1, 1, .85);
    box(paper, 2.5, 1.025, -2.36, 3.18, .09, .93);
    box(metal, 2.96, 1.24, -2.29, .46, .30, .25);
  }

  if (isService(file)) {
    box(wood, 0, .5, place.desk, 2.6, 1, .6);
    box(accent, 0, 1.03, place.desk, 2.7, .06, .7);
    if (file === GYM) {
      const mat = new THREE.MeshStandardMaterial({color: 0x24506b, roughness: .9});
      box(mat, -3.4, .03, 1.2, 3.2, .06, 2.4);
      for (const x of [-4.9, 4.9]) box(metal, x, .55, -2.6, .5, 1.1, 2.6);
      for (let i = 0; i < 5; i++) for (const x of [-4.9, 4.9]) box(accent, x, 1.18, -3.6 + i * .5, .42, .16, .16);
      box(wood, 3.4, .45, 1.2, .5, .14, 1.7);
      for (const z of [.7, 1.7]) box(metal, 3.4, .2, z, .42, .4, .1);
      for (const x of [2.7, 4.1]) box(metal, x, .6, .55, .08, 1.2, .08);
      box(metal, 3.4, 1.18, .55, 2.0, .05, .05);
      for (const x of [2.55, 4.25]) box(accent, x, 1.18, .55, .12, .46, .46);
    } else if (file === PIT) {
      // A small ring on the left, with room to walk round it.
      box(metal, -3.35, .2, 1.1, 3.4, .4, 3.4);
      box(paper, -3.35, .42, 1.1, 3.1, .04, 3.1);
      for (const x of [-4.9, -1.8]) for (const z of [-.45, 2.65]) box(accent, x, .95, z, .12, 1.5, .12);
      for (const y of [.9, 1.25, 1.6]) {
        for (const z of [-.45, 2.65]) box(accent, -3.35, y, z, 3.1, .04, .04);
        for (const x of [-4.9, -1.8]) box(accent, x, y, 1.1, .04, .04, 3.1);
      }
      for (const [x, z] of [[4.6, -1.2], [4.6, .1], [4.4, 1.5]]) box(wood, x, .4, z, .9, .8, .9);
    } else {
      for (const x of [-2.6, 2.6]) box(wall, x, 1.65, place.desk, 2.4, 3.3, .3);
      for (let i = 0; i < 8; i++) box(metal, -1.05 + i * .3, 1.7, place.desk, .03, 1.3, .03);
      box(metal, 0, 1.4, -4.44, 2.0, 2.0, .16);
      box(accent, 0, 1.4, -4.33, .5, .5, .08);
      for (const x of [-4.4, 4.4]) box(wood, x, .28, 1.4, .6, .5, 2.2);
    }
  }

  if (file === SALON || file === BARBER) {
    const portrait = document.createElement('canvas');
    portrait.width = portrait.height = 256;
    const map = new THREE.CanvasTexture(portrait);
    map.colorSpace = THREE.SRGBColorSpace;
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.64, 1.64), new THREE.MeshBasicMaterial({map, toneMapped: false}));
    mirror.position.set(.1, 1.43, -3.98);
    room.add(mirror);
    room.userData.showAppearance = commerce => {
      drawPortrait(portrait, commerce);
      map.needsUpdate = true;
    };
    for (const x of [-2.9, 3.0]) {
      box(metal, x, .23, -2.72, .55, .34, .55);
      box(accent, x, .63, -2.72, .94, .34, .89);
      box(accent, x, .95, -3.03, .86, .65, .25);
      box(wood, x, .83, -3.98, 1.43, .24, .61);
      box(light, x, 1.75, -4.42, 1.3, .06, .10);
    }
    box(wood, .1, .52, -3.79, 1.84, .96, .59);
    box(accent, .1, 1.02, -3.72, 1.96, .1, .68);
  }

  if (file === ARMORY) {
    box(metal, 0, .49, -3.06, 3.3, .98, .95);
    box(paper, 0, 1.025, -3.06, 3.4, .09, 1.05);
    for (const x of [-3.1, 3.1]) {
      box(wood, x, .75, -2.5, 1.5, 1.50, .6);
      box(accent, x, 1.525, -2.5, 1.55, .08, .62);
    }
  }

  if (file === DEALER) {
    for (const x of [-2.85, 2.85]) {
      box(metal, x, .105, -1.61, 2.53, .21, 4.0);
      box(accent, x, .05, .42, 2.52, .1, .045);
    }
    box(wood, 0, .51, -3.82, 2.14, 1.02, .76);
    box(accent, 0, 1.08, -3.82, 2.2, .12, .83);
    const {OLD_CARS, bakeVehicle} = await import('./vehicle-fleet.js');
    if (!OLD_CARS) for (const [model, x, paint] of [['NormalCar1', -2.85, 0x173f86], ['SportsCar', 2.85, 0xa3141c]]) {
      const car = bakeVehicle(model, paint);
      car.scale.setScalar(.78);
      car.position.set(x, .21, -1.61);
      car.rotation.y = -Math.PI / 2; // nose to the customers
      room.add(car);
    }
    // The other three stand on wall shelves as quarter-size models.
    for (const [model, x, paint] of OLD_CARS ? [] : [['BoxTruck', -3.3, 0xc9ccd2], ['Compact', 2.95, 0x2f8f83], ['Bike', 4.1, 0xa3141c]]) {
      const small = bakeVehicle(model, paint);
      small.scale.setScalar(.25);
      small.position.set(x, 1.65, -4.23);
      room.add(small);
    }
    for (const x of [-3.4, 3.4]) box(metal, x, 1.62, -4.25, 2.2, .06, .62);
    const {VehicleFactory} = await import('./agents.js');
    const displays = await Promise.allSettled((OLD_CARS ? ['NormalCar1', 'SportsCar'] : []).map(model =>
      loader.loadAsync(versioned('assets/models/Vehicles/' + model + '.glb'))));
    displays.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      const car = result.value.scene;
      VehicleFactory.bodyToRoot(car);
      car.scale.setScalar(.78);
      car.position.set(index ? 2.85 : -2.85, .21, -1.61);
      car.rotation.y = -Math.PI / 2;
      room.add(car);
    });
  }
  return room;
}
