// The connection to the room server: where it is, the matchmaking queue and one room link that
// comes back by itself. No game rules here.
import { VERSION } from './protocol.js';
import { isNativeShell } from '../pwa.js';

// The live room server (docs/MULTIPLAYER.md). Empty: the crew menu stays hidden.
export const CREW_SERVER = 'wss://neon-city-crew.neon-city-3d.workers.dev';

/** ws:// or wss:// address, or '' when there is no server for this build. */
export function crewServer({ location = globalThis.location, root = globalThis, live = CREW_SERVER } = {}) {
  // Local play over http: tools/serve.mjs has the rooms on the same port, unless ?crew= names another.
  if (location?.protocol === 'http:' && !isNativeShell(root)) {
    const other = new URLSearchParams(location.search).get('crew');
    return other && /^wss?:\/\//.test(other) ? other.replace(/\/$/, '') : `ws://${location.host}/crew`;
  }
  return live;
}

export const REASONS = {
  full: 'This room is full. Three can play together.', nocode: 'No room has this code. Check it, or make a new room.',
  version: 'Your game is not up to date. Reload it and try again.', kicked: 'The host removed you from the room.',
  elsewhere: 'You joined from another window.', busy: 'Too many players are waiting. Try again in a minute.',
  flood: 'The connection was cut.', server: 'The room server has a problem. Try again in a minute.', offline: 'No connection to the room server.',
};
const FINAL = ['elsewhere', 'full', 'nocode', 'kicked', 'version']; // trying again would not help
const QUIET = 45_000, PING = 15_000, TRIES = 5;
const read = event => { try { return JSON.parse(event.data); } catch { return null; } };

/** type: 'quick' or 'private'. Returns cancel(). */
export function findRoom(server, type, { onWaiting = () => {}, onMatch, onError, Socket = globalThis.WebSocket }) {
  let ws, over = false, failed = 0, timer = 0;
  const end = () => { over = true; clearTimeout(timer); try { ws.close(); } catch { /* not open yet */ } };
  (function open() {
    ws = new Socket(server + '/queue');
    ws.onopen = () => ws.send(JSON.stringify({ t: type, v: VERSION }));
    ws.onmessage = event => {
      const m = read(event);
      if (over || !m) return;
      failed = 0;
      if (m.t === 'waiting') onWaiting(m.n);
      else if (m.t === 'match') { end(); onMatch(m.code); }
      else if (m.t === 'refused') { end(); onError(m.reason); }
    };
    ws.onclose = () => {
      if (over) return;
      if (++failed >= TRIES) { over = true; onError('offline'); } else timer = setTimeout(open, 500 * failed);
    };
  })();
  return end;
}

/** One room. hello() is what to say on every (re)connection. onState: 'on' | 'lost' | 'refused'. */
export function createLink({ url, hello, onMessage, onState = () => {}, Socket = globalThis.WebSocket }) {
  let ws = null, over = false, wait = 0, heard = 0, timer = 0;
  const now = () => performance.now();
  function open() {
    clearTimeout(timer);
    const mine = ws = new Socket(url);
    heard = now();
    mine.onopen = () => mine.send(JSON.stringify({ t: 'join', v: VERSION, ...hello() }));
    mine.onmessage = event => {
      if (mine !== ws || over) return;
      heard = now();
      const m = read(event);
      if (!m) return;
      if (m.t === 'refused') { stop(); onState('refused', m.reason); return; }
      if (m.t === 'welcome') { wait = 0; onState('on'); }
      onMessage(m);
    };
    mine.onclose = event => {
      if (mine !== ws || over) return;
      if (FINAL.includes(event.reason)) { stop(); onState('refused', event.reason); return; }
      retry();
    };
  }
  function retry() {
    ws = null;
    onState('lost');
    wait = Math.min(5000, wait ? wait * 1.6 : 400);
    clearTimeout(timer);
    timer = setTimeout(open, wait * (0.8 + Math.random() * 0.4));
  }
  const drop = () => { const old = ws; if (!old || over) return; retry(); try { old.close(); } catch { /* gone */ } };
  const beat = setInterval(() => {
    if (ws?.readyState !== 1) return;
    if (now() - heard > QUIET) drop(); else ws.send('{"t":"ping"}');
  }, PING);
  // The phone came back from a tunnel or from standby: do not wait for the next try.
  const wake = () => { if (!over && ws?.readyState !== 1 && ws?.readyState !== 0) { wait = 0; open(); } };
  globalThis.addEventListener?.('online', wake);
  globalThis.addEventListener?.('offline', drop);
  function stop() {
    over = true; clearTimeout(timer); clearInterval(beat);
    globalThis.removeEventListener?.('online', wake); globalThis.removeEventListener?.('offline', drop);
    try { ws?.close(); } catch { /* gone */ }
  }
  open();
  return {
    send(m) { if (ws?.readyState !== 1 || ws.bufferedAmount > 64_000) return false; ws.send(JSON.stringify(m)); return true; },
    leave() { if (ws?.readyState === 1) ws.send('{"t":"leave"}'); stop(); },
    stop, drop, get on() { return ws?.readyState === 1; },
  };
}
