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
export function arrestFor({ arrest = 0, driving = false, fine = 0, custody = false }, words = keyboard => keyboard) {
  if (!(arrest > 0)) return null;
  return {
    fill: arrest,
    text: (custody ? 'Being arrested' : 'Being stopped') + (fine ? ` · $${fine} fine` : ''),
    help: driving ? 'Drive off' : words('Shift runs: break free', 'Break free: full left stick', 'RB runs: break free'),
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

// The police on a map (minimap and city map). Cars show only while you are wanted and they are close,
// like the sirens would tell you; during a search, the place they are combing.
export const POLICE_RED = '#ff5252', POLICE_BLUE = '#69d9ff';
const MAP_RANGE = 60, SEARCH_RADIUS = 12;
export function drawPolice(g, T, police, peds, { player, stars = 0, full = false } = {}) {
  const size = full ? 8 : 6;
  let marks = 0;
  const square = (x, z, color) => {
    const [px, py] = T(x, z);
    g.fillStyle = '#0b1120'; g.fillRect(px - size / 2 - 1, py - size / 2 - 1, size + 2, size + 2);
    g.fillStyle = color; g.fillRect(px - size / 2, py - size / 2, size, size); marks++;
  };
  if (stars && police?.lastKnown && police.unseenFor >= 1.5) {
    const [px, py] = T(police.lastKnown.x, police.lastKnown.z);
    g.strokeStyle = POLICE_RED; g.lineWidth = full ? 2.5 : 1.5; g.setLineDash([5, 4]);
    g.beginPath(); g.arc(px, py, Math.max(10, SEARCH_RADIUS * T.scale), 0, Math.PI * 2); g.stroke();
    g.setLineDash([]); marks++;
  }
  for (const a of peds?.list || []) if (a.police && !a.incapacitated) square(a.holder.position.x, a.holder.position.z, a.duty ? POLICE_RED : POLICE_BLUE);
  for (const o of police?.officers.list || []) if (o.kind === 'crew' && o.state !== 'down') square(o.x, o.z, POLICE_RED);
  if (!stars) return marks;
  for (const c of police?.cruisers || []) {
    if (c.mode !== 'chase' || Math.hypot(c.x - player.x, c.z - player.z) > MAP_RANGE) continue;
    const [px, py] = T(c.x, c.z), r = full ? 9 : 7;
    g.save(); g.translate(px, py); g.rotate(Math.PI - c.heading); // the triangle points where the car does
    g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.75, r * 0.7); g.lineTo(-r * 0.75, r * 0.7); g.closePath();
    g.fillStyle = POLICE_RED; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.fill(); g.stroke();
    g.restore(); marks++;
  }
  return marks;
}
