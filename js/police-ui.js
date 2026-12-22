// The line under the stars: who has noticed you, and how long you have. Written only on a change.
/** What the notice shows for this moment, or null. `fill` 0..1 is the bar. */
export function noticeFor({ stars = 0, phase = 'calm', notice = 0, patience = 0, calling = null, far = false,
  arrest = 0, driving = false, heard = false }) {
  if (arrest > 0) return { kind: 'arrest', fill: arrest, text: driving ? 'Being detained. Drive away.' : 'Being detained. Move away.' };
  if (phase === 'warned') return { kind: 'warned', text: 'Put it away', fill: patience };
  if (calling !== null) return { kind: 'call', fill: calling,
    text: far ? 'A witness is calling. Keep your distance.' : 'A witness is calling the police. Leave.' };
  if (stars > 0 || phase === 'watching') return null;
  if (heard && phase === 'calm') return { kind: 'curious', text: 'Someone heard that shot', fill: Math.min(1, notice / 60) };
  if (notice < 10) return null;
  return { kind: 'curious', text: 'An officer is looking at you', fill: Math.min(1, notice / 60) };
}

export function createPoliceUI({ doc = document } = {}) {
  const box = doc.getElementById('notice'), label = doc.getElementById('notice-text'), bar = doc.getElementById('notice-bar');
  let text = '', kind = '', fill = -1;
  return {
    update(state) {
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
