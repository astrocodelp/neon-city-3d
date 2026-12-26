// Steam friends in a crew room. The room itself is the same one web and phone players use; the Steam
// lobby only carries its code to the friends who are invited, so everybody can play together.
// Private lobbies: nobody sees one or gets in without an invitation.
const KEY = 'room', PLAYERS = 3;
const roomCode = value => (typeof value === 'string' && /^[A-Z0-9]{6}$/.test(value) ? value : null);

/** Steam starts the game with `+connect_lobby <id>` when a friend accepts while it is closed. */
function lobbyFrom(argv = []) {
  const id = argv[argv.indexOf('+connect_lobby') + 1];
  return argv.includes('+connect_lobby') && /^\d{5,20}$/.test(id || '') ? BigInt(id) : null;
}

/**
 * open(code) loads the room in the game window. Steam's invitation window is part of its overlay;
 * without one, byHand(code) helps the player to send the code in a Steam chat.
 */
function createSteamCrew({ steam, open, overlay = true, byHand = () => {}, warn = () => {} }) {
  let lobby = null, code = null, making = null, listener = null;
  const leave = () => { try { lobby?.leave(); } catch { /* already gone */ } lobby = null; code = null; };

  async function make(next) {
    const made = await steam.matchmaking.createLobby(0 /* Private */, PLAYERS);
    if (!made.setData(KEY, next)) { made.leave(); throw new Error('lobby data refused'); }
    return made;
  }
  async function invite(value) {
    const next = roomCode(value);
    if (!next) return false;
    try {
      if (code !== next) {
        if (making) await making.catch(() => {});
        if (code !== next) {
          leave();
          making = make(next);
          lobby = await making; code = next;
        }
      }
      if (!overlay) { await byHand(next); return 'chat'; }
      lobby.openInviteDialog();
      return 'overlay';
    } catch (error) { warn('Steam invite failed:', error?.message || error); return false; } finally { making = null; }
  }
  async function join(id) {
    try {
      const joined = await steam.matchmaking.joinLobby(id), next = roomCode(joined.getData(KEY));
      if (!next) { joined.leave(); return false; }
      if (next !== code) leave();
      lobby = joined; code = next;
      open(next);
      return true;
    } catch (error) { warn('Steam room not joined:', error?.message || error); return false; }
  }
  return {
    invite, join, leave,
    listen() { listener = steam.callback.register(8 /* GameLobbyJoinRequested */, event => { join(event.lobby_steam_id); }); return listener; },
    stop() { try { listener?.disconnect(); } catch { /* optional */ } leave(); },
  };
}
module.exports = { createSteamCrew, lobbyFrom, roomCode };
