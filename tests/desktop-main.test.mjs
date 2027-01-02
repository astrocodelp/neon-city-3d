// The Electron shell without Electron: main.cjs and preload.cjs run against a small fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, format as formatUrl, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const saveFile = require('../desktop/save-file.cjs');
const rules = require('../desktop/shell-rules.cjs');

const scratch = t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'neon-desktop-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

function fakeElectron({ userData, lock = true, packaged = false, answers = [] }) {
  const log = { windows: [], menus: [], switches: [], spell: [], dialogs: [], appEvents: new Map(), ipc: new Map(), quits: 0 };
  const emitter = () => {
    const map = new Map();
    return {
      on: (name, fn) => map.set(name, [...(map.get(name) || []), fn]),
      once: (name, fn) => map.set(name, [...(map.get(name) || []), fn]),
      emit: (name, ...args) => (map.get(name) || []).forEach(fn => fn(...args)),
    };
  };
  class BrowserWindow {
    static getAllWindows() { return log.windows.filter(win => !win.destroyed); }
    static fromWebContents(contents) { return log.windows.find(win => win.webContents === contents) || null; }
    constructor(options) {
      Object.assign(this, emitter(), { options, calls: [], destroyed: false, minimized: false, full: Boolean(options.fullscreen) });
      this.webContents = Object.assign(emitter(), {
        session: {}, setWindowOpenHandler() {},
      });
      log.windows.push(this);
    }
    loadFile(file) { this.file = file; }
    show() { this.calls.push('show'); }
    focus() { this.calls.push('focus'); }
    restore() { this.calls.push('restore'); this.minimized = false; }
    reload() { this.calls.push('reload'); }
    maximize() { this.calls.push('maximize'); }
    isMinimized() { return this.minimized; }
    isDestroyed() { return this.destroyed; }
    isFullScreen() { return this.full; }
    isMaximized() { return false; }
    setFullScreen(value) { this.full = value; }
    getNormalBounds() { return { x: 10, y: 20, width: 1000, height: 700 }; }
    close() { this.emit('close'); this.destroyed = true; this.emit('closed'); }
    destroy() { this.destroyed = true; }
  }
  const electron = {
    app: {
      isPackaged: packaged,
      requestSingleInstanceLock: () => lock,
      quit: () => { log.quits++; },
      commandLine: { appendSwitch: name => log.switches.push(name) },
      on: (name, fn) => log.appEvents.set(name, fn),
      whenReady: () => ({ then: fn => { log.ready = fn; } }),
      getPath: () => userData,
    },
    BrowserWindow,
    ipcMain: { on: (name, fn) => log.ipc.set(name, fn), handle: (name, fn) => log.ipc.set(name, fn) },
    Menu: { setApplicationMenu: menu => log.menus.push(menu), buildFromTemplate: template => template },
    screen: { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }] },
    session: { defaultSession: { setSpellCheckerLanguages: list => log.spell.push(list) } },
    dialog: { showMessageBox: async (_win, box) => { log.dialogs.push(box); return { response: answers.shift() ?? 0 }; } },
    shell: {},
    utilityProcess: {},
  };
  return { electron, log };
}

// Loads desktop/main.cjs fresh with the fake in place of the electron module.
function startMain(t, options = {}) {
  const userData = options.userData || scratch(t);
  const { electron, log } = fakeElectron({ ...options, userData });
  const originalLoad = Module._load;
  const env = { ...process.env };
  Module._load = function load(request, ...rest) {
    return request === 'electron' ? electron : originalLoad.call(this, request, ...rest);
  };
  try {
    Object.assign(process.env, { NEON_NO_STEAM: '1', NEON_NO_LOCAL_AI: '1' });
    delete process.env.NEON_DEBUG;
    delete process.env.NEON_FULLSCREEN;
    Object.assign(process.env, options.env || {});
    delete require.cache[require.resolve('../desktop/main.cjs')];
    require('../desktop/main.cjs');
    log.ready?.();
  } finally {
    Module._load = originalLoad;
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
  }
  return { log, userData, win: log.windows[0] };
}

const press = (win, input) => {
  let prevented = false;
  win.webContents.emit('before-input-event', { preventDefault: () => { prevented = true; } }, { type: 'keyDown', ...input });
  return prevented;
};

