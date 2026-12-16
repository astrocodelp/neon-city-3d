// Maps what the game shows (dialogue text, narrative leads, heist stages, crimes) to voiced clip
// ids from js/voice-script.js. Pure: no DOM, no audio, so it is unit-tested in node.
import { buildVoiceScript, SPEAKERS } from './voice-script.js';

export const norm = s => String(s || '').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
// Heat 0-100 to the dispatch band used by ai-content.js (0 calm, 1 low, 2 medium, 3 high).
export const heatBand = heat => (heat >= 70 ? 3 : heat >= 40 ? 2 : heat > 0 ? 1 : 0);

export function createVoiceIndex(lines = buildVoiceScript()) {
  const byId = new Map(lines.map(l => [l.id, l]));
  const ofKind = kind => lines.filter(l => l.kind === kind);
  const dialogue = ofKind('dialogue').map(l => ({ ...l, n: norm(l.text) }));
  const narrative = [...ofKind('lead'), ...ofKind('film')].map(l => ({ ...l, n: norm(l.text) }));

  // Every scripted line contained in the displayed text, in reading order, longest match first
  // when two overlap. Handles composite turns such as "You finished the contract. … <node text>".
  function containedIn(candidates, shown) {
    const text = norm(shown);
    const hits = [];
    for (const l of candidates) {
      if (!l.n) continue;
      const at = text.indexOf(l.n);
      if (at >= 0) hits.push({ id: l.id, at, end: at + l.n.length });
    }
    hits.sort((a, b) => a.at - b.at || b.end - a.end);
    const out = [];
    let cursor = -1;
    for (const h of hits) if (h.at >= cursor) { out.push(h.id); cursor = h.end; }
    return out;
  }

  return {
    lines, get: id => byId.get(id) || null,
    // speakerLabel is the dialogue header, e.g. "Mara Chen — Club owner · Neon Strip".
    matchDialogue(speakerLabel, shown) {
      const name = Object.keys(SPEAKERS).find(n => String(speakerLabel || '').startsWith(n));
      if (!name) return [];
      return containedIn(dialogue.filter(l => l.speaker === SPEAKERS[name]), shown);
    },
    matchNarrative: shown => containedIn(narrative, shown),
    stage: (heistId, index) => (byId.has(`heist.${heistId}.stage.${index}`) ? `heist.${heistId}.stage.${index}` : null),
    voicemail: heistId => (byId.has('voicemail.' + heistId) ? 'voicemail.' + heistId : null),
    brief: heistId => (byId.has(`heist.${heistId}.brief`) ? `heist.${heistId}.brief` : null),

    // Best dispatch call for a crime: same crime, band <= current heat band, a matching district
    // or heist scores higher, recently used ids are skipped while alternatives exist.
    dispatch({ crime, heat = 0, district = null, heist = null } = {}, recent = [], rng = Math.random) {
      const band = heatBand(heat);
      const all = ofKind('dispatch').filter(l => l.crime === crime && (!l.heist || l.heist === heist));
      if (!all.length) return null;
      // Lines above the current band wait for more heat, unless the crime only has severe lines.
      const floor = Math.min(...all.map(l => l.heat || 0));
      const pool = all.filter(l => (l.heat || 0) <= Math.max(1, band, floor));
      const fresh = pool.filter(l => !recent.includes(l.id));
      const choices = fresh.length ? fresh : pool;
      const score = l => (l.heist && l.heist === heist ? 4 : 0) + (l.district && l.district === district ? 2 : 0) + (l.heat || 0) / 4 + rng() * 0.5;
      return choices.reduce((best, l) => (score(l) > score(best) ? l : best)).id;
    },
    bark(ctx, recent = [], rng = Math.random) {
      const pool = ofKind('bark').filter(l => l.ctx === ctx);
      const fresh = pool.filter(l => !recent.includes(l.id));
      const list = fresh.length ? fresh : pool;
      return list.length ? list[Math.floor(rng() * list.length) % list.length].id : null;
    },
  };
}

// Ids in the script with no generated clip in the manifest (coverage check for tests and tooling).
export function missingClips(lines, manifest) {
  return lines.map(l => l.id).filter(id => !manifest?.assets?.[id]);
}
