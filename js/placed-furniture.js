import * as THREE from './three.module.js';

const screenName = channel => channel ? 'TV broadcast ' + channel : 'TV broadcast';

export function setTvDisplay(unit, powered, channel) {
  for (const child of unit.children) {
    if (child.userData.tvChannel !== undefined) child.visible = powered && child.userData.tvChannel === channel;
  }
  const signal = unit.getObjectByName('TV power light');
  if (signal) signal.visible = powered;
}

export function createPlacedFurniture(pieces, broadcastTextures = [], arcadeTexture) {
  const room = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({color: 0x8b502e, roughness: .51});
  const dark = new THREE.MeshStandardMaterial({color: 0x303040, roughness: .8});
  const velvet = new THREE.MeshStandardMaterial({color: 0x3c968b, roughness: .73});
  const linen = new THREE.MeshStandardMaterial({color: 0xe5d6c5, roughness: .86});
  const display = new THREE.MeshStandardMaterial({color: 0x10151c, roughness: .22, metalness: .18});
  const broadcasts = broadcastTextures.map(map => new THREE.MeshBasicMaterial({map, toneMapped: false}));
  const arcade = arcadeTexture ? new THREE.MeshBasicMaterial({map: arcadeTexture, toneMapped: false}) : null;
  const indicator = new THREE.MeshBasicMaterial({color: 0x68e1ff});
  const books = new THREE.MeshStandardMaterial({color: 0xc08464, roughness: .63});
  function box(root, material, width, height, depth, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  }
  for (const {id, type, pose, powered, channel = 0} of pieces) {
    if (!pose) continue;
    const unit = new THREE.Group();
    unit.name = 'Furniture ' + id;
    unit.position.set(pose.x, 0, pose.z);
    unit.rotation.y = -pose.turn * Math.PI / 2;
    const part = (...args) => box(unit, ...args);
    switch (type) {
      case 'bed':
        part(wood, 1.45, .28, 2.07, 0, .23, 0);
        part(linen, 1.37, .21, 1.87, 0, .46, .052);
        part(velvet, 1.43, .085, 1.35, 0, .602, .27);
        part(wood, 1.45, .9, .1, 0, .51, -.985);
        part(velvet, 1.28, .44, .06, 0, .68, -.92);
        for (const x of [-.33, .33]) part(linen, .55, .11, .32, x, .62, -.65);
        break;
      case 'sofa':
        part(wood, 1.58, .12, .76, 0, .13, 0);
        part(velvet, 1.65, .29, .83, 0, .32, 0);
        part(velvet, 1.59, .49, .21, 0, .62, -.31);
        for (const x of [-.745, .745]) part(velvet, .16, .26, .75, x, .52, .03);
        for (const x of [-.314, .314]) part(velvet, .59, .11, .58, x, .49, .05);
        for (const x of [-.51, .52]) part(linen, .23, .24, .13, x, .66, -.16);
        break;
      case 'tv':
        part(wood, 1.28, .38, .46, 0, .24, 0);
        part(dark, 1.13, .25, .035, 0, .235, .219);
        part(wood, .21, .022, .026, 0, .26, .216);
        part(dark, .39, .035, .21, 0, .448, -.01);
        part(dark, .045, .17, .045, 0, .54, -.038);
        part(dark, 1.14, .65, .058, 0, .94, -.04);
        part(display, 1.088, .603, .013, 0, .95, -.005);
        if (broadcasts.length) {
          broadcasts.forEach((material, index) => {
            const screen = part(material, 1.074, .590, .004, 0, .95, .004);
            screen.name = screenName(index);
            screen.userData.tvChannel = index;
          });
          part(indicator, .022, .009, .008, .5, .63, -.002).name = 'TV power light';
          if (arcade) {
            const screen = part(arcade, 1.074, .590, .003, 0, .95, .01);
            screen.name = 'Pixel Arena screen';
            screen.visible = false;
          }
          setTvDisplay(unit, powered === true, channel);
        }
        break;
      case 'chair':
        part(wood, .86, .22, .83, 0, .17, 0);
        part(velvet, .86, .26, .83, 0, .4, 0);
        part(velvet, .9, .52, .22, 0, .7, -.33);
        for (const x of [-.369, .369]) part(velvet, .162, .28, .68, x, .55, .08);
        part(dark, .48, .117, .52, 0, .54, .05);
        break;
      case 'table':
        part(wood, 1.35, .115, .62, 0, .47, 0);
        for (const x of [-.48, .48]) part(dark, .087, .405, .48, x, .205, 0);
        part(books, .3, .034, .22, -.29, .545, .04);
        part(velvet, .2, .024, .16, .24, .54, -.09);
        break;
      case 'shelf':
        part(dark, 1.15, 1.45, .06, 0, .725, -.16);
        for (const x of [-.56, .56]) part(wood, .08, 1.45, .38, x, .725, 0);
        for (const y of [.06, .49, .91, 1.4]) part(wood, 1.12, .05, .38, 0, y, 0);
        for (const x of [-.4, -.3, .17, .29]) part(x > 0 ? velvet : books, .085, .29, .23, x, .675, 0);
        part(books, .3, .13, .24, -.31, 1, -.03);
        break;
      case 'ottoman':
        part(dark, .54, .2, .54, 0, .15, 0);
        part(velvet, .64, .26, .64, 0, .36, 0);
        part(wood, .64, .042, .64, 0, .237, 0);
        break;
    }
    room.add(unit);
  }
  return room;
}
