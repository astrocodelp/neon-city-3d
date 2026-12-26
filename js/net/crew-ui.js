// What the player sees of a crew room: the box on the start screen, the page in the phone and the
// list of players in the city.
import { HEISTS, heistById } from '../heists.js';
import { COLORS, SIGNALS, readCode, readName } from './protocol.js';
import { REASONS, findRoom } from './link.js';

export const CREW_NAME = 'neon-city-crew-name';
const SITE = 'https://neon-city-3d-khaki.vercel.app/';
const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };

export function crewName(storage) { try { return readName(storage.getItem(CREW_NAME) || ''); } catch { return 'Player'; } }

/** The address that opens a room, or the way back without one. Other options (?debug) stay. */
export function roomUrl(code, location = globalThis.location) {
  const params = new URLSearchParams(location.search);
  params.delete('room');
  if (code) params.set('room', code);
  const text = params.toString();
  return location.pathname + (text ? '?' + text : '');
}
const invite = code => (/^https?:$/.test(location.protocol) && !window.Capacitor ? location.origin + location.pathname : SITE) + '?room=' + code;

async function share(code, say) {
  const url = invite(code), text = 'Join my crew in Neon City. Room code: ' + code;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Neon City', text, url }); return; }
    await navigator.clipboard.writeText(url);
    say('Invite link copied.');
  } catch (e) { if (e?.name !== 'AbortError') say('Room code: ' + code); }
}

/** The start screen: quick match, a private room, or a friend's code. */
export function crewBox(root, { server, storage, room = null, go, leave, steam = null }) {
  const name = root.querySelector('#crew-name'), form = root.querySelector('#crew-join'), codeBox = root.querySelector('#crew-code');
  const note = root.querySelector('#crew-note'), quick = root.querySelector('#crew-quick'), own = root.querySelector('#crew-private'), stop = root.querySelector('#crew-cancel');
  let cancel = null;
  const say = text => { note.textContent = text; };
  root.hidden = false;
  root.querySelector('#crew-find').hidden = !!room;
  root.querySelector('#crew-room').hidden = !room;
  if (room) {
    root.querySelector('#crew-room-code').textContent = room;
    root.querySelector('#crew-share').onclick = () => share(room, say);
    root.querySelector('#crew-leave').onclick = leave;
    const friends = root.querySelector('#crew-steam');
    friends.hidden = !steam;
    friends.onclick = () => steam.invite();
    return { say };
  }
  name.value = crewName(storage) === 'Player' ? '' : crewName(storage);
  name.onchange = () => { try { storage.setItem(CREW_NAME, readName(name.value)); } catch { /* optional */ } };
  function busy(on) { quick.disabled = own.disabled = on; stop.hidden = !on; for (const c of form.elements) c.disabled = on; }
  function find(type) {
    name.onchange();
    busy(true);
    say(type === 'quick' ? 'Looking for players…' : 'Making a room…');
    cancel = findRoom(server, type, {
      onWaiting: n => say(n > 1 ? `${n} players are waiting. The game starts in a moment.` : 'You are the first one here. Waiting for others…'),
      onMatch: code => { say('Room found. Loading…'); go(code); },
      onError: reason => { busy(false); say(REASONS[reason] ?? REASONS.server); },
    });
  }
  quick.onclick = () => find('quick');
  own.onclick = () => find('private');
  stop.onclick = () => { cancel?.(); busy(false); say(''); };
  form.onsubmit = event => {
    event.preventDefault();
    name.onchange();
    const code = readCode(codeBox.value);
    if (code) go(code); else say('A room code has 6 letters and numbers.');
  };
  return { say };
}

/** The Crew page in the phone. */
export function crewPage(root, { crew, leave, steam = null }) {
  const note = el('p', { className: 'crew-line' }), body = el('div', { className: 'crew-body' });
  note.setAttribute('role', 'status');
  root.append(note, body);
  const say = text => { note.textContent = text; };
  const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
  function render() {
    const { roster, job, isHost } = crew;
    const players = el('ul', { className: 'crew-players' }, ...roster.map(p => {
      const dot = el('i'); dot.style.background = COLORS[p.id - 1];
      const row = el('li', {}, dot, el('span', { textContent: p.name + (p.me ? ' (you)' : '') + (p.host ? ' · host' : '') + (p.on ? '' : ' · reconnecting') }));
      if (isHost && !p.me) row.append(button('Remove', () => crew.kick(p.id)));
      return row;
    }));
    const share_ = el('div', { className: 'crew-row' }, el('b', { textContent: crew.code }), button('Invite', () => share(crew.code, say)));
    if (steam?.on()) share_.append(button('Steam friends', () => steam.invite()));
    const parts = [el('h4', { textContent: 'Room code' }), share_, el('h4', { textContent: `Players ${roster.length}/3` }), players,
      el('h4', { textContent: 'Signals' }), el('div', { className: 'crew-row' }, ...SIGNALS.map((text, n) => button(text, () => crew.signal(n))))];
    parts.push(el('h4', { textContent: 'Contract' }));
    if (job) {
      parts.push(el('p', { textContent: heistById(job.id).title + ' · $' + job.pot.toLocaleString('en-US') + ' for the crew' }));
      if (isHost) parts.push(button('Stop the contract', () => crew.stopJob(), 'crew-warn'));
    } else if (isHost) parts.push(el('ul', { className: 'crew-jobs' }, ...HEISTS.map(h => el('li', {}, button(`${h.title} · $${Math.round(h.reward * (1 + 0.5 * (roster.filter(p => p.on).length - 1))).toLocaleString('en-US')}`, () => crew.start(h.id))))));
    else parts.push(el('p', { textContent: 'The host picks the contract.' }));
    parts.push(el('p', { textContent: 'The pay is split between everybody who stands at the fixer. You can hurt each other at any time. Only heist pay is kept in your own game.' }), button('Leave the room', leave, 'crew-warn'));
    body.replaceChildren(...parts);
  }
  return { render };
}

/** The list in the corner of the city. */
export function crewHud(root, { crew }) {
  let last = '';
  return {
    update({ health }) {
      const { roster, job, state } = crew;
      const rows = roster.map(p => ({ id: p.id, name: p.me ? 'You' : p.name, hp: Math.round(p.me ? health : p.s?.hp ?? 100), text: !p.on ? 'reconnecting' : p.down ? 'down: stay close to help' : p.signal || (p.s?.in ? 'indoors' : '') }));
      const line = state === 'lost' ? 'Connection lost. Trying again…' : state === 'joining' ? 'Joining…'
        : job?.wait != null ? `Waiting for the crew · ${job.wait} s` : crew.gathering ? 'The whole crew goes to the gold ring' : job ? '' : crew.isHost ? 'Pick a contract: phone, Crew' : 'The host picks a contract';
      const key = JSON.stringify([rows, line]);
      if (key === last) return;
      last = key;
      root.replaceChildren(...rows.map(r => {
        const dot = el('i'); dot.style.background = COLORS[r.id - 1];
        const bar = el('meter', { min: 0, max: 100, value: r.hp }); bar.setAttribute('aria-label', r.name + ' health');
        return el('div', { className: 'crew-hud-row' }, dot, el('span', { textContent: r.name }), bar, el('small', { textContent: r.text }));
      }), el('p', { textContent: line, hidden: !line }));
    },
  };
}