test('Windows is asked for the fast graphics chip, unless the player says no', t => {
  assert.equal(rules.wantFastGpu({}, 'win32'), true);
  assert.equal(rules.wantFastGpu({ NEON_LOW_POWER_GPU: '1' }, 'win32'), false);
  assert.equal(rules.wantFastGpu({}, 'linux'), false);
  const was = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...was, value: 'win32' });
  t.after(() => Object.defineProperty(process, 'platform', was));
  assert.deepEqual(startMain(t).log.switches, ['force_high_performance_gpu']);
});

test('a second copy quits and starts nothing', t => {
  const { log } = startMain(t, { lock: false });
  assert.equal(log.quits, 1);
  assert.equal(log.windows.length, 0);
  assert.equal(log.menus.length, 0);
});

test('a second launch brings the first window forward', t => {
  const { log, win } = startMain(t);
  win.minimized = true;
  log.appEvents.get('second-instance')();
  assert.deepEqual(win.calls, ['restore', 'show', 'focus']);
});

test('no default menu, no spell checker download', t => {
  const { log, win } = startMain(t);
  if (process.platform === 'darwin') assert.deepEqual(log.menus[0].map(item => item.role), ['appMenu', 'editMenu']);
  else {
    assert.deepEqual(log.menus, [null]);
    assert.deepEqual(log.spell, [[]]);
  }
  assert.equal(win.options.webPreferences.spellcheck, false);
  assert.equal(win.options.webPreferences.sandbox, true);
});

test('NEON_DEBUG keeps the developer menu', t => {
  assert.equal(startMain(t, { env: { NEON_DEBUG: '1' } }).log.menus.length, 0);
});

test('F11 toggles once per press and ignores key repeat', t => {
  const { win } = startMain(t);
  assert.equal(press(win, { key: 'F11' }), true);
  assert.equal(win.full, true);
  assert.equal(press(win, { key: 'F11', isAutoRepeat: true }), true);
  assert.equal(win.full, true);
});

test('only the game page may be navigated to', t => {
  const { win } = startMain(t);
  const blocked = url => {
    let prevented = false;
    win.webContents.emit('will-navigate', { preventDefault: () => { prevented = true; } }, url);
    return prevented;
  };
  const game = pathToFileURL(path.join(root, 'index.html')).href;
  assert.equal(blocked(game), false);
  assert.equal(blocked(game + '?bench'), false);
  assert.equal(blocked(pathToFileURL(path.join(root, 'privacy.html')).href), true);
  assert.equal(blocked('file:///tmp/dropped.html'), true);
  assert.equal(blocked('https://example.com/'), true);
  assert.equal(blocked('not a url'), true);
});

test('window state: fullscreen on the first packaged launch, then restored', t => {
  const userData = scratch(t);
  const first = startMain(t, { userData, packaged: true, env: {} });
  assert.equal(first.win.options.fullscreen, true);
  first.win.setFullScreen(false);
  first.win.close();
  const stored = JSON.parse(readFileSync(path.join(userData, 'window.json'), 'utf8'));
  assert.deepEqual(stored, { bounds: { x: 10, y: 20, width: 1000, height: 700 }, fullscreen: false, maximized: false });
  const second = startMain(t, { userData, packaged: true });
  assert.equal(second.win.options.fullscreen, undefined);
  assert.deepEqual([second.win.options.x, second.win.options.y, second.win.options.width, second.win.options.height], [10, 20, 1000, 700]);
  assert.equal(startMain(t).win.options.fullscreen, undefined, 'a development run starts windowed');
});

test('stored bounds off every display, too small or broken are not used', () => {
  const areas = [{ x: 0, y: 0, width: 1920, height: 1080 }];
  const restore = stored => rules.restoreWindowState(stored, areas, { packaged: true });
  assert.deepEqual(restore({ bounds: { x: 5000, y: 0, width: 1000, height: 700 } }).bounds, { width: 1280, height: 800 });
  assert.deepEqual(restore({ bounds: { x: 0, y: 0, width: 100, height: 100 } }).bounds, { x: 0, y: 0, width: 800, height: 600 });
  assert.deepEqual(restore({ bounds: { x: 'a' }, fullscreen: 'yes' }), { bounds: { width: 1280, height: 800 }, fullscreen: false, maximized: false });
});

test('quit closes the window so the page can save, then quits', t => {
  const { log, win } = startMain(t);
  let closed = false;
  win.on('close', () => { closed = true; });
  log.ipc.get('app:quit')({ sender: win.webContents });
  assert.equal(closed, true);
  assert.equal(log.quits, 1);
});

