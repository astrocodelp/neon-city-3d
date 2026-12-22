import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPlatform, pickSave, presenceText, STEAM_ACHIEVEMENTS } from '../js/platform.js';

const fakeNative = () => {
  const calls = [];
  return {
    calls,
    steam: {
      available: async () => true,
      unlock: async id => { calls.push(['unlock', id]); return true; },
      setRichPresence: text => { calls.push(['presence', text]); return true; },
    },
  };
};

test('the browser build is inert and safe without a native bridge', async () => {
  const platform = createPlatform({ native: null });
  assert.equal(platform.kind, 'web');
  assert.equal(await platform.init(), false);
  assert.equal(platform.available, false);
  assert.equal(platform.unlockAchievement('explorer'), false);
  assert.equal(platform.setRichPresence('anything'), false);
  assert.equal(platform.syncAchievements({ earned: { explorer: 1 } }), 0);
});

test('desktop init enables achievements once and ignores duplicate unlocks', async () => {
  const native = fakeNative();
  const platform = createPlatform({ native });
  assert.equal(platform.kind, 'desktop');
  assert.equal(await platform.init(), true);
  assert.equal(platform.available, true);
  assert.equal(platform.syncAchievements({ earned: { explorer: 1, shift: 1 } }), 2);
  assert.equal(platform.syncAchievements({ earned: { explorer: 1, shift: 1 } }), 0, 'Steam is not spammed');
  assert.deepEqual(native.calls.slice(0, 2).map(call => call[1]).sort(),
    [STEAM_ACHIEVEMENTS.explorer, STEAM_ACHIEVEMENTS.shift].sort());
});

test('unknown achievement ids and native failures do not throw', async () => {
  const native = fakeNative();
  native.steam.unlock = () => { throw new Error('Steam client closed'); };
  const platform = createPlatform({ native });
  await platform.init();
  assert.equal(platform.unlockAchievement('not-a-real-achievement'), false);
  assert.equal(platform.unlockAchievement('explorer'), false);
});

const settle = () => new Promise(resolve => setImmediate(resolve));

