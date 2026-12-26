import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpu, friendlyGpu, maybeWrongGpu, guessPreset, maxTier, readHints } from '../js/gpu-profile.js';

const CHIPS = [
  ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 'medium', 'Adreno 740'],
  ['ANGLE (Qualcomm, Adreno (TM) 830, OpenGL ES 3.2)', 'medium', 'Adreno 830'],
  ['Adreno (TM) 660', 'low', 'Adreno 660'],
  ['Adreno (TM) 810', 'low', 'Adreno 810'],
  ['Adreno (TM) 506', 'very-low', 'Adreno 506'],
  ['ANGLE (Qualcomm, Snapdragon(R) X Elite - X1E80100 - Qualcomm(R) Adreno(TM) GPU (0x36334330) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium', 'Snapdragon X Elite'],
  ['ANGLE (ARM, Mali-G715 MC11, OpenGL ES 3.2)', 'medium', 'Mali-G715'],
  ['Immortalis-G720', 'medium', 'Immortalis-G720'],
  ['Mali-G78', 'low', 'Mali-G78'],
  ['Mali-G57', 'very-low', 'Mali-G57'],
  ['ANGLE (Samsung Xclipse 940) on Vulkan 1.3.279', 'medium', 'Xclipse 940'],
  ['PowerVR Rogue GE8320', 'very-low', 'PowerVR Rogue GE8320'],
  ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)', 'high', 'Apple M2 Pro'],
  ['Apple M1', 'medium', 'Apple M1'],
  ['Apple A15 GPU', 'low', 'Apple A15 GPU'],
  ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high', 'GeForce RTX 3060'],
  ['NVIDIA GeForce GTX 1650/PCIe/SSE2', 'high', 'GeForce GTX 1650'],
  ['ANGLE (NVIDIA, NVIDIA GeForce MX350 Direct3D11 vs_5_0 ps_5_0)', 'medium', 'GeForce MX350'],
  ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)', 'low', 'Intel UHD Graphics 620'],
  ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium', 'Intel Iris Xe Graphics'],
  ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high', 'Intel Arc A770 Graphics'],
  ['ANGLE (AMD, AMD Radeon RX 6800 XT (radeonsi, navi21, LLVM 15.0.7), OpenGL 4.6)', 'high', 'Radeon RX 6800 XT'],
  ['ANGLE (AMD, AMD Custom GPU 0405 (radeonsi, vangogh, LLVM 17), OpenGL 4.6)', 'medium', 'Steam Deck'],
  ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0)', 'medium', 'Radeon Graphics'],
  ['ANGLE (AMD, AMD Radeon(TM) RX Vega 10 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low', 'Radeon RX Vega 10 Graphics'],
  ['ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low', 'Radeon Vega 8 Graphics'],
  ['ANGLE (AMD, AMD Radeon(TM) R5 Graphics (0x000098E4) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low', 'Radeon R5 Graphics'],
  ['ANGLE (AMD, Radeon RX Vega 56 (0x0000687F) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high', 'Radeon RX Vega 56'],
];

test('a chip name gives a first preset and a readable name', () => {
  for (const [name, tier, friendly] of CHIPS) {
    assert.deepEqual([classifyGpu(name).tier, friendlyGpu(name), classifyGpu(name).exact], [tier, friendly, true], name);
    assert.doesNotMatch(friendlyGpu(name), /ANGLE|0x|\(/, name);
  }
});

test('only a built-in chip on Windows may hide a faster one', () => {
  const d3d = name => maybeWrongGpu(`ANGLE (X, ${name} (0x00001234) Direct3D11 vs_5_0 ps_5_0, D3D11)`);
  for (const name of ['Intel(R) UHD Graphics 620', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) RX Vega 10 Graphics']) assert.equal(d3d(name), true, name);
  for (const name of ['NVIDIA GeForce RTX 3060', 'AMD Radeon RX 6800 XT', 'Radeon RX Vega 56', 'Intel(R) Arc(TM) A770 Graphics']) assert.equal(d3d(name), false, name);
  assert.equal(maybeWrongGpu('ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)'), false, 'not Windows');
  assert.equal(maybeWrongGpu(), false);
});

test('grouped, hidden and unknown names are only a start', () => {
  assert.equal(classifyGpu('GeForce GTX 980, or similar').exact, false);
  assert.equal(friendlyGpu('GeForce GTX 980, or similar'), 'GeForce GTX 980 or similar');
  assert.equal(classifyGpu('Apple GPU').exact, false);
  for (const name of ['', undefined, 'WebKit WebGL', 'unknown']) {
    assert.deepEqual(classifyGpu(name), { tier: 'medium', family: 'unknown', software: false, exact: false });
    assert.equal(friendlyGpu(name), 'your graphics chip');
  }
  assert.equal(guessPreset('Apple GPU'), 'medium');
  assert.equal(guessPreset('Apple GPU', { mobile: true }), 'low');
  assert.equal(guessPreset('', { mobile: true }), 'low');
  assert.equal(guessPreset('Adreno (TM) 740', { mobile: true }), 'medium', 'a phone with a known good chip leaves Low');
});

test('software, phones and little memory limit what may be picked', () => {
  const chip = classifyGpu('Adreno (TM) 740');
  assert.equal(maxTier(chip, { mobile: true, memoryGB: 8 }), 'high');
  assert.equal(maxTier(chip, { mobile: true, memoryGB: null }), 'high', 'a browser that does not say sets no limit');
  assert.equal(maxTier(chip, { mobile: true, memoryGB: 4 }), 'medium');
  assert.equal(maxTier(chip, { mobile: true, memoryGB: 3 }), 'low');
  assert.equal(maxTier(chip, { mobile: true, memoryGB: 2 }), 'very-low');
  assert.equal(maxTier(classifyGpu('RTX 4090'), { mobile: false }), 'ultra');
  assert.equal(maxTier(classifyGpu('SwiftShader'), {}), 'low');
  assert.deepEqual(readHints({ nav: { deviceMemory: 4 }, match: () => ({ matches: true }) }), { mobile: true, memoryGB: 4 });
  assert.deepEqual(readHints({ nav: {}, match: null }), { mobile: false, memoryGB: null });
});
