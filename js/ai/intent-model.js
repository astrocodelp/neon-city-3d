// Tiny on-device intent classifier for free-text NPC chat.
// Multinomial logistic regression over hashed features: character n-grams inside words (so typos
// still overlap), word unigrams and word bigrams. The weights are int8 in assets/ai/intent-model.json,
// trained by tools/train-intent-model.mjs. No network, no API key, no WebGL: it runs in any browser.
// This module is shared by the browser and the trainer, so featurize() can never drift from training.

// Fixed order: it is the column order of the weight matrix.
export const INTENT_IDS = [
  'small_talk', 'threat', 'compliment', 'ask_job', 'goodbye', 'ask_getaway',
  'ask_failure', 'ethics_protect', 'ask_payout', 'ask_driving', 'ask_details', 'accept_job',
];
export const FALLBACK_INTENT = 'small_talk';
export const MAX_INPUT_CHARS = 160;

// Contractions and common chat slang map to one spelling, so "what's the job",
// "whats the job" and "what is the job" share features.
const SLANG = {
  whats: 'what is', thats: 'that is', hows: 'how is', wheres: 'where is', whos: 'who is', dont: 'do not', cant: 'cannot',
  wont: 'will not', im: 'i am', ive: 'i have', youre: 'you are', theyre: 'they are', didnt: 'did not', doesnt: 'does not',
  isnt: 'is not', lets: 'let us', gimme: 'give me', gonna: 'going to', wanna: 'want to', gotta: 'got to', u: 'you', ur: 'your',
  r: 'are', wut: 'what', wat: 'what', plz: 'please', pls: 'please', thx: 'thanks', ppl: 'people', ya: 'you', cya: 'see you',
};

export function normalize(text) {
  return String(text ?? '')
    .slice(0, 400)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not').replace(/'re\b/g, ' are').replace(/'m\b/g, ' am').replace(/'ll\b/g, ' will')
    .replace(/'ve\b/g, ' have').replace(/'d\b/g, ' would').replace(/'s\b/g, ' is')
    .replace(/\d+/g, '#')
    .replace(/'/g, '')
    .replace(/[^a-z# ]+/g, ' ')
    .split(/\s+/).filter(Boolean).map(w => SLANG[w] || w).join(' ');
}

// FNV-1a over the (ASCII) feature string.
export function hashFeature(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Returns { idx: Int32Array, val: Float32Array }: sublinear counts, L2 normalised.
export function featurize(text, dim, { minN = 3, maxN = 5 } = {}) {
  const tokens = normalize(text).split(' ').filter(Boolean);
  const counts = new Map();
  const add = key => { const i = hashFeature(key) % dim; counts.set(i, (counts.get(i) || 0) + 1); };
  const padded = ['^', ...tokens, '$'];
  for (let i = 0; i < padded.length; i++) {
    if (i > 0 && i < padded.length - 1) add('w:' + padded[i]);
    if (i < padded.length - 1) add('b:' + padded[i] + '_' + padded[i + 1]);
  }
  for (const tok of tokens) {
    const w = '<' + tok + '>';
    for (let n = minN; n <= maxN; n++) {
      if (w.length < n) break;
      for (let i = 0; i + n <= w.length; i++) add('c:' + w.slice(i, i + n));
    }
  }
  const idx = new Int32Array(counts.size), val = new Float32Array(counts.size);
  let norm = 0, j = 0;
  for (const [i, c] of counts) { idx[j] = i; val[j] = 1 + Math.log(c); norm += val[j] * val[j]; j++; }
  norm = Math.sqrt(norm) || 1;
  for (let k = 0; k < val.length; k++) val[k] /= norm;
  return { idx, val };
}

function decodeBase64(b64) {
  const s = atob(b64), a = new Int8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = (s.charCodeAt(i) << 24) >> 24;
  return a;
}

export function softmax(logits) {
  const m = Math.max(...logits);
  const e = logits.map(x => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / s);
}

// json: the parsed assets/ai/intent-model.json.
export function createIntentModel(json) {
  const { meta } = json;
  const dim = meta.dim, intents = json.intents, K = intents.length;
  const q = decodeBase64(json.weights);
  if (q.length !== K * dim) throw new Error('intent model: weight size mismatch');
  const threshold = meta.threshold ?? 0.5;

  function probabilities(text) {
    const { idx, val } = featurize(text, dim, meta.features);
    const logits = new Array(K);
    for (let k = 0; k < K; k++) {
      let s = 0; const base = k * dim;
      for (let j = 0; j < idx.length; j++) s += q[base + idx[j]] * val[j];
      logits[k] = json.bias[k] + s * json.scales[k];
    }
    return softmax(logits);
  }

  // Never throws. Below the threshold (or for empty text) the answer is small_talk.
  function classify(text, { minConfidence = threshold } = {}) {
    const clean = typeof text === 'string' ? text.slice(0, MAX_INPUT_CHARS) : '';
    if (!normalize(clean)) return { intent: FALLBACK_INTENT, confidence: 1, top: FALLBACK_INTENT, topConfidence: 1, probs: {}, lowConfidence: false };
    const p = probabilities(clean);
    let best = 0;
    for (let k = 1; k < K; k++) if (p[k] > p[best]) best = k;
    const probs = Object.fromEntries(intents.map((id, k) => [id, p[k]]));
    const low = p[best] < minConfidence;
    return { intent: low ? FALLBACK_INTENT : intents[best], confidence: p[best], top: intents[best], topConfidence: p[best], probs, lowConfidence: low };
  }

  return { intents, meta, threshold, classify, probabilities };
}

// Browser/node loader. `fetchJson` is injectable for tests.
export async function loadIntentModel(url = 'assets/ai/intent-model.json', fetchJson = u => fetch(u).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })) {
  return createIntentModel(await fetchJson(url));
}