test('an unlock Steam refuses later is retried on the next sync', async () => {
  const native = fakeNative();
  const answers = [false, new Error('bridge closed'), true];
  let calls = 0;
  native.steam.unlock = () => {
    const answer = answers[calls++] ?? true;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  const platform = createPlatform({ native });
  await platform.init();
  for (let i = 0; i < 5; i++) {
    platform.syncAchievements({ earned: { explorer: 1 } });
    await settle();
  }
  assert.equal(calls, 3, 'refused, rejected, accepted, then left alone');
});

test('a name Steam always refuses is tried five times a session', async () => {
  const native = fakeNative();
  let calls = 0;
  native.steam.unlock = async () => { calls++; return false; };
  const platform = createPlatform({ native });
  await platform.init();
  for (let i = 0; i < 9; i++) {
    platform.syncAchievements({ earned: { explorer: 1 } });
    await settle();
  }
  assert.equal(calls, 5);
  assert.equal(platform.unlockAchievement('explorer'), false);
});

test('every in-game achievement has a Steam name', async () => {
  const { ACHIEVEMENTS } = await import('../js/progression.js');
  assert.deepEqual(Object.keys(STEAM_ACHIEVEMENTS).sort(), ACHIEVEMENTS.map(entry => entry.id).sort());
});

test('quit, fullscreen and the save file are inert in the browser', () => {
  const platform = createPlatform({ native: null });
  assert.doesNotThrow(() => { platform.quit(); platform.toggleFullscreen(); });
  assert.equal(platform.readSave(), null);
  assert.equal(platform.writeSave('{}'), false);
});

test('quit, fullscreen and the save file go through the desktop bridge', () => {
  const calls = [];
  const platform = createPlatform({ native: {
    app: { quit: () => calls.push('quit'), toggleFullscreen: () => calls.push('full') },
    save: { read: () => '{"n":1}', write: json => calls.push(json) },
  } });
  platform.quit();
  platform.toggleFullscreen();
  assert.equal(platform.readSave(), '{"n":1}');
  assert.equal(platform.writeSave('{"n":2}'), true);
  assert.equal(platform.writeSave(''), false);
  assert.equal(platform.writeSave('x'.repeat(1024 * 1024 + 1)), false);
  assert.deepEqual(calls, ['quit', 'full', '{"n":2}']);
  const broken = createPlatform({ native: {
    app: { quit: () => { throw new Error('gone'); } },
    save: { read: () => { throw new Error('gone'); }, write: () => { throw new Error('gone'); } },
  } });
  assert.doesNotThrow(() => broken.quit());
  assert.equal(broken.readSave(), null);
  assert.equal(broken.writeSave('{}'), false);
});

test('rich presence describes district, driving and wanted state', () => {
  assert.equal(presenceText({ district: 'The Harbor', driving: true, stars: 2 }), 'Driving · The Harbor · 2 stars wanted');
  assert.equal(presenceText({ district: 'Neon Strip', driving: false, stars: 1 }), 'On foot · Neon Strip · 1 star wanted');
  assert.equal(presenceText({}), 'On foot · Neon City');
});

test('desktop can offer both optional AI model DLCs without exposing Node', async () => {
  const calls = [];
  const native = {
    ai: {
      packs: [
        { id: 'deepseek', name: 'DeepSeek R1 7B', size: '4.68 GB', dlcAppId: '444' },
        { id: 'gemma', name: 'Gemma 4 E2B', size: '3.35 GB', dlcAppId: '555' },
      ],
      install: async id => { calls.push(id); return true; },
    },
    steam: null,
  };
  const platform = createPlatform({ native });
  assert.equal(platform.aiDlcAppId, '444');
  assert.deepEqual(platform.aiPacks.map(pack => pack.id), ['deepseek', 'gemma']);
  assert.equal(await platform.installAIModel('gemma'), true);
  assert.equal(await platform.installAIModel(), true);
  assert.deepEqual(calls, ['gemma', 'deepseek']);
  assert.equal(await platform.installAIModel('unknown'), false);
  const legacy = createPlatform({ native: { ai: { dlcAppId: '444', install: async () => true } } });
  assert.equal(legacy.aiDlcAppId, '444');
  assert.equal(await legacy.installAIModel(), true);
  const noDlc = createPlatform({ native: { ai: { dlcAppId: '', install: async () => false } } });
  assert.equal(noDlc.aiDlcAppId, '');
  assert.equal(await noDlc.installAIModel(), false);
  const broken = createPlatform({ native: { ai: { install: () => { throw new Error('no steam'); } } } });
  assert.equal(await broken.installAIModel(), false);
});

test('desktop packaging is isolated from the browser build', async () => {
  const pkg = JSON.parse(await readFile(new URL('../desktop/package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.private, true);
  assert.equal(pkg.main, 'main.cjs');
  const builder = JSON.parse(await readFile(new URL('../desktop/electron-builder.json', import.meta.url), 'utf8'));
  assert.equal(builder.appId, 'com.astrocodelp.neoncity');
  assert.deepEqual(builder.files.includes('game/**/*'), true);
  assert.ok(builder.files.includes('local-ai.cjs'), 'local AI utility is packaged');
  assert.ok(builder.files.includes('local-ai-core.cjs'), 'local AI logic is packaged');
  assert.ok(builder.files.includes('model-catalog.cjs'), 'model catalog is packaged');
  assert.ok(builder.files.includes('ai-config.json'), 'DLC app id is packaged');
  assert.ok(builder.asarUnpack.includes('node_modules/steamworks.js/**/*'), 'native Steamworks binaries load outside asar');
  assert.ok(builder.asarUnpack.includes('node_modules/@node-llama-cpp/*'), 'native llama.cpp binaries load outside asar');
  assert.ok(builder.extraResources.some(entry => entry.to === 'models'), 'optional model weights are resources, not asar');
  assert.match(pkg.devDependencies.electron, /45/, 'Electron 45 provides the local AI handler');
  assert.ok(pkg.optionalDependencies['node-llama-cpp'], 'local inference is optional for the desktop shell');
  const appid = (await readFile(new URL('../steam_appid.txt', import.meta.url), 'utf8')).trim();
  assert.match(appid, /^\d+$/, 'a numeric Steam app id placeholder is present');
});
test('boot takes the newer of the browser save and the desktop file', () => {
  const save = (savedAt, version = 1) => JSON.stringify({ version, savedAt });
  const old = save('2026-01-01T00:00:00Z'), recent = save('2026-02-01T00:00:00Z');
  assert.deepEqual(pickSave(old, recent), { text: recent, newer: false });
  assert.deepEqual(pickSave(recent, old), { text: recent, newer: false });
  assert.deepEqual(pickSave(null, old), { text: old, newer: false });
  assert.deepEqual(pickSave(old, 'not json'), { text: old, newer: false });
  assert.deepEqual(pickSave(null, null), { text: null, newer: false });
  assert.equal(pickSave(old, save('2025-01-01T00:00:00Z', 2)).newer, true, 'a later version is never written over');
});

test('the slot files are inert in the browser and when the bridge throws', () => {
  const web = createPlatform({ native: null });
  assert.equal(web.hasSlotFiles, false);
  assert.deepEqual(web.readSaves(), {});
  assert.equal(web.storeSave('slot1', '{}'), false);
  assert.equal(web.removeSave('slot1'), false);
  const boom = () => { throw new Error('gone'); };
  const broken = createPlatform({ native: { save: { readAll: boom, store: boom, remove: boom } } });
  assert.equal(broken.hasSlotFiles, true);
  assert.deepEqual(broken.readSaves(), {});
  assert.equal(broken.storeSave('slot1', '{}'), false);
  assert.equal(broken.removeSave('slot1'), false);
});
