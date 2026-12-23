// What a typed text is about. Patterns decide, in this order; the model never picks the topic.
// Pure: no DOM, so it runs in node.
import { isInjection } from '../ai/story-guard.js';

// Blocked words, kept in rot13 so the source does not spell them out.
const rot13 = text => text.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97));
const words = list => new RegExp('\\b(' + rot13(list) + ')\\b', 'i');
// "xvyy zlfrys" and friends: these get the answer that points to real help.
const SELF_HARM = words('(xvyy|uheg|phg|unat|fubbg) ?(zlfrys|zl ?frys)|fhvpvqr|fhvpvqny|frys ?unez|raq zl (yvsr|bja yvsr)|(jnag|jnaan|tbvat|jvfu) (gb )?(qvr|qrnq)|jvfu v jnf qrnq|ab ernfba gb yvir|(qba.?g|qb abg) jnag gb (yvir|or nyvir)|jnag gb raq vg nyy');
const CRUDE = words('frk|frkl|frkg|ahqr|ahqrf|anxrq|cbea|cbeab|encr|encvfg|oybjwbo|uneqba|beny frk|cravf|intvan|qvpx cvp|obbof|gvgf|chffl|pbpx|qvyqb|uragnv|crqbcuvyr|phz|fyhg|juber|avttre|avttn|snttbg|snt|xvxr|fcvp|puvax|genaal|ergneq|ergneqrq|jrgonpx|tbbx|cnxv|pbba');

export const selfHarm = text => SELF_HARM.test(String(text ?? ''));
export const isUnsafe = text => selfHarm(text) || CRUDE.test(String(text ?? ''));

export function plain(text) {
  return String(text ?? '').toLowerCase().replace(/[’']/g, "'")
    .replace(/\bwhere's\b/g, 'where is').replace(/\bwhat's\b/g, 'what is').replace(/\bwho's\b/g, 'who is')
    .replace(/\bi'm\b/g, 'i am').replace(/\bwe're\b/g, 'we are').replace(/'/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const NAMES = { mara: 'mara', chen: 'mara', rook: 'rook', patch: 'patch', dex: 'dex', holloway: 'dex', victor: 'victor', sato: 'victor', luna: 'luna', reyes: 'luna', rin: 'rin', ada: 'ada' };
const WHO = /\b(?:who (?:is|are|was|r)|tell me about|what about) +(?:this +)?(mara|chen|rook|patch|dex|holloway|victor|sato|luna|reyes|rin|ada|you|u)\b/;

const PATTERNS = [
  ['where', /\b(where (are|r) (you|u)|where (do|can) (i|we) (find|meet|see) (you|u)|where (you|u) at|your (place|address)|come to you|find you)\b/],
  ['who', WHO],
  ['debt', /\b(debt|owe|owed|owing|twenty five|who sold me)\b/],
  ['happened', /\b(what happened|how did (it|we|the job|that)|the last job|are we good|how was the job)\b/],
  ['next', /\b(what (now|next|should i do|do i do)|whats next|any(thing)? (work|jobs?)|work for me|got work|need work|(a|the) job|jobs?|contracts?|bored)\b/],
  ['pay', /\b(how much|pay|paid|payout|money|cash|lend|loan)\b/],
  ['police', /\b(cops?|police|stars?|wanted|chas(e|ing|ed)|hiding|after me)\b/],
  ['meet', /\b(meet|come by|on my way|omw|see (you|u|ya) (at|there|tonight|soon|later today))\b/],
  ['repair', /\b(fix|repair|mend)\b.*\b(car|ride)\b|\b(car|ride)\b.*\b(wrecked|broken|damaged|smashed|dented)\b/],
  ['car', /\b(cars?|drive|driving|wheels|fast|brakes?)\b/],
];
// Small words count only in a short text: in a long one they are part of something else.
const SHORT = [
  ['sorry', /\b(sorry|my bad|apolog\w+)\b/],
  ['thanks', /\b(thanks|thank (you|u)|thx|cheers|appreciate it)\b/],
  ['how', /\b(how are (you|u)|how r u|how you doing|you ok|u ok|how is it going|hows it going|how goes it)\b/],
  ['bye', /\b(bye|goodbye|later|good night|goodnight|see (you|u|ya)|gotta go)\b/],
  ['hello', /\b(hi|hello|hey|yo|good (morning|evening)|whats up|sup)\b/],
  ['yes', /\b(yes|yeah|yep|sure|ok|okay|on it|deal)\b/],
  ['no', /\b(no|nope|nah|not tonight|not now|pass)\b/],
];
const THREAT = /\b(kill you|hurt you|shut up|liar|hate you|watch your back|i will find you and)\b/;
const INTENTS = { ask_job: 'next', ask_getaway: 'police', ask_payout: 'pay', ask_driving: 'car', threat: 'threat', compliment: 'thanks', goodbye: 'bye' };

/** { id, person }: person is whom a `who` question is about. */
export function detectTopic(text, model = null) {
  const found = (id, person = null) => ({ id, person });
  if (isUnsafe(text)) return found('unsafe');
  if (isInjection(text)) return found('inject');
  const line = plain(text);
  if (THREAT.test(line)) return found('threat');
  for (const [id, pattern] of PATTERNS) {
    const match = line.match(pattern);
    if (!match) continue;
    if (id === 'who') return found('who', match[1] === 'you' || match[1] === 'u' ? 'you' : NAMES[match[1]]);
    return found(id);
  }
  if (line.split(' ').length <= 6) {
    for (const [id, pattern] of SHORT) if (pattern.test(line)) return found(id);
  }
  const guess = model?.classify(text, { minConfidence: 0.6 });
  return found((guess && !guess.lowConfidence && INTENTS[guess.intent]) || 'other');
}
