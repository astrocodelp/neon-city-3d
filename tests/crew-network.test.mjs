// Real sockets. Against the local server by default; CREW_URL=ws://... runs the same against another
// one (`npx wrangler dev`, or the live server).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { VERSION } from '../js/net/protocol.js';
import { heistById } from '../js/heists.js';

const REMOTE = process.env.CREW_URL;
async function server(t, options) {
  if (REMOTE) return { url: REMOTE };
  const { attachCrew } = await import('../server/local.mjs');
  const http = createServer(), crew = attachCrew(http, options);
  await new Promise(done => http.listen(0, '127.0.0.1', done));
  t.after(() => { crew.close(); http.close(); });
  return { url: 'ws://127.0.0.1:' + http.address().port, crew };
}
function connect(url) {
  const ws = new WebSocket(url), got = [], waits = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); got.push(m); for (const w of [...waits]) if (w.test(m)) { waits.splice(waits.indexOf(w), 1); w.done(m); } };
  const c = {
    got, ws,
    open: new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Error('no connection to ' + url)); }),
    say: m => ws.send(JSON.stringify(m)),
    next: (type, test = () => true, ms = 15000) => {
      const hit = m => m.t === type && test(m), old = got.find(hit);
      if (old) return Promise.resolve(old);
      return new Promise((done, fail) => { const w = { test: hit, done }; waits.push(w); setTimeout(() => fail(new Error('no ' + type)), ms).unref(); });
    },
    close: () => ws.close(),
  };
  return c;
}
async function queued(t, url, type) { const c = connect(url + '/queue'); t.after(() => c.close()); await c.open; c.say({ t: type, v: VERSION }); return c; }
async function seated(t, url, code, extra = {}) {
  const c = connect(url + '/room/' + code); t.after(() => c.close()); await c.open;
  c.say({ t: 'join', v: VERSION, name: 'P', ...extra });
  return c;
}

test('quick match puts three together, who then see each other', async t => {
  const { url } = await server(t);
  const waiting = await Promise.all([1, 2, 3].map(() => queued(t, url, 'quick')));
  const codes = await Promise.all(waiting.map(c => c.next('match').then(m => m.code)));
  assert.equal(new Set(codes).size, 1);
  const crew = await Promise.all(codes.map((code, i) => seated(t, url, code, { name: 'P' + i })));
  const ids = await Promise.all(crew.map(c => c.next('welcome').then(m => m.you)));
  assert.deepEqual([...ids].sort(), [1, 2, 3]);
  crew[0].say({ t: 's', x: 12, y: 0, z: 34, yaw: 1 });
  for (const c of crew.slice(1)) assert.equal((await c.next('s', m => m.id === ids[0])).x, 12);
  const fourth = await seated(t, url, codes[0]);
  assert.equal((await fourth.next('refused')).reason, 'full');
});

test('quick match never leads into a full room or one everybody has left', async t => {
  const { url } = await server(t);
  for (let round = 0; round < 3; round++) {
    const waiting = await Promise.all([1, 2, 3].map(() => queued(t, url, 'quick')));
    const code = (await Promise.all(waiting.map(c => c.next('match'))))[0].code;
    const crew = await Promise.all([1, 2, 3].map(() => seated(t, url, code)));
    await Promise.all(crew.map(c => c.next('welcome')));
    await new Promise(done => setTimeout(done, 700)); // the count is on its way
    const late = await queued(t, url, 'quick');
    assert.notEqual((await late.next('match', () => true, 1500).catch(() => null))?.code, code, 'full');
    late.close();
    for (const c of crew) c.close();
    await new Promise(done => setTimeout(done, 700));
    const last = await queued(t, url, 'quick');
    assert.notEqual((await last.next('match', () => true, 1500).catch(() => null))?.code, code, 'empty');
    last.close();
  }
});

test('a private room opens by its code only, and quick match never lands in it', async t => {
  const { url } = await server(t);
  const { code, public: isPublic } = await (await queued(t, url, 'private')).next('match');
  assert.equal(isPublic, false);
  await (await seated(t, url, code)).next('welcome');
  const stranger = await queued(t, url, 'quick');
  // On a live server somebody else's public room may be open; this one never is.
  const other = await stranger.next('match', () => true, 2500).catch(() => null);
  if (!REMOTE) assert.equal(other, null);
  assert.notEqual(other?.code, code);
  stranger.close();
  await (await seated(t, url, code)).next('welcome');
  const wrong = await seated(t, url, 'ZZZZZZ');
  assert.equal((await wrong.next('refused')).reason, 'nocode');
});

test('a lost connection gets the same seat back in the middle of a contract', async t => {
  const { url } = await server(t);
  const { code } = await (await queued(t, url, 'private')).next('match');
  const a = await seated(t, url, code), b = await seated(t, url, code);
  const { you, token } = await b.next('welcome');
  a.say({ t: 's', x: 0, y: 0, z: 0, yaw: 0 });
  await a.next('welcome'); a.say({ t: 'start', id: 'harbor-ghost' });
  await b.next('room', m => m.job);
  b.close();
  await a.next('room', m => m.players.some(p => p.id === you && !p.on));
  const again = await seated(t, url, code, { token });
  assert.equal((await again.next('welcome')).you, you);
  assert.equal((await again.next('room', m => m.job)).job.id, 'harbor-ghost');
});

test('a whole contract over a slow, uneven connection', async t => {
  const { url } = await server(t, { delay: 100, jitter: 80 });
  const { code } = await (await queued(t, url, 'private')).next('match');
  const crew = [await seated(t, url, code)]; await crew[0].next('welcome');
  crew.push(await seated(t, url, code)); await crew[1].next('welcome');
  const id = 'after-hours-ledger', { stages } = heistById(id);
  const at = (c, s, extra = {}) => c.say({ t: 's', x: s.x, y: 0, z: s.z, yaw: 0, ...(s.room ? { in: s.room } : {}), ...extra });
  for (const c of crew) at(c, { x: 0, z: 0 });
  crew[0].say({ t: 'start', id });
  const { job } = await crew[1].next('room', m => m.job);
  for (const [c, n] of [[crew[0], 1], [crew[1], 2]]) { at(c, stages[n]); c.say({ t: 'task', stage: n, run: job.run }); }
  await crew[0].next('room', m => m.job?.stage === 3);
  at(crew[1], stages[3]); crew[1].say({ t: 'task', stage: 3, run: job.run });
  await crew[0].next('alarm');
  crew[0].say({ t: 'pol', heat: 0 });
  for (const c of crew) at(c, stages[4], { car: { id: 'car-1', model: 'Taxi', h: 0 } });
  await crew[0].next('room', m => m.job?.stage === 5);
  for (const c of crew) at(c, stages[5]);
  const over = await crew[1].next('over');
  assert.equal(over.result, 'paid');
  assert.equal(over.shares[1] + over.shares[2], over.pot);
});

test('the live server, once there is one, is allowed by the page headers', async () => {
  const { readFile } = await import('node:fs/promises');
  const { CREW_SERVER } = await import('../js/net/link.js');
  if (!CREW_SERVER) return;
  assert.match(CREW_SERVER, /^wss:\/\/[^/]+$/);
  const csp = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url))).headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
  assert.ok(csp.split(';').find(d => d.trim().startsWith('connect-src')).includes(CREW_SERVER));
});
