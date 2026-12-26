// The room server on Node: for playing and testing on one machine or a home network.
// It runs the same rules as the Cloudflare one (worker.js).
//
//   node server/local.mjs [port]          (default 8787)
//   tools/serve.mjs mounts it at /crew, so a local game finds it by itself.
//
// `delay` and `jitter` hold every message back by that many ms, to play as over a bad connection.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { createQueue } from './queue.js';
import { createRoom } from './room.js';
import { MAX_MESSAGE, parse, readCode } from '../js/net/protocol.js';

const EMPTY_FOR = 30 * 60_000;

export function attachCrew(http, { prefix = '', delay = 0, jitter = 0 } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE * 4 });
  const rooms = new Map(), now = () => Date.now(), sockets = new Set();
  // Late, but in order, as a real connection is.
  const later = (ws, key, fn) => {
    if (!delay && !jitter) return fn();
    const line = ws[key] ??= { at: 0, waiting: [] };
    line.at = Math.max(line.at, now() + delay + Math.random() * jitter);
    if (line.waiting.push({ at: line.at, fn }) === 1) next(line);
  };
  const next = line => setTimeout(() => { line.waiting.shift().fn(); if (line.waiting.length) next(line); }, Math.max(0, line.waiting[0].at - now()));
  const send = (ws, text) => later(ws, 'outAt', () => { if (ws.readyState === 1) ws.send(text); });
  const close = (ws, reason) => later(ws, 'outAt', () => ws.close(4000, reason));
  const queue = createQueue({ send, close, open: async (code, isPublic) => { openRoom(code, isPublic); } });

  function openRoom(code, isPublic) {
    if (rooms.has(code)) throw new Error('code in use');
    rooms.set(code, { room: createRoom({ code, send, close }), isPublic, said: -1, usedAt: now(), saidAt: 0 });
  }
  function report(code, r) {
    const n = r.room.taken;
    if (r.room.online) r.usedAt = now();
    if (r.isPublic && (n !== r.said || now() - r.saidAt > 20_000)) { r.said = n; r.saidAt = now(); queue.report(code, n, now()); }
  }
  const timer = setInterval(() => {
    for (const [code, r] of rooms) {
      r.room.tick(now()); report(code, r);
      if (!r.room.size && now() - r.usedAt > EMPTY_FOR) rooms.delete(code);
    }
    queue.tick(now());
  }, 250);
  timer.unref?.();

  function serve(ws, path) {
    sockets.add(ws);
    ws.on('close', () => sockets.delete(ws));
    ws.on('error', () => {});
    if (path === '/queue') {
      ws.on('message', data => later(ws, 'inAt', () => queue.message(ws, parse(String(data)), now())));
      ws.on('close', () => queue.leave(ws));
      return;
    }
    const code = readCode(path.slice('/room/'.length)), r = rooms.get(code);
    if (!r) { send(ws, JSON.stringify({ t: 'refused', reason: 'nocode' })); return close(ws, 'nocode'); }
    ws.on('message', data => later(ws, 'inAt', () => {
      const m = parse(String(data));
      if (m?.t === 'join') { if (!ws.seated) ws.seated = !!r.room.join(ws, m, now()); } else r.room.message(ws, m, now());
      report(code, r);
    }));
    ws.on('close', () => { r.room.leave(ws, now()); report(code, r); });
  }
  http.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const path = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : '';
    if (path !== '/queue' && !path.startsWith('/room/')) return socket.destroy();
    wss.handleUpgrade(req, socket, head, ws => serve(ws, path));
  });
  return {
    rooms, queue,
    /** Cuts every connection, as a lost network does. */
    cut() { for (const ws of sockets) ws.terminate(); },
    close() { clearInterval(timer); for (const ws of sockets) ws.terminate(); wss.close(); },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 8787);
  const http = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('Neon City rooms'); });
  attachCrew(http, { delay: Number(process.env.DELAY) || 0, jitter: Number(process.env.JITTER) || 0 });
  http.listen(port, () => console.log(`Crew rooms at ws://localhost:${port}`));
}
