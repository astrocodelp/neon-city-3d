export const FURNITURE = {
  sofa: {label: 'Sofa upholstery', material: 'Sofa fabric', options: {
    original: ['Original'], jade: ['Deep jade', 0x146c62], rose: ['Dusty rose', 0xb05e74],
    ivory: ['Ivory', 0xe9d7b9], ink: ['Midnight blue', 0x253a68],
  }},
  rug: {label: 'Rug', material: 'Woven rug', options: {
    original: ['Original'], sage: ['Sage', 0x84976c], rust: ['Terracotta', 0xa44431],
    blue: ['Pacific blue', 0x387bb0], charcoal: ['Charcoal', 0x373947],
  }},
  wood: {label: 'Furniture wood', material: 'Walnut cabinetry', options: {
    original: ['Original'], oak: ['Honey oak', 0xbd8456], ebony: ['Dark ash', 0x373139],
    cherry: ['Red cherry', 0x863f2b],
  }},
};

export function readFurniture(value) {
  return Object.fromEntries(Object.entries(FURNITURE).map(([part, {options}]) => {
    const choice = value?.[part];
    return [part, Object.hasOwn(options, choice) ? choice : 'original'];
  }));
}

const originalColors = new WeakMap();
const byMaterial = new Map(Object.entries(FURNITURE).map(([part, item]) => [item.material, part]));

export function applyFurniture(model, choices) {
  const applied = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      const part = byMaterial.get(material.name);
      if (!part || applied.has(material)) continue;
      applied.add(material);
      if (!originalColors.has(material)) originalColors.set(material, material.color.clone());
      const color = FURNITURE[part].options[choices[part]][1];
      if (color === undefined) material.color.copy(originalColors.get(material));
      else material.color.setHex(color);
    }
  });
}
