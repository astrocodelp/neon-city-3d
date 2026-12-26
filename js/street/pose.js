// What the hold-up adds to a body: hands up behind the counter, a phone held up in the street.
import * as THREE from '../three.module.js';

// Directions in the body's own frame: it faces +z and its left hand is at +x.
const POSES = {
  hands: [
    ['UpperArmL', 'LowerArmL', [0.8, 0.05, 0.3]], ['LowerArmL', 'PalmL', [0.05, 1, 0.15]],
    ['UpperArmR', 'LowerArmR', [-0.8, 0.05, 0.3]], ['LowerArmR', 'PalmR', [-0.05, 1, 0.15]],
  ],
  guard: [ // fists up before the chin
    ['UpperArmL', 'LowerArmL', [0.3, -0.75, 0.55]], ['LowerArmL', 'PalmL', [-0.35, 0.75, 0.55]],
    ['UpperArmR', 'LowerArmR', [-0.3, -0.75, 0.55]], ['LowerArmR', 'PalmR', [0.35, 0.75, 0.55]],
  ],
  aim: [ // both hands on a gun, straight ahead at eye height
    ['UpperArmR', 'LowerArmR', [0.12, -0.22, 0.95]], ['LowerArmR', 'PalmR', [0.3, 0.12, 0.94]],
    ['UpperArmL', 'LowerArmL', [-0.2, -0.24, 0.93]], ['LowerArmL', 'PalmL', [-0.45, 0.12, 0.86]],
  ],
  read: [['UpperArmL', 'LowerArmL', [0.1, -0.9, 0.42]], ['LowerArmL', 'PalmL', [-0.45, 0.5, 0.74]]], // a phone in the left hand
  film: [['UpperArmR', 'LowerArmR', [-0.25, -0.5, 0.85]], ['LowerArmR', 'PalmR', [0.35, 0.65, 0.7]]],
};

/** A pose laid over the animation: restore() before the mixer runs, apply(weight) after it. */
export function createArmPose(model, name) {
  const bones = POSES[name].map(([bone, next, way]) => ({
    bone: model.getObjectByName(bone), next: model.getObjectByName(next),
    way: new THREE.Vector3(...way).normalize(), kept: new THREE.Quaternion(), posed: false,
  })).filter(b => b.bone && b.next);
  const from = new THREE.Vector3(), to = new THREE.Vector3(), target = new THREE.Vector3();
  const body = new THREE.Quaternion(), own = new THREE.Quaternion(), turn = new THREE.Quaternion(), rest = new THREE.Quaternion();
  return {
    restore() {
      for (const b of bones) if (b.posed) { b.bone.quaternion.copy(b.kept); b.posed = false; }
    },
    apply(weight) {
      if (weight <= 0) return;
      model.updateWorldMatrix(true, true);
      model.getWorldQuaternion(body);
      // upper arm first: the forearm is aimed from where the elbow then is
      for (const b of bones) {
        b.bone.getWorldPosition(from);
        b.next.getWorldPosition(to).sub(from).normalize();
        turn.setFromUnitVectors(to, target.copy(b.way).applyQuaternion(body));
        turn.slerp(rest.identity(), 1 - Math.min(1, weight));
        b.bone.getWorldQuaternion(own).premultiply(turn);
        if (!b.posed) { b.kept.copy(b.bone.quaternion); b.posed = true; }
        b.bone.quaternion.copy(b.bone.parent.getWorldQuaternion(turn).invert().multiply(own));
        b.bone.updateWorldMatrix(false, true);
      }
    },
  };
}

// The phone, its red light and a yellow marker over the head, in one mesh and one draw call.
// Placed in the frame of the person holding it.
export function createCallerMark(scene) {
  const parts = [
    { size: [0.12, 0.22, 0.025], at: [-0.04, 1.5, 0.44], color: 0x11141c },
    { size: [0.1, 0.19, 0.006], at: [-0.04, 1.5, 0.424], color: 0x7fd8ff },        // the screen, to the filmer
    { size: [0.035, 0.035, 0.008], at: [-0.07, 1.57, 0.459], color: 0xff2a35 },    // recording, to you
    { size: [0.17, 0.17, 0.17], at: [0, 2.28, 0], color: 0xffe156, tip: true },    // easy to find across a street
  ];
  const positions = [], colors = [], color = new THREE.Color();
  for (const part of parts) {
    const box = new THREE.BoxGeometry(...part.size).toNonIndexed();
    if (part.tip) box.rotateX(Math.atan(Math.SQRT2)).rotateZ(Math.PI / 4).scale(1, 1.4, 1); // on its corner
    box.translate(...part.at);
    const points = box.attributes.position;
    color.setHex(part.color);
    for (let i = 0; i < points.count; i++) {
      positions.push(points.getX(i), points.getY(i), points.getZ(i));
      // the marker's faces differ a little, or it reads as a flat square
      const shade = part.tip ? 1 - (Math.floor(i / 6) % 3) * 0.22 : 1;
      colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
    box.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    follow(view) {
      mesh.visible = !!view;
      if (!view) return;
      mesh.position.copy(view.holder.position);
      mesh.rotation.y = view.holder.rotation.y;
    },
  };
}
