// The Secrets page of the phone and the map mark. Text only goes in through textContent: some of
// it was written by a model or read from a save file.
import { factsFor, REASONS } from './ai/secret-writer.js';

/** The plain note under a clue: what to type, dial or press. `words` picks keys, touch or a pad. */
export function noteFor(p, words = k => k) {
  if (p.kind === 'tune') { const f = Number(p.code); return `Tuner: try ${(f - 0.4).toFixed(1)} to ${(f + 0.4).toFixed(1)}.`; }
  if (p.kind === 'dial') return `Number: ${p.code}.`;
  if (p.kind === 'say') return `Password: ${p.code}. Say it to ${p.npc}.`;
  if (p.kind === 'photo') return words('Photo mode: F2.', 'Tap Photo.', 'Photo mode: R3.');
  return '';
}

export function drawSecretMark(ctx, x, y) {
  ctx.beginPath();
  ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath();
  ctx.fillStyle = '#5fe3a1'; ctx.strokeStyle = '#0b1120'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#05261a'; ctx.font = '800 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', x, y + .5);
}

export function secretsPhone(root, { secrets, writer, words = k => k, ai = () => ({}), enableAI = () => {}, legends = () => [], shareUrl = () => '',
  onFound = () => {}, click = () => {}, nav = typeof navigator === 'undefined' ? null : navigator }) {
  const doc = root.ownerDocument;
  const find = id => root.querySelector('#' + id);
  const el = (tag, text, className) => { const e = doc.createElement(tag); if (text) e.textContent = text; if (className) e.className = className; return e; };
  const put = (id, value) => { const e = find(id); if (e.textContent !== value) e.textContent = value; };
  let drawn = '', timer = 0, hold = 0, freq = 98.1, digits = '', opened = new Set();

  function button(label, id, run) {
    const b = el('button', label);
    b.type = 'button';
    b.dataset.secret = id;
    b.onclick = () => { click(); run(); render(); };
    return b;
  }

  function howWritten(p) {
    const box = el('details'), log = writer.log(p.id);
    box.open = opened.has(p.id);
    box.ontoggle = () => { box.open ? opened.add(p.id) : opened.delete(p.id); };
    box.append(el('summary', 'How this was written'), el('p', 'The game chose the secret, the trigger and the pay. ' + (p.by === 'device' ? 'The model wrote the words.' : 'The model was only asked for the words.')));
    const facts = el('ul');
    for (const fact of factsFor(p)) facts.append(el('li', fact));
    box.append(facts);
    // An answer that was rude or out of the story is not repeated here.
    if (log?.raw && !log.failed.some(f => f === 'polite' || f === 'in-world')) box.append(el('pre', log.raw));
    const passed = log && (log.ok && !log.late ? `Passed every check in ${(log.ms / 1000).toFixed(1)} s.`
      : log.late ? 'Arrived too late, kept the scripted clue.'
        : `The model tried and the game kept the scripted clue: ${log.failed.map(f => REASONS[f]).join(', ')}.`);
    box.append(el('p', passed || 'Written earlier on this device.'));
    return box;
  }

  function row(p, i, ready, busy) {
    const li = el('li');
    if (!p.shown) {
      li.className = 'hidden';
      li.textContent = `Secret ${i + 1}: no clue yet. Clues come by text, from chalk marks on the ground, on the car radio and near fixers.`;
      return li;
    }
    li.className = p.found ? 'found' : '';
    li.dataset.id = p.id;
    li.append(el('b', p.name));
    if (p.found) {
      li.append(el('p', `“${p.line}” (${p.npc || p.who})`), el('p', `Found on ${p.foundAt}`, 'secrets-small'));
    } else {
      li.append(el('p', p.clue));
      const note = noteFor(p, words);
      if (note) li.append(el('p', note, 'secrets-extra'));
      const hint = secrets.hintOf(p);
      if (hint) li.append(el('p', hint.text, 'secrets-hint'));
    }
    li.append(el('span', p.by === 'device' ? `Written on this device by ${p.label}` : 'Scripted clue', 'secrets-badge ' + p.by));
    if (!p.found) {
      const row = el('div', '', 'secrets-buttons'), hint = secrets.hintOf(p);
      if (!hint || hint.more) row.append(button('Hint', p.id, () => secrets.hint(p.id)));
      if (ready) {
        const again = button(busy === p.id ? 'Writing…' : 'Rewrite', p.id, () => { writer.rewrite(p.id).then(render); });
        again.disabled = busy === p.id;
        row.append(again);
      }
      if (row.childElementCount) li.append(row);
    }
    if (p.by === 'device' || writer.log(p.id)) li.append(howWritten(p));
    return li;
  }

  function status(state) {
    const { n, total, job } = state;
    if (state.state === 'off') return 'Clues are scripted. With on-device AI, this device writes new ones for every game.';
    if (state.state === 'writing') return `Writing clue ${Math.min(total, secrets.picks.findIndex(p => p.id === job) + 1)} of ${total} on this device…`;
    if (state.state === 'waiting') return 'On-device AI is ready.';
    return n ? `This device wrote ${n} of ${total} clues. ${total - n ? `${total - n} ${total - n === 1 ? 'is' : 'are'} scripted.` : ''}`.trim() : 'The clues of this city are scripted.';
  }

  function render() {
    if (!secrets.run) return;
    const picks = secrets.picks, state = writer.status(), ready = state.state !== 'off', found = secrets.foundCount();
    put('secrets-title', `${found} of ${picks.length} secrets found`);
    put('secrets-code', secrets.run.code);
    put('secrets-ai', status(state));
    find('secrets-enable').hidden = ready || !['available', 'downloadable'].includes(ai().mode);
    // Rebuilt only when something in it changed, so focus and open details stay put.
    const next = JSON.stringify([picks.map(p => [p.id, p.shown, p.found, p.hint, p.clue, p.by, !!writer.log(p.id)]), ready, state.job, words('k', 't', 'p')]);
    if (next !== drawn) {
      drawn = next;
      const list = find('secrets-list'), focus = doc.activeElement;
      const was = list.contains(focus) ? [focus.dataset?.secret, focus.textContent] : null;
      list.replaceChildren(...picks.map((p, i) => row(p, i, ready, state.job)));
      if (was) [...list.querySelectorAll('button')].find(b => b.dataset.secret === was[0] && b.textContent === was[1])?.focus();
    }
    const all = legends();
    put('legends-title', `Old legends: ${all.filter(l => l.found).length} of ${all.length}`);
    const names = all.map(l => (l.found ? `${l.title}. ${l.description}` : '???'));
    const ul = find('legends-list');
    if (ul.dataset.key !== names.join()) { ul.dataset.key = names.join(); ul.replaceChildren(...names.map(t => el('li', t))); }
    const ever = secrets.lifetime();
    put('secrets-lifetime', ever ? `${ever} different secrets found across all your games.` : '');
    if (!timer) timer = setInterval(() => (root.hidden || !root.isConnected ? pause() : render()), 1000);
  }

  // The tuner: a signal has to be held for two seconds, so sweeping past it finds nothing.
  function listen() {
    clearTimeout(hold);
    hold = 0;
    const p = secrets.picks.find(p => p.kind === 'tune' && !p.found);
    const off = p ? Math.abs(Number(p.code) - freq) : Infinity;
    put('tuner-value', freq.toFixed(1));
    put('tuner-status', off < .05 ? 'Hold it there…' : off <= .45 ? 'Almost.' : off <= 1.05 ? 'Static, and something under it.' : 'Static.');
    if (off < .05) hold = setTimeout(() => {
      if (!root.hidden && secrets.tune(freq)) { put('tuner-status', 'Somebody is there.'); onFound(); render(); }
    }, 2000);
  }
  for (const b of root.querySelectorAll('[data-tune]')) b.onclick = () => {
    const next = Math.round((freq + Number(b.dataset.tune)) * 10) / 10;
    freq = next > 107.9 ? 87.7 : next < 87.7 ? 107.9 : next;
    click(); listen();
  };
  const dialled = () => put('dial-value', '555-01' + digits.padEnd(2, '_'));
  for (const b of root.querySelectorAll('[data-digit]')) b.onclick = () => {
    digits = digits.length >= 2 ? b.dataset.digit : digits + b.dataset.digit;
    click(); dialled(); put('dial-status', '');
  };
  find('dial-clear').onclick = () => { digits = ''; click(); dialled(); put('dial-status', ''); };
  find('dial-call').onclick = () => {
    click();
    if (digits.length < 2) return put('dial-status', 'Enter two more digits.');
    const got = secrets.dial('555-01' + digits);
    put('dial-status', got ? 'Somebody picks up.' : 'No answer.');
    if (got) { onFound(); render(); }
  };

  find('secrets-enable').onclick = () => { click(); enableAI(); };
  find('secrets-share').onclick = async () => {
    click();
    const text = secrets.shareText(shareUrl());
    try {
      if (nav?.share) { await nav.share({ text }); return; }
      await nav.clipboard.writeText(text);
      put('secrets-note', 'Copied. Send it to a friend.');
    } catch (error) {
      if (error?.name !== 'AbortError') put('secrets-note', text);
    }
  };

  function pause() {
    clearInterval(timer); timer = 0;
    clearTimeout(hold); hold = 0;
    put('secrets-note', '');
  }
  return {
    render() { if (secrets.fresh) put('secrets-note', 'New secrets since your last visit.'); render(); },
    pause,
    newRun() { drawn = ''; opened = new Set(); digits = ''; freq = 98.1; dialled(); listen(); },
  };
}
