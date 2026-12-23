// One way to have the on-device model say a scripted line in other words. The scripted line is
// always good by itself, so anything doubtful from the model is thrown away. The words are only
// ever shown; nothing reads them to decide anything.
import { extractJSON, shortText } from '../gemini.js';
import { hasAmount, isInjection, isInWorldText } from './story-guard.js';
import { isUnsafe } from '../phone/topics.js';

const lower = value => String(value).toLowerCase();
const WORDS = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;
// Names of the city's people: not allowed even at the start of a sentence unless the facts have them.
const NAMES = ['mara', 'chen', 'rook', 'patch', 'dex', 'holloway', 'victor', 'sato', 'luna', 'reyes', 'rin', 'ada', 'quill', 'quarto'];

// Saying something was done for the player, when the script did not say so.
const DEEDS = /\b(cleared|removed|wiped|erased|paid off|transferred|unlocked|refunded|added|sent you|gave you|got you|i have paid|i paid)\b/i;
// Money or the police sheet in words, which the script did not bring up.
const BENEFITS = /\b(hundred|grand|cash|reward|bonus|your account|for free|stars?|forgiven|no longer (wanted|after you|looking)|(stopped|not) looking for you)\b/i;

// The model's line, or '' when it says more than it was given.
export function acceptLine(raw, { base, facts = [], must = [], max = 140, min = 8, avoid = [] }) {
  if (typeof raw !== 'string' || raw.trim().length > max) return '';
  const line = shortText(raw, max);
  if (line.length < min || !isInWorldText(line) || isInjection(line) || isUnsafe(line)) return '';
  if (/https?:|www\.|[@#<>{}]|\w\.(com|net|org)\b/i.test(line)) return '';
  if (must.some(word => !lower(line).includes(lower(word)))) return '';
  // A figure the facts hold (the debt) is allowed; any other talk of money is not.
  const rest = must.reduce((text, word) => text.split(word).join(' '), line);
  if (hasAmount(rest) || (DEEDS.test(line) && !DEEDS.test(base))) return '';
  if (BENEFITS.test(line) && !BENEFITS.test(base)) return '';
  const known = [base, ...facts].join(' ');
  const given = new Set((lower(known).match(WORDS) ?? []).map(w => w.replace(/['’]s$/, '')));
  const digits = new Set(known.match(/\d+/g) ?? []);
  if ((line.match(/\d+/g) ?? []).some(n => !digits.has(n))) return '';
  for (const match of line.matchAll(WORDS)) {
    const word = match[0], plain = lower(word).replace(/['’]s$/, '');
    if (given.has(plain) || word[0] === lower(word[0]) || /^I(['’]|$)/.test(word)) continue;
    const before = line.slice(0, match.index).trimEnd();
    const opens = !before || /[.!?:"“]$/.test(before);
    if (!opens || NAMES.includes(plain)) return '';
  }
  return avoid.some(old => lower(old) === lower(line)) ? '' : line;
}

/**
 * Says `base` in other words. Resolves { text, source: 'nano' | 'local' | 'scripted' } and never
 * rejects. `ask` replaces the instruction lines; `key` is the JSON field of the answer.
 */
export async function rewrite(nano, { base, facts = [], must = [], max = 140, min, avoid, signal,
  priority = 3, timeout = 6000, ask = null, key = 'text' } = {}) {
  const scripted = { text: base, source: 'scripted' };
  try {
    if (!nano?.status?.().ready || signal?.aborted) return scripted;
    const prompt = [...(ask ?? [
      `Rewrite this line from the night city Neon City. Same meaning, at most ${max} characters, one or two sentences.`,
      'Use only these facts:', ...facts,
      `Text: ${JSON.stringify(base)}`,
    ]), `Return only JSON: {"${key}":"..."}`].join('\n');
    const schema = { type: 'object', properties: { [key]: { type: 'string' } }, required: [key], additionalProperties: false };
    const reply = await nano.generateText(prompt, { timeout, signal, priority, schema });
    const text = reply?.ok ? acceptLine(extractJSON(reply.text)?.[key], { base, facts, must, max, min, avoid }) : '';
    return text ? { text, source: nano.status().local ? 'local' : 'nano' } : scripted;
  } catch {
    return scripted;
  }
}
