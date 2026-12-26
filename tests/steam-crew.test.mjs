import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { createSteamCrew, lobbyFrom } = createRequire(import.meta.url)('../desktop/steam-crew.cjs');

// Steam as two players see it: lobbies by id, with their data.
function fakeSteam() {
  const lobbies = new Map(), log = [];
  let next = 109775240000000000n, asked = null;
  const view = l => ({ id: l.id, setData: (k, v) => { l.data[k] = v; return true; }, getData: k => l.data[k] ?? null, leave: () => log.push('leave ' + l.data.room), openInviteDialog: () => log.push('invite ' + l.data.room) });
  return { lobbies, log, ask: id => asked({ lobby_steam_id: id, friend_steam_id: 1n }),
    matchmaking: {
      createLobby: async (type, max) => { const l = { id: ++next, type, max, data: {} }; lobbies.set(l.id, l); return view(l); },
      joinLobby: async id => { if (!lobbies.has(id)) throw new Error('gone'); return view(lobbies.get(id)); },
    },
    callback: { register: (type, fn) => { assert.equal(type, 8); asked = fn; return { disconnect() {} }; } } };
}
const settle = () => new Promise(done => setTimeout(done, 5));

test('an invited Steam friend lands in the same room; the lobby is private and for three', async () => {
  const steam = fakeSteam(), opened = [];
  const host = createSteamCrew({ steam, open: () => {} }), friend = createSteamCrew({ steam, open: c => opened.push(c) });
  assert.equal(await host.invite('ABC234'), 'overlay');
  assert.equal(await host.invite('ABC234'), 'overlay', 'a second invitation uses the same lobby');
  assert.equal(steam.lobbies.size, 1);
  const [lobby] = steam.lobbies.values();
  assert.deepEqual([lobby.type, lobby.max], [0, 3]);
  friend.listen(); steam.ask(lobby.id); await settle();
  assert.deepEqual(opened, ['ABC234']);
});

test('without the overlay the player gets the code to paste, not a button that does nothing', async () => {
  const steam = fakeSteam(), sent = [];
  const crew = createSteamCrew({ steam, open: () => {}, overlay: false, byHand: async c => sent.push(c) });
  assert.equal(await crew.invite('ABC234'), 'chat');
  assert.deepEqual(sent, ['ABC234']);
  assert.ok(!steam.log.some(l => l.startsWith('invite')));
});

test('bad codes, a lobby without a room and a lost lobby open nothing', async () => {
  const steam = fakeSteam(), opened = [], crew = createSteamCrew({ steam, open: c => opened.push(c) });
  assert.equal(await crew.invite('../../x'), false);
  const l = await steam.matchmaking.createLobby(0, 3);
  l.setData('room', 'x&debug');
  assert.equal(await crew.join(l.id), false);
  assert.equal(await crew.join(5n), false);
  assert.deepEqual(opened, []);
});

test('Steam starts the game with the lobby in its arguments', () => {
  assert.equal(lobbyFrom(['game', '+connect_lobby', '109775240000000001']), 109775240000000001n);
  assert.equal(lobbyFrom(['game', '+connect_lobby', 'x']), null);
  assert.equal(lobbyFrom(['game']), null);
});

test('started from a non-Steam shortcut, the game uses its own app id', () => {
  const { steamAppId } = createRequire(import.meta.url)('../desktop/shell-rules.cjs');
  assert.equal(steamAppId({ env: { SteamAppId: '2762078078' }, fileText: '480', packaged: true }), 480);
  assert.equal(steamAppId({ env: { SteamAppId: '1234560' }, fileText: '480', packaged: true }), 1234560);
});