test('toggle fullscreen from the page', t => {
  const { log, win } = startMain(t);
  log.ipc.get('app:toggle-fullscreen')({ sender: win.webContents });
  assert.equal(win.full, true);
});

test('a crashed renderer offers a restart, then only quit', async t => {
  const { log, win } = startMain(t, { answers: [0, 0] });
  const gone = async details => {
    win.webContents.emit('render-process-gone', {}, details);
    await new Promise(resolve => setImmediate(resolve));
  };
  await gone({ reason: 'clean-exit' });
  assert.equal(log.dialogs.length, 0);
  await gone({ reason: 'crashed' });
  assert.deepEqual(log.dialogs[0].buttons, ['Restart', 'Quit']);
  assert.deepEqual(win.calls, ['reload']);
  await gone({ reason: 'oom' });
  assert.deepEqual(log.dialogs[1].buttons, ['Quit']);
  assert.equal(win.destroyed, true);
  assert.equal(log.quits, 1);
  assert.doesNotMatch(log.dialogs.map(box => box.message + box.detail).join(), /!/);
});

test('the save file round trips through IPC', t => {
  const { log, userData } = startMain(t);
  const read = () => { const event = {}; log.ipc.get('save:read')(event); return event.returnValue; };
  assert.equal(read(), null);
  log.ipc.get('save:write')({}, '{"version":1,"savedAt":"a"}');
  assert.equal(read(), '{"version":1,"savedAt":"a"}');
  assert.deepEqual(readdirSync(path.join(userData, 'saves')), ['neon-city-save-v1.json']);
});

test('slots and older autosaves are stored, read back and removed through IPC', t => {
  const { log, userData } = startMain(t);
  const call = (channel, ...args) => { const event = {}; log.ipc.get(channel)(event, ...args); return event.returnValue; };
  const ids = ['slot1', 'slot2', 'slot3', 'auto1', 'auto2'];
  assert.deepEqual(call('save:read-all'), Object.fromEntries(ids.map(id => [id, null])));
  for (const id of ['live', ...ids]) assert.equal(call('save:store', id, `{"id":"${id}"}`), true);
  assert.deepEqual(readdirSync(path.join(userData, 'saves')).sort(), ['neon-city-auto-1.json', 'neon-city-auto-2.json',
    'neon-city-save-v1.json', 'neon-city-slot-1.json', 'neon-city-slot-2.json', 'neon-city-slot-3.json']);
  assert.deepEqual(call('save:read-all'), Object.fromEntries(ids.map(id => [id, `{"id":"${id}"}`])));
  assert.equal(call('save:read'), '{"id":"live"}');
  for (const bad of ['../x', 'slot4', '', undefined]) {
    assert.equal(call('save:store', bad, '{}'), false);
    assert.equal(call('save:remove', bad), false);
  }
  assert.equal(call('save:store', 'slot1', '[1]'), false);
  assert.equal(call('save:remove', 'live'), false);
  // The backup goes too, or the slot would come back from it.
  call('save:store', 'slot1', '{"n":2}');
  assert.equal(existsSync(path.join(userData, 'saves', 'neon-city-slot-1.json.bak')), true);
  assert.equal(call('save:remove', 'slot1'), true);
  assert.equal(call('save:read-all').slot1, null);
  assert.equal(call('save:read'), '{"id":"live"}');
});

test('the preload passes the slot calls on synchronously', () => {
  const sent = [];
  let exposed;
  const electron = {
    contextBridge: { exposeInMainWorld: (name, value) => { exposed = value; } },
    ipcRenderer: { send() {}, sendSync: (...args) => { sent.push(args); return true; }, invoke: async () => true },
  };
  const originalLoad = Module._load;
  Module._load = function load(request, ...rest) {
    return request === 'electron' ? electron : originalLoad.call(this, request, ...rest);
  };
  try {
    delete require.cache[require.resolve('../desktop/preload.cjs')];
    require('../desktop/preload.cjs');
  } finally { Module._load = originalLoad; }
  exposed.save.readAll();
  assert.equal(exposed.save.store('slot1', '{}'), true);
  assert.equal(exposed.save.remove('slot1'), true);
  assert.deepEqual(sent, [['save:read-all'], ['save:store', 'slot1', '{}'], ['save:remove', 'slot1']]);
});

