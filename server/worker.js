// The room server on Cloudflare. One Durable Object is the matchmaking queue, and each room is one
// more, so everybody in a room meets in the same place. The rules are in room.js and queue.js.
import { createQueue } from './queue.js';
import { createRoom } from './room.js';
import { MAX_MESSAGE, parse, readCode } from '../js/net/protocol.js';

const EMPTY_FOR = 30 * 60_000, REPORT_EVERY = 20_000;

// The game's own pages: the site, the Android shell, the desktop build (file:) and local play.
export function allowed(origin, list = '') {
  if (origin === null || origin === 'null' || origin === 'file://') return true;
  return list.split(',').map(s => s.trim()).includes(origin) || /^(https?|capacitor):\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

const send = (ws, text) => { try { ws.send(text); } catch { /* already gone */ } };
const close = (ws, reason) => { try { ws.close(4000, reason); } catch { /* already gone */ } };
const text = data => (typeof data === 'string' && data.length <= MAX_MESSAGE ? parse(data) : null);
function socket() {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  return { server, response: new Response(null, { status: 101, webSocket: client }) };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Neon City rooms', { headers: { 'cache-control': 'no-store' } });
    if (!allowed(request.headers.get('Origin'), env.ORIGINS)) return new Response('Origin not allowed', { status: 403 });
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' });
      if (!success) return new Response('Too many connections', { status: 429 });
    }
    if (pathname === '/queue') return env.QUEUE.get(env.QUEUE.idFromName('main')).fetch(request);
    const code = pathname.startsWith('/room/') ? readCode(pathname.slice(6)) : null;
    if (!code) return new Response('Not found', { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request);
  },
};

export class Queue {
  constructor(state, env) {
    this.timer = 0;
    this.sockets = new Set();
    this.queue = createQueue({ send, close, open: async (code, isPublic) => {
      const res = await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/open', { method: 'POST', body: JSON.stringify({ code, isPublic }) });
      if (!res.ok) throw new Error('room not opened');
    } });
  }
  async fetch(request) {
    if (request.method === 'POST') {
      const { code, seats } = await request.json();
      await this.queue.report(code, seats, Date.now());
      return new Response('ok');
    }
    const { server, response } = socket();
    this.sockets.add(server);
    this.timer ||= setInterval(() => this.queue.tick(Date.now()), 500);
    server.addEventListener('message', event => { this.queue.message(server, text(event.data), Date.now()); });
    const gone = () => {
      this.queue.leave(server); this.sockets.delete(server);
      if (!this.sockets.size) { clearInterval(this.timer); this.timer = 0; } // nobody waits: let it sleep
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return response;
  }
}

export class Room {
  constructor(state, env) {
    this.state = state; this.env = env; this.room = null; this.timer = 0; this.said = -1; this.saidAt = 0; this.telling = false;
  }
  async fetch(request) {
    if (request.method === 'POST') {
      if (await this.state.storage.get('open')) return new Response('code in use', { status: 409 });
      await this.state.storage.put('open', await request.json());
      await this.state.storage.setAlarm(Date.now() + EMPTY_FOR);
      return new Response('ok');
    }
    const open = await this.state.storage.get('open');
    const { server, response } = socket();
    if (!open) { send(server, JSON.stringify({ t: 'refused', reason: 'nocode' })); close(server, 'nocode'); return response; }
    this.open = open;
    this.room ||= createRoom({ code: open.code, send, close });
    this.timer ||= setInterval(() => this.tick(), 250);
    let seated = false;
    server.addEventListener('message', event => {
      const m = text(event.data);
      if (m?.t === 'join') { if (!seated) seated = !!this.room.join(server, m, Date.now()); } else this.room.message(server, m, Date.now());
      this.report();
    });
    const gone = () => { this.room.leave(server, Date.now()); this.report(); };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return response;
  }
  tick() {
    this.room.tick(Date.now());
    this.report();
    if (!this.room.size) { clearInterval(this.timer); this.timer = 0; }
  }
  report() {
    const n = this.room.taken;
    if (!this.open.isPublic || this.telling || (n === this.said && Date.now() - this.saidAt < REPORT_EVERY)) return;
    this.said = n; this.saidAt = Date.now();
    this.telling = true; // one at a time: two on their way could overtake each other and leave an old count
    this.env.QUEUE.get(this.env.QUEUE.idFromName('main'))
      .fetch('https://queue/report', { method: 'POST', body: JSON.stringify({ code: this.open.code, seats: n }) }).then(res => { if (!res.ok) this.said = -1; }, () => { this.said = -1; })
      .finally(() => { this.telling = false; if (this.said !== -1) this.report(); }); // a failed one goes with the next tick
  }
  // The code stays good for half an hour after the last player, then the room is forgotten.
  async alarm() {
    if (this.room?.size) return this.state.storage.setAlarm(Date.now() + EMPTY_FOR);
    await this.state.storage.deleteAll();
  }
}
