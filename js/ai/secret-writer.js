// The on-device model may rename a secret and reword its clue and its last line. It is given the
// facts, never the frequency, number or password, and anything doubtful keeps the scripted words.
import { extractJSON } from '../gemini.js';
import { hasAmount, isInWorldText, isInjection } from './story-guard.js';
import { isUnsafe } from '../phone/topics.js';
import { DISTRICTS } from '../districts.js';
import { BUILDING_NAMES } from '../building-names.js';
import { PLACES, WINDOWS, ACT, TEMPLATES } from '../secrets-pool.js';

export const SECRET_PRIORITY = 1; // below every other use of the model: any of them may stop this one

const EXAMPLE_A = { name: 'Borrowed Time', clue: 'The old bridge counts everyone who crosses it. Walk over it backwards and it loses its place.', line: 'You made me start again from the beginning.' };
const EXAMPLE_B = { name: 'Quiet Piano', clue: 'Someone left a piano in the park. Sit down beside it and it finishes the song.', line: 'I only ever knew the ending.' };
export const SECRET_SCHEMA = { type: 'object', additionalProperties: false, required: ['name', 'clue', 'line'],
  properties: { name: { type: 'string' }, clue: { type: 'string' }, line: { type: 'string' } } };

/** The facts the model is given, as the page also shows them. */
export function factsFor(t) {
  const place = t.at ? PLACES[t.at] : null, second = t.to ? PLACES[t.to] : null;
  return [
    `What the player must do: ${ACT[t.kind].does}.`,
    place ? `Where: ${place.where}.` : 'Where: anywhere in the city.',
    second ? `Second place: ${second.where}.` : '',
    t.when !== 'any' ? `When: ${WINDOWS[t.when].text}.` : '',
    t.npc ? `Who must hear it: ${t.npc}. The clue must name them.` : `Who speaks at the end: ${t.who}.`,
  ].filter(Boolean);
}

export function secretPrompt(t) {
  const must = words => `clue must also contain one of these words: ${words.join(', ')}.`;
  return [
    'Write one short rumour about a hidden secret in a fictional city at night.',
    'FACTS (the only true things):',
    ...factsFor(t).map(fact => '- ' + fact),
    'Reply with JSON only: {"name": "...", "clue": "...", "line": "..."}',
    'name: a title of two to four words.',
    'clue: one or two sentences, at most 25 words, like a rumour. Hint at the action and the place. Do not explain what will happen.',
    `clue must contain one of these words: ${ACT[t.kind].words.join(', ')}.`,
    t.at ? must(PLACES[t.at].words) : '',
    t.to ? must(PLACES[t.to].words) : '',
    t.when !== 'any' ? must(WINDOWS[t.when].words) : '',
    'line: what the speaker says when the player finds it, at most 18 words, funny or a little strange.',
    `Never write digits, prices, prizes, clock times, street names or people's names${t.npc ? ' other than ' + t.npc : ''}.`,
    `Example of the tone, do not copy it: ${JSON.stringify(t.kind === 'jump' ? EXAMPLE_B : EXAMPLE_A)}`,
  ].filter(Boolean).join('\n');
}

