// The line under the stars: who has noticed you, and how long you have. Written only on a change.
/** What the notice shows for this moment, or null. `fill` 0..1 is the bar. */
export function noticeFor({ stars = 0, phase = 'calm', notice = 0, patience = 0, calling = null, far = false,
  heard = false }) {
  if (phase === 'warned') return { kind: 'warned', text: 'Put it away', fill: patience };
  if (calling !== null) return { kind: 'call', fill: calling,
    text: far ? 'A witness is calling. Keep your distance.' : 'A witness is calling the police. Leave.' };
  if (stars > 0 || phase === 'watching') return null;
  if (heard && phase === 'calm') return { kind: 'curious', text: 'Someone heard that shot', fill: Math.min(1, notice / 60) };
  if (notice < 10) return null;
  return { kind: 'curious', text: 'An officer is looking at you', fill: Math.min(1, notice / 60) };
}

/** The arrest card, or null: what is happening, how far it is, and the way out of it. `fill` 0..1. */
export function arrestFor({ arrest = 0, ordering = false, driving = false, fine = 0 }, words = keyboard => keyboard) {
  if (!(arrest > 0) && !ordering) return null;
  const way = driving ? 'drive off' : words('hold Shift to run', 'push the left stick all the way to run', 'hold RB to run');
  return {
    fill: arrest,
    text: arrest > 0 ? (fine ? `Being stopped · $${fine} fine` : 'Being arrested') : 'The police want you to stop',
    help: arrest > 0 ? way[0].toUpperCase() + way.slice(1) : 'Stay still to give up, or ' + way,
  };
}

export function createPoliceUI({ doc = document, words } = {}) {
  const card = doc.getElementById('arrest'), title = doc.getElementById('arrest-text');
  const meter = doc.getElementById('arrest-bar'), help = doc.getElementById('arrest-help');
  let shown = {};
  function drawArrest(state) {
    if (!card) return;
    const next = arrestFor(state, words);
    if (!next) { if (!card.hidden) { card.hidden = true; shown = {}; } return; }
    if (card.hidden) card.hidden = false;
    if (next.text !== shown.text) title.textContent = next.text;
    if (next.help !== shown.help) help.textContent = next.help;
    next.fill = Math.round(next.fill * 50) * 2;
    if (next.fill !== shown.fill) meter.value = next.fill;
    shown = next;
  }
  const box = doc.getElementById('notice'), label = doc.getElementById('notice-text'), bar = doc.getElementById('notice-bar');
  let text = '', kind = '', fill = -1;
  return {
    update(state) {
      drawArrest(state);
      if (!box) return;
      const next = noticeFor(state);
      if (!next) { if (!box.hidden) box.hidden = true; return; }
      if (box.hidden) box.hidden = false;
      if (next.kind !== kind) { kind = next.kind; box.dataset.phase = kind; }
      if (next.text !== text) { text = next.text; label.textContent = text; }
      const f = Math.round(next.fill * 50) / 50;
      if (f !== fill) { fill = f; bar.style.transform = `scaleX(${f})`; }
    },
  };
}