test('the save file keeps the previous good save and falls back to it', t => {
  const file = saveFile.savePath(scratch(t));
  assert.equal(saveFile.writeSave(file, '{"n":1}'), true);
  assert.equal(saveFile.writeSave(file, '{"n":2}'), true);
  assert.equal(readFileSync(file + '.bak', 'utf8'), '{"n":1}');
  writeFileSync(file, '{"n":3');
  assert.equal(saveFile.readSave(file), '{"n":1}');
  assert.equal(saveFile.writeSave(file, '{"n":4}'), true);
  assert.equal(readFileSync(file + '.bak', 'utf8'), '{"n":1}', 'a corrupt main file does not replace the backup');
  rmSync(file);
  assert.equal(saveFile.readSave(file), '{"n":1}');
  assert.equal(existsSync(file + '.tmp'), false);
});

test('the save file refuses anything that is not a save', t => {
  const file = saveFile.savePath(scratch(t));
  saveFile.writeSave(file, '{"n":1}');
  for (const bad of ['', 'null', '[1]', '"text"', '{', 5, undefined, `{"a":"${'x'.repeat(saveFile.SAVE_LIMIT)}"}`]) {
    assert.equal(saveFile.writeSave(file, bad), false);
  }
  assert.equal(saveFile.readSave(file), '{"n":1}');
});

test('a failed write leaves the save in place', t => {
  const file = saveFile.savePath(scratch(t));
  saveFile.writeSave(file, '{"n":1}');
  mkdirSync(file + '.tmp');
  assert.equal(saveFile.writeSave(file, '{"n":2}'), false);
  assert.equal(saveFile.readSave(file), '{"n":1}');
});

test('the Steam overlay is on by default only for a Windows launch from Steam', () => {
  const want = rules.wantSteamOverlay;
  assert.equal(want({ SteamAppId: '1' }, 'win32'), true);
  assert.equal(want({ SteamAppId: '1' }, 'linux'), false);
  assert.equal(want({ SteamAppId: '1' }, 'darwin'), false);
  assert.equal(want({}, 'win32'), false);
  assert.equal(want({ SteamAppId: '1', NEON_NO_STEAM: '1' }, 'win32'), false);
  assert.equal(want({ SteamAppId: '1', NEON_STEAM_OVERLAY: '0' }, 'win32'), false);
  assert.equal(want({ NEON_STEAM_OVERLAY: '1' }, 'linux'), true);
});

test('the AppID comes from Steam before the package, and a release never falls back to 480', () => {
  const id = rules.steamAppId;
  assert.equal(id({ env: { STEAM_APP_ID: '7', SteamAppId: '8' }, fileText: '9', packaged: true }), 7);
  assert.equal(id({ env: { SteamAppId: '8' }, fileText: '480\n', packaged: true }), 8);
  assert.equal(id({ env: { SteamAppId: '0' }, fileText: '9\n', packaged: true }), 9);
  assert.equal(id({ env: {}, fileText: 'x', packaged: true }), 0);
  assert.equal(id({ env: {}, fileText: '', packaged: false }), 480);
});

test('the preload exposes exactly the shared bridge', () => {
  const sent = [];
  let exposed;
  const electron = {
    contextBridge: { exposeInMainWorld: (name, value) => { exposed = { name, value }; } },
    ipcRenderer: {
      send: (...args) => sent.push(args),
      sendSync: channel => { sent.push([channel]); return 'saved'; },
      invoke: async () => true,
    },
  };
  const originalLoad = Module._load;
  Module._load = function load(request, ...rest) {
    return request === 'electron' ? electron : originalLoad.call(this, request, ...rest);
  };
  try {
    delete require.cache[require.resolve('../desktop/preload.cjs')];
    require('../desktop/preload.cjs');
  } finally { Module._load = originalLoad; }
  assert.equal(exposed.name, 'neonDesktop');
  const { app, save } = exposed.value;
  app.quit();
  app.toggleFullscreen();
  assert.equal(save.read(), 'saved');
  save.write('{}');
  assert.deepEqual(sent, [['app:quit'], ['app:toggle-fullscreen'], ['save:read'], ['save:write', '{}']]);
});