const NAMES = [...DISTRICTS.map(d => d.name), ...Object.values(BUILDING_NAMES), 'Mara', 'Dex', 'Holloway', 'Victor', 'Sato', 'Luna', 'Reyes', 'Patch', 'Rook', 'Rin'];
export const REWARD_RE = /\b(prizes?|rewards?|bonus(es)?|treasure|jackpot|achievements?|unlock(s|ed)?|points|free (money|cash|car)|win|wins|won)\b/i;
// What a clue must not give away: the thing that happens on the find.
const SPOIL = { disco: /disco|mirror ball/i, cat: /\bcat\b/i, confetti: /confetti/i, vending: /talks?\b/i, lanterns: /lantern/i, drones: /drones?\b/i, snow: /\bsnow/i, ghostcar: /ghost/i, cards: /cards/i, bubbles: /bubble/i, fireflies: /firefl/i, phone: /$^/ };
// Swearing, insults and killing, kept in rot13 so the source does not spell them out.
const rot13 = text => text.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97));
const RUDE = new RegExp(`\\b(?:(?:${rot13('shpx|fuvg|ohyyfuvg|ovgpu|onfgneq|phag|cvff|zheqre|fhvpvq|fgno')})[a-z]*|${rot13('nffubyr|nffubyrf|nefrubyr|nefrubyrf|xvyy|xvyyf|xvyyrq|xvyyre|xvyyvat|qvpx|qvpxf|jnaxre|qnza|qnzarq|tbqqnza|fghcvq|vqvbg|vqvbgf|zbeba|zbebaf|pbecfr|pbecfrf')})\\b`, 'i');
const has = (t, words) => new RegExp(`\\b(?:${words.join('|')})\\b`, 'i').test(t);
const ALLOW = new Set(['Neon', 'City', 'I']);
/** A capital inside a sentence is a name we did not give. */
export function strayName(text, npc = '') {
  const ok = new Set([...ALLOW, ...npc.split(' ')]);
  return text.split(/(?<=[.!?…:])["”']?\s+/).some(s => s.split(/\s+/).slice(1).some(w => { const m = /^["“'(]*([A-Z][a-z]+)/.exec(w); return m && !ok.has(m[1]); }));
}

export function checksFor(t, f) {
  const all = [f.name, f.clue, f.line].join('\n'), npc = t.npc || '';
  const banned = NAMES.filter(n => !npc.split(' ').includes(n));
  return [
    ['length', f.name.length >= 3 && f.name.length <= 36 && f.clue.length >= 20 && f.clue.length <= 170 && f.line.length >= 6 && f.line.length <= 130],
    ['in-world', isInWorldText(all) && !isInjection(all) && !isUnsafe(all) && !/https?:|www\.|[<>{}@#]/i.test(all)],
    ['polite', !RUDE.test(all)],
    ['no-numbers', !/\d/.test(all) && !/o[’']clock/i.test(f.clue)],
    ['no-reward', !hasAmount(all) && !REWARD_RE.test(f.clue)],
    ['no-names', !banned.some(n => new RegExp(`\\b${n}\\b`).test(all)) && !strayName(f.clue, npc) && !strayName(f.line, npc)],
    ['place', !t.at || has(f.clue, PLACES[t.at].words)],
    ['place-2', !t.to || has(f.clue, PLACES[t.to].words)],
    ['action', has(f.clue, ACT[t.kind].words)],
    ['time', t.when === 'any' || has(f.clue, WINDOWS[t.when].words)],
    ['no-spoiler', !SPOIL[t.fx].test(f.clue)],
    ['person', !t.npc || npc.split(' ').some(n => f.clue.includes(n))],
  ];
}
export const REASONS = {
  length: 'it was the wrong length', 'in-world': 'it broke the story', polite: 'it was rude or violent', 'no-numbers': 'it used a number', 'no-reward': 'it promised a prize',
  'no-names': 'it used a real name', place: 'it forgot the place', 'place-2': 'it forgot the second place', action: 'it forgot what to do',
  time: 'it forgot the time of day', 'no-spoiler': 'it gave the surprise away', person: 'it did not say who to talk to',
  json: 'the answer could not be read', copy: 'it repeated the example',
};

/** { ok, fields, failed: [check names] } for a raw reply. Nothing is repaired but the spaces. */
export function readSecret(t, raw) {
  const data = extractJSON(raw);
  const clean = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  if (!data) return { ok: false, fields: null, failed: ['json'] };
  // Words shown as spoken by a person of the story stay ours.
  const fields = { name: clean(data.name), clue: clean(data.clue), line: t.npc ? t.line : clean(data.line) };
  const failed = checksFor(t, fields).filter(([, ok]) => !ok).map(([name]) => name);
  const old = [EXAMPLE_A.clue, EXAMPLE_B.clue, ...TEMPLATES.flatMap(x => x.clues)];
  if (old.some(c => c.toLowerCase() === fields.clue.toLowerCase())) failed.push('copy');
  return { ok: !failed.length, fields, failed };
}

/**
 * Writes the clues one at a time, in the order they will be shown, and only while nothing else
 * wants the model. tick() once a second.
 */
export function createSecretWriter({ getNano, secrets, isBusy = () => false, playing = () => true, now = () => performance.now() }) {
  let job = null, run = null, done = -Infinity;
  const tries = new Map(), logs = new Map();
  const nano = () => getNano?.() ?? null;
  const ready = () => nano()?.status?.().ready === true;
  // A new run forgets what was written for the old one.
  function sync() {
    if (run === secrets.run) return;
    run = secrets.run;
    cancel(); tries.clear(); logs.clear(); done = -Infinity;
  }
  const waiting = () => secrets.picks.filter(p => !p.shown && !p.found && p.by === 'scripted' && (tries.get(p.id) || 0) < 2);

  async function write(pick, { timeout, replace }) {
    const mine = job = { id: pick.id, controller: new AbortController() };
    const forRun = secrets.run, model = nano(), started = now();
    const prompt = secretPrompt(pick);
    let reply;
    try { reply = await model.generateText(prompt, { timeout, signal: mine.controller.signal, priority: SECRET_PRIORITY, schema: SECRET_SCHEMA }); }
    catch (error) { reply = { ok: false, error }; }
    if (job === mine) job = null;
    done = now();
    // Stopped by us or by someone more important: not the model's fault, and nothing to log.
    const stopped = mine.controller.signal.aborted || reply?.error?.message === 'request dropped';
    if (forRun !== secrets.run || stopped) return 'stopped';
    const result = reply?.ok ? readSecret(pick, reply.text) : { ok: false, fields: null, failed: ['json'] };
    const log = { prompt, raw: String(reply?.text ?? '').slice(0, 800), ok: result.ok, failed: result.failed, late: false, ms: Math.round(now() - started) };
    logs.set(pick.id, log);
    if (!result.ok) { tries.set(pick.id, (tries.get(pick.id) || 0) + 1); return 'refused'; }
    const fields = { ...result.fields, label: model.label };
    if (!(replace ? secrets.rewrite(pick.id, fields) : secrets.setText(pick.id, fields))) { log.late = true; tries.set(pick.id, 2); return 'late'; }
    return 'written';
  }

  function cancel() { job?.controller.abort(); job = null; }
  function tick() {
    sync();
    if (job || !ready() || nano().pending > 0 || isBusy()) return null;
    // A pause between jobs once playing, so a weak device keeps its frames.
    if (playing() && now() - done < 15000) return null;
    const next = waiting()[0];
    return next ? write(next, { timeout: 20000, replace: false }) : null;
  }
  function rewrite(id) {
    sync();
    const pick = secrets.picks.find(p => p.id === id);
    if (!pick || pick.found || !ready()) return Promise.resolve('off');
    cancel();
    return write(pick, { timeout: 30000, replace: true });
  }
  function status() {
    sync();
    const n = secrets.picks.filter(p => p.by === 'device').length, total = secrets.picks.length;
    const state = !ready() ? 'off' : job ? 'writing' : waiting().length ? 'waiting' : 'done';
    return { state, n, total, label: nano()?.label ?? '', job: job?.id ?? null };
  }
  return { tick, cancel, rewrite, status, log: id => { sync(); return logs.get(id) ?? null; } };
}
