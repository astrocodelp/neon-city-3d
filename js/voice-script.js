// The canonical list of voiced lines. It is built from the game's own scripted text
// (conversation-system, heists, case-file, director fallbacks) plus the new content in
// ai-content.js, so the generator (tools/gen-ai-assets.mjs) and the runtime
// (voice-lines.js) always agree on ids and wording.
// Each line: { id, speaker, text, say, kind, ...tags }
//   text: the exact string the game displays (used to match on-screen text to a clip)
//   say:  what the voice actor speaks (text without "Name:" prefixes and quote marks)
import { createConversationSystem } from './conversation-system.js';
import { HEISTS } from './heists.js';
import { LEADS, FINAL_LEAD, FILM_LINES } from './case-file.js';
import { FALLBACK_NEWS } from './director.js';
import { DISPATCH, RADIO, VOICEMAILS, BARKS, INTRO } from './ai-content.js';

// Script names (as shown in dialogue) to cast keys in assets/ai/cast.json.
export const SPEAKERS = {
  'Mara Chen': 'mara', 'Patch': 'patch', 'Dex Holloway': 'dex',
  'Victor Sato': 'victor', 'Luna Reyes': 'luna', 'Rook': 'rook',
};
const FIRST_NAMES = { Mara: 'mara', Patch: 'patch', Dex: 'dex', Victor: 'victor', Luna: 'luna', Rook: 'rook' };
export const COMPLETE_PREFIX = 'You finished the contract. The handover is logged, and I will not ask you to do it twice.';

export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// "Mara: “Some words.”" -> { speaker:'mara', say:'Some words.' }
export function splitAttribution(text, fallback = 'narrator') {
  const m = /^([A-Z][a-z]+):\s*(.*)$/s.exec(text);
  const speaker = m && FIRST_NAMES[m[1]] ? FIRST_NAMES[m[1]] : fallback;
  const body = m && FIRST_NAMES[m[1]] ? m[2] : text;
  return { speaker, say: body.replace(/[“”"]/g, '').trim() };
}

export function buildVoiceScript() {
  const lines = [];
  const add = line => lines.push({ say: line.text, ...line });
  const scripts = createConversationSystem().scripts;
  for (const [name, script] of Object.entries(scripts)) {
    const speaker = SPEAKERS[name], base = 'conv.' + slug(name);
    add({ id: base + '.opening', speaker, kind: 'dialogue', text: script.opening });
    for (const [node, def] of Object.entries(script.nodes)) add({ id: `${base}.${node}`, speaker, kind: 'dialogue', text: def.text });
    if (Object.values(script.nodes).some(n => n.choices.some(c => c.heist)) || script.nodes.outcome) {
      add({ id: base + '.complete', speaker, kind: 'dialogue', text: COMPLETE_PREFIX });
    }
  }
  for (const h of HEISTS) {
    const speaker = SPEAKERS[h.fixer];
    add({ id: `heist.${h.id}.brief`, speaker: 'narrator', kind: 'brief', heist: h.id, text: h.brief });
    h.stages.forEach((s, i) => {
      if (i === 0) return; // stage 0 is the accept moment, covered by the voicemail
      add({ id: `heist.${h.id}.stage.${i}`, speaker, kind: 'stage', heist: h.id, text: s.title, say: s.title + '.' });
    });
    const vm = VOICEMAILS[h.id];
    if (vm) add({ id: `voicemail.${h.id}`, speaker: vm.speaker, kind: 'voicemail', heist: h.id, text: vm.text });
  }
  [...LEADS, FINAL_LEAD].forEach((text, i) => {
    const { speaker, say } = splitAttribution(text);
    add({ id: 'lead.' + i, speaker, kind: 'lead', text, say });
  });
  FILM_LINES.forEach((pair, reel) => pair.forEach((text, i) => {
    const { speaker, say } = splitAttribution(text, reel === 0 ? 'narrator' : 'luna');
    add({ id: `film.${reel}.${i}`, speaker, kind: 'film', text, say });
  }));
  FALLBACK_NEWS.forEach((n, i) => add({ id: 'news.' + i, speaker: 'anchor', kind: 'news', text: n.headline + '. ' + n.body }));
  for (const d of DISPATCH) add({ ...d, id: 'dispatch.' + d.id, speaker: 'dispatch', kind: 'dispatch' });
  for (const r of RADIO) add({ ...r, id: 'radio.' + r.id, kind: 'radio', segment: r.kind });
  for (const b of BARKS) add({ ...b, id: 'bark.' + b.id, speaker: b.voice, kind: 'bark' });
  for (const l of INTRO) add({ ...l, id: 'intro.' + l.id.split('-')[1], kind: 'intro' });
  return lines;
}
