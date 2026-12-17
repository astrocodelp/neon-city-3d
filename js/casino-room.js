import * as THREE from './three.module.js';
import { CASINO_STATIONS } from './casino.js';

export function createCasinoRoom() {
  const room = new THREE.Group();
  const floor = new THREE.MeshStandardMaterial({color: 0x151526, roughness: .7});
  const wall = new THREE.MeshStandardMaterial({color: 0x27203c});
  const gold = new THREE.MeshStandardMaterial({color: 0xc78a4b, metalness: .35, roughness: .4});
  const felt = new THREE.MeshStandardMaterial({color: 0x196452});
  const neon = new THREE.MeshBasicMaterial({color: 0xffa350});
  const screen = new THREE.MeshBasicMaterial({color: 0x42dcc7});
  function box(material, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    room.add(mesh);
  }
  box(floor, 0, -.1, 0, 12, .2, 10);
  box(wall, 0, 3.5, 0, 12, .2, 10);
  box(wall, 0, 1.7, -4.85, 12, 3.6, .2);
  box(wall, 0, 1.7, 4.85, 12, 3.6, .2);
  for (const x of [-5.85, 5.85]) box(wall, x, 1.7, 0, .2, 3.6, 10);
  box(neon, 0, 2.85, -4.7, 9.8, .055, .05);
  for (const x of [-4.35, -3.3, -2.25]) {
    box(wall, x, .85, -3.75, .78, 1.7, .75);
    box(screen, x, 1.36, -3.36, .55, .34, .045);
    box(gold, x, .88, -3.3, .8, .075, .37);
  }
  for (const x of [-2.7, 2.7]) {
    box(gold, x, .44, -.65, .35, .88, .4);
    box(gold, x, .9, -.65, 2.5, .2, 1.5);
    box(felt, x, 1.015, -.65, 2.26, .04, 1.26);
    for (let i = -1; i <= 1; i++) box(neon, x + i * .24, 1.06, -.8, .075, .035, .075);
  }
  for (const {game, label, x, z} of CASINO_STATIONS) {
    const sign = document.createElement('canvas');
    sign.width = 256;
    sign.height = 64;
    const context = sign.getContext('2d');
    context.fillStyle = '#211527';
    context.fillRect(0, 0, 256, 64);
    context.strokeStyle = '#ffb861';
    context.lineWidth = 4;
    context.strokeRect(2, 2, 252, 60);
    context.font = 'bold 34px system-ui';
    context.textAlign = 'center';
    context.fillStyle = '#ffe1b6';
    context.fillText(label.toUpperCase(), 128, 44);
    const map = new THREE.CanvasTexture(sign);
    map.colorSpace = THREE.SRGBColorSpace;
    const marker = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, .55),
      new THREE.MeshBasicMaterial({map, toneMapped: false, side: THREE.DoubleSide}),
    );
    marker.position.set(x, game === 'slots' ? 2.25 : 2.15, z - .95);
    room.add(marker);
    box(neon, x, .014, z, 1.05, .02, .05);
  }
  box(neon, 0, .025, 3.15, 1.8, .025, .05);
  return room;
}