test('the package carries the shell files, licences, AppID and icon, and leaves CUDA out', () => {
  const read = name => readFileSync(path.join(root, name), 'utf8');
  const builder = JSON.parse(read('desktop/electron-builder.json'));
  for (const file of ['save-file.cjs', 'shell-rules.cjs']) assert.ok(builder.files.includes(file));
  assert.equal(builder.files.at(-1), '!node_modules/@node-llama-cpp/*cuda*/**/*', 'an exclusion must follow the include');
  assert.ok(existsSync(path.join(root, 'desktop', builder.icon)));
  const resources = new Map(builder.extraResources.map(entry => [entry.to, entry.from]));
  assert.equal(resources.get('build-appid.txt'), 'game/build-appid.txt');
  // An extra resource's source is left out of app.asar, and main.cjs needs this one inside it.
  assert.ok(![...resources.values()].includes('game/steam_appid.txt'));
  assert.match(read('desktop/build.cjs'), /writeFileSync\(path\.join\(out, 'build-appid\.txt'\)/);
  for (const name of ['LICENSE', 'THIRD_PARTY.md', 'CREDITS.md', 'vendor']) {
    assert.equal(resources.get('licenses/' + name), '../' + name);
    assert.ok(existsSync(path.join(root, name)));
  }
  assert.match(JSON.parse(read('desktop/package.json')).scripts.dist, /node pack\.cjs$/);
  assert.match(read('desktop/pack.cjs'), /require\('\.\.\/package\.json'\)[\s\S]*extraMetadata\.version/);
  assert.match(read('desktop/build.cjs'), /copy\('icons'\)/);
});

test('the game page is recognised however its folder name is percent-encoded', () => {
  for (const folder of ['[SSD] Games', '~a', 'a^b|c', 'Néon City']) {
    const index = path.resolve('/opt', folder, 'index.html');
    // The first form is how Electron's loadFile builds the URL, the second how Node does.
    const loaded = new URL(formatUrl({ protocol: 'file', slashes: true, pathname: index })).href;
    for (const url of [loaded, pathToFileURL(index).href]) {
      assert.equal(rules.isGamePage(url, index), true, url);
      assert.equal(rules.isGamePage(url + '?bench#top', index), true, url);
    }
    assert.equal(rules.isGamePage(pathToFileURL(path.resolve('/opt', folder, 'privacy.html')).href, index), false);
  }
});

test('the Keratsini DLC: Steam decides who may play, files alone only without Steam', t => {
  const dlc = require('../desktop/dlc.cjs');
  const dir = scratch(t), steam = owned => ({ apps: { isDlcInstalled: id => id === 77 && owned } });
  assert.equal(dlc.dlcState({ root: dir }), 'none');
  assert.equal(dlc.dlcState({ root: dir, steam: steam(true), appId: '77' }), 'store', 'owned, still downloading');
  mkdirSync(path.join(dir, 'dlc', 'keratsini'), { recursive: true });
  writeFileSync(dlc.dlcIndex(dir), '<!doctype html>');
  assert.equal(dlc.dlcState({ root: dir }), 'ready');
  assert.equal(dlc.dlcState({ root: dir, steam: steam(true), appId: '77' }), 'ready');
  assert.equal(dlc.dlcState({ root: dir, steam: steam(false), appId: '77' }), 'store', 'copied files are not a licence');
  assert.equal(dlc.dlcState({ root: dir, steam: { apps: { isDlcInstalled() { throw new Error('no'); } } }, appId: '77' }), 'store');
  const file = path.join(dir, 'dlc-config.json');
  writeFileSync(file, '{"keratsini":"77"}');
  assert.equal(dlc.dlcAppId({ file }), '77');
  assert.equal(dlc.dlcAppId({ env: { STEAM_DLC_APP_ID_KERATSINI: '88' }, file }), '88');
  assert.equal(dlc.dlcAppId({ env: { STEAM_DLC_APP_ID_KERATSINI: 'x' }, file: path.join(dir, 'none') }), '');
});

test('the DLC keeps its own save, apart from the slots of the main game', t => {
  const { log } = startMain(t);
  const call = (name, ...args) => { const event = {}; log.ipc.get(name)(event, ...args); return event.returnValue; };
  assert.equal(call('save:load', 'keratsini'), null);
  assert.equal(call('save:store', 'keratsini', '{"mission":3}'), true);
  assert.equal(call('save:load', 'keratsini'), '{"mission":3}');
  assert.equal(call('save:load', '../keratsini'), null);
  assert.equal('keratsini' in call('save:read-all'), false);
});
