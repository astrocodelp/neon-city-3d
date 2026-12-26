// What the graphics chip's name says about it: a first preset, a name for people, and how far a
// measurement may go. Pure, tested in tests/gpu-profile.test.mjs. The name only starts the game on
// something sensible; js/auto-quality.js then measures the device itself.

// First match wins. Tier is the preset to start with.
export const GPU_TABLE = [
  [/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i, 'very-low', 'software'],
  [/vangogh|amd custom gpu 0?(405|932)|steam ?deck/i, 'medium', 'deck'],
  [/snapdragon\S* x\b|adreno\D*x\d/i, 'medium', 'adreno'],
  [/adreno\D*(8[2-9]\d|7[3-9]\d)/i, 'medium', 'adreno'],
  [/adreno\D*(8\d\d|7[0-2]\d|6[4-9]\d)/i, 'low', 'adreno'],
  [/adreno/i, 'very-low', 'adreno'],
  [/immortalis|mali-g(71[05]|72[05]|925)/i, 'medium', 'mali'],
  [/mali-g(7[678]|68|61[05])/i, 'low', 'mali'], [/mali/i, 'very-low', 'mali'],
  [/xclipse 9/i, 'medium', 'xclipse'], [/xclipse/i, 'low', 'xclipse'],
  [/powervr.*dxt/i, 'low', 'powervr'], [/powervr/i, 'very-low', 'powervr'],
  [/apple m\d+ (pro|max|ultra)/i, 'high', 'apple'], [/apple m\d/i, 'medium', 'apple'],
  [/apple a\d+/i, 'low', 'apple'], [/apple gpu/i, 'medium', 'apple'],
  [/rtx|gtx 1[06-9]|gtx 9[78]0/i, 'high', 'nvidia'],
  [/\bmx\d|gtx|quadro|titan/i, 'medium', 'nvidia'], [/nvidia|geforce/i, 'low', 'nvidia'],
  [/arc.{0,6} [ab]\d{3}\b/i, 'high', 'intel'],
  [/\barc\b|iris.{0,6} (xe|plus)|uhd graphics 7/i, 'medium', 'intel'], [/intel/i, 'low', 'intel'],
  // Built into the processor: 'Radeon RX Vega 10 Graphics', 'Radeon R5 Graphics'. The Vega 56 and 64 are cards.
  [/radeon.{0,9}vega (3|6|7|8|9|1[01])\b|radeon.{0,5} r[2-7] graphics/i, 'low', 'amd'],
  [/radeon rx|radeon pro/i, 'high', 'amd'], [/radeon|\bamd\b/i, 'medium', 'amd'],
];

export function classifyGpu(name = '') {
  const s = String(name), row = GPU_TABLE.find(([pattern]) => pattern.test(s));
  // Firefox groups chips ("or similar") and Safari says only "Apple GPU": good for a start, no more.
  const exact = Boolean(row) && !/or similar|apple gpu/i.test(s);
  return { tier: row?.[1] ?? 'medium', family: row?.[2] ?? 'unknown', software: row?.[2] === 'software', exact };
}

/** Windows, on a chip that is part of the processor: a laptop may have a faster one the browser did not take. */
export function maybeWrongGpu(name = '') {
  return /direct3d/i.test(name) && /intel(?!.*arc.{0,6} [ab]\d{3})|radeon(\(tm\))? graphics|radeon.{0,9}vega (3|6|7|8|9|1[01])\b|radeon.{0,5} r[2-7] graphics/i.test(name);
}

/** 'Adreno 740' out of 'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)'. */
export function friendlyGpu(name = '') {
  const { family } = classifyGpu(name);
  if (family === 'unknown') return 'your graphics chip';
  if (family === 'software') return 'no graphics chip';
  if (family === 'deck') return 'Steam Deck';
  let s = String(name).replace(/\((tm|r|c)\)/gi, ' ').replace(/^angle metal renderer: /i, '');
  const inside = /^ANGLE \((.*)\)?$/i.exec(s);
  if (inside) {
    // 'maker, chip, driver', or only the chip in older browsers.
    const parts = inside[1].split(',').map(part => part.trim());
    s = parts.length > 1 ? parts[1] : parts[0];
  }
  s = s.replace(/^angle metal renderer: /i, '').replace(/^mesa /i, '')
    .replace(/(\w) - .*$/, '$1').replace(/\(.*$/, '')   // '(0x00002504) Direct3D11', '(KBL GT2)'
    .replace(/,(?! or similar).*$/, '').replace(', or similar', ' or similar')
    .replace(/\)? on vulkan.*$/i, '').replace(/ (direct3d|opengl|vs_\d|metal|vulkan).*$/i, '').replace(/\/pcie.*$/i, '')
    .replace(/^nvidia (?=geforce|quadro|titan|rtx)/i, '').replace(/^amd (?=radeon)/i, '').replace(/^samsung /i, '')
    .replace(/ mc\d+$/i, '').replace(/[)\s]+/g, ' ').trim();
  return s && s.length <= 40 ? s : 'your graphics chip';
}

export function readHints({ nav = globalThis.navigator, match = globalThis.matchMedia } = {}) {
  return {
    mobile: typeof match === 'function' && match('(pointer: coarse)').matches,
    memoryGB: Number(nav?.deviceMemory) || null,                            // Safari and Firefox do not say
  };
}

/** The best preset that may ever be picked for this device, whatever it measures. */
export function maxTier({ software = false } = {}, { mobile = false, memoryGB = null } = {}) {
  if (memoryGB && memoryGB <= 2) return 'very-low';
  if (software || (memoryGB && memoryGB <= 3)) return 'low';
  if (memoryGB && memoryGB <= 4) return 'medium';
  return mobile ? 'high' : 'ultra';
}

/** First guess, before a single frame has been timed. */
export function guessPreset(gpu = '', { mobile = false } = {}) {
  const { tier, family } = classifyGpu(gpu);
  return mobile && (family === 'unknown' || /apple gpu/i.test(gpu)) ? 'low' : tier;
}
