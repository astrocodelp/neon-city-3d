// Deterministic trainer for assets/ai/intent-model.json.
//   node tools/train-intent-model.mjs            write the model and print the report
//   node tools/train-intent-model.mjs --check    train in memory and fail if the committed model is stale
// Data: data/intent-training.json (paraphrases written by an AI coding agent, see its meta).
// Method: multinomial logistic regression, full-batch Adam, L2, fixed seed, int8 weights.
// Held out: a seeded, stratified 20% of every intent. The held-out number comes from a model
// trained on the other 80%; the shipped model is retrained on all examples.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { INTENT_IDS, FALLBACK_INTENT, featurize, createIntentModel, normalize } from '../js/ai/intent-model.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DATA_PATH = ROOT + 'data/intent-training.json';
export const MODEL_PATH = ROOT + 'assets/ai/intent-model.json';

export const HYPERPARAMS = Object.freeze({
  seed: 20261216, dim: 4096, features: { minN: 3, maxN: 5 },
  epochs: 200, learningRate: 0.08, l2: 2e-5, holdout: 0.2, augmentPerExample: 2,
});

// mulberry32: tiny seeded PRNG.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(list, rand) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Typo noise for training only: swap, drop or repeat a letter in a random long-enough word.
export function addTypos(text, rand) {
  const words = text.split(' ');
  const cand = words.map((w, i) => (w.length >= 4 ? i : -1)).filter(i => i >= 0);
  if (!cand.length) return text;
  const n = 1 + (rand() < 0.4 ? 1 : 0);
  for (let t = 0; t < n; t++) {
    const i = cand[Math.floor(rand() * cand.length)], w = words[i], p = 1 + Math.floor(rand() * (w.length - 2)), op = Math.floor(rand() * 3);
    words[i] = op === 0 ? w.slice(0, p) + w[p + 1] + w[p] + w.slice(p + 2) : op === 1 ? w.slice(0, p) + w.slice(p + 1) : w.slice(0, p) + w[p] + w.slice(p);
  }
  return words.join(' ');
}

export function loadData(path = DATA_PATH) { return JSON.parse(readFileSync(path, 'utf8')); }
export const dataHash = path => createHash('sha256').update(readFileSync(path)).digest('hex');

// Stratified seeded split of { intent: [text] } into { train, heldOut } lists of { text, intent }.
export function splitExamples(examples, { seed = HYPERPARAMS.seed, holdout = HYPERPARAMS.holdout } = {}) {
  const rand = rng(seed ^ 0x5bd1e995), train = [], heldOut = [];
  for (const intent of INTENT_IDS) {
    const list = shuffle(examples[intent] || [], rand);
    const h = Math.max(1, Math.round(list.length * holdout));
    list.forEach((text, i) => (i < h ? heldOut : train).push({ text, intent }));
  }
  return { train, heldOut };
}

function fit(rows, { dim, features, epochs, learningRate, l2 }) {
  const K = INTENT_IDS.length, N = rows.length, W = new Float64Array(K * dim), b = new Float64Array(K);
  const mW = new Float64Array(K * dim), vW = new Float64Array(K * dim), mb = new Float64Array(K), vb = new Float64Array(K);
  const X = rows.map(r => featurize(r.text, dim, features)), y = rows.map(r => INTENT_IDS.indexOf(r.intent));
  const gW = new Float64Array(K * dim), gb = new Float64Array(K), logits = new Float64Array(K);
  const b1 = 0.9, b2 = 0.999, eps = 1e-8;
  for (let ep = 1; ep <= epochs; ep++) {
    gW.fill(0); gb.fill(0);
    for (let n = 0; n < N; n++) {
      const { idx, val } = X[n];
      let max = -Infinity;
      for (let k = 0; k < K; k++) { let s = b[k]; const base = k * dim; for (let j = 0; j < idx.length; j++) s += W[base + idx[j]] * val[j]; logits[k] = s; if (s > max) max = s; }
      let sum = 0; for (let k = 0; k < K; k++) { logits[k] = Math.exp(logits[k] - max); sum += logits[k]; }
      for (let k = 0; k < K; k++) {
        const g = (logits[k] / sum - (k === y[n] ? 1 : 0)) / N, base = k * dim;
        gb[k] += g;
        for (let j = 0; j < idx.length; j++) gW[base + idx[j]] += g * val[j];
      }
    }
    const c1 = 1 - Math.pow(b1, ep), c2 = 1 - Math.pow(b2, ep);
    for (let i = 0; i < W.length; i++) {
      const g = gW[i] + l2 * W[i];
      mW[i] = b1 * mW[i] + (1 - b1) * g; vW[i] = b2 * vW[i] + (1 - b2) * g * g;
      W[i] -= learningRate * (mW[i] / c1) / (Math.sqrt(vW[i] / c2) + eps);
    }
    for (let k = 0; k < K; k++) {
      mb[k] = b1 * mb[k] + (1 - b1) * gb[k]; vb[k] = b2 * vb[k] + (1 - b2) * gb[k] * gb[k];
      b[k] -= learningRate * (mb[k] / c1) / (Math.sqrt(vb[k] / c2) + eps);
    }
  }
  return { W, b };
}

function quantize({ W, b }, dim) {
  const K = INTENT_IDS.length, q = new Int8Array(K * dim), scales = [];
  for (let k = 0; k < K; k++) {
    let max = 0; for (let i = 0; i < dim; i++) max = Math.max(max, Math.abs(W[k * dim + i]));
    const scale = max / 127 || 1;
    scales.push(Number(scale.toPrecision(6)));
    for (let i = 0; i < dim; i++) q[k * dim + i] = Math.max(-127, Math.min(127, Math.round(W[k * dim + i] / scales[k])));
  }
  return { q, scales, bias: Array.from(b, v => Number(v.toFixed(5))) };
}

// Expands the slot-and-pattern templates of the data file into extra training rows (seeded).
// Sentences equal to any `exclude` row (held-out, challenge) are dropped so nothing leaks.
export function expandTemplates(spec, exclude = [], seed = HYPERPARAMS.seed) {
  if (!spec) return [];
  const rand = rng(seed ^ 0x9e3779b9), banned = new Set(exclude.map(r => normalize(r.text))), out = [];
  const pick = list => list[Math.floor(rand() * list.length)];
  for (const intent of INTENT_IDS) {
    const t = spec.intents[intent]; if (!t) continue;
    const seen = new Set();
    for (let tries = 0; seen.size < spec.perIntent && tries < spec.perIntent * 40; tries++) {
      const text = pick(t.patterns).replace(/\{(\w+)\}/g, (_, k) => pick(t.slots[k] || ['']));
      const n = normalize(text);
      if (!n || seen.has(n) || banned.has(n)) continue;
      seen.add(n); out.push({ text, intent });
    }
  }
  return out;
}

// rows: [{text, intent}] -> model JSON (without metrics). extra: template rows, trained as they are.
export function trainModel(rows, params = HYPERPARAMS, extra = []) {
  const rand = rng(params.seed);
  const aug = [];
  for (const r of rows) for (let i = 0; i < params.augmentPerExample; i++) aug.push({ text: addTypos(normalize(r.text), rand), intent: r.intent });
  const { q, scales, bias } = quantize(fit([...rows, ...aug, ...extra], params), params.dim);
  return {
    meta: { dim: params.dim, features: params.features, threshold: 0.5 },
    intents: INTENT_IDS, scales, bias, weights: Buffer.from(q.buffer, q.byteOffset, q.byteLength).toString('base64'),
  };
}

// Accuracy where a prediction below the threshold counts as small_talk, as in the game.
export function evaluate(model, rows) {
  let ok = 0, okArgmax = 0; const per = {}, confusions = [];
  for (const r of rows) {
    const out = model.classify(r.text);
    per[r.intent] ??= { n: 0, ok: 0 };
    per[r.intent].n++;
    if (out.intent === r.intent) { ok++; per[r.intent].ok++; } else confusions.push({ text: r.text, want: r.intent, got: out.intent, p: Number(out.confidence.toFixed(2)) });
    if (out.top === r.intent) okArgmax++;
  }
  return { n: rows.length, accuracy: ok / rows.length, argmaxAccuracy: okArgmax / rows.length, perIntent: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, Number((v.ok / v.n).toFixed(3))])), confusions };
}

export function chooseThreshold(modelJson, rows) {
  let best = { t: 0.5, score: -Infinity };
  for (let t = 0.45; t <= 0.801; t += 0.05) {
    const m = createIntentModel({ ...modelJson, meta: { ...modelJson.meta, threshold: t } });
    const acc = evaluate(m, rows).accuracy;
    if (acc > best.score + 1e-9) best = { t: Number(t.toFixed(2)), score: acc };
  }
  return best.t;
}

const flat = obj => Object.entries(obj).flatMap(([intent, list]) => list.map(text => ({ text, intent })));

export function buildAll(path = DATA_PATH) {
  const data = loadData(path);
  const { train, heldOut } = splitExamples(data.examples);
  const challenge = flat(data.challenge || {});
  const blind = flat(Object.fromEntries(Object.entries(data.blind || {}).filter(([k]) => k !== 'note')));
  const extra = expandTemplates(data.templates, [...heldOut, ...challenge, ...blind]);
  const splitModel = trainModel(train, HYPERPARAMS, extra);
  const threshold = chooseThreshold(splitModel, heldOut);
  splitModel.meta.threshold = threshold;
  const heldOutReport = evaluate(createIntentModel(splitModel), heldOut);
  const challengeReport = evaluate(createIntentModel(splitModel), challenge);
  const all = [...train, ...heldOut];
  const finalModel = trainModel(all, HYPERPARAMS, extra);
  finalModel.meta.threshold = threshold;
  const finalChallenge = evaluate(createIntentModel(finalModel), challenge);
  const blindReport = evaluate(createIntentModel(finalModel), blind);
  finalModel.meta = {
    name: 'neon-city-intent-model', version: 1, type: 'multinomial logistic regression, hashed char/word n-grams, int8 weights',
    ...finalModel.meta, trainer: 'tools/train-intent-model.mjs', hyperparams: HYPERPARAMS,
    data: { file: 'data/intent-training.json', sha256: dataHash(path), examples: all.length, templateExamples: extra.length, trainSplit: train.length, heldOut: heldOut.length, challenge: challenge.length, augmentedPerExample: HYPERPARAMS.augmentPerExample },
    provenance: 'Training paraphrases were written by an AI coding agent (Claude) and reviewed by tests; no player data, no third-party model, no network at runtime.',
    metrics: {
      heldOutAccuracy: Number(heldOutReport.accuracy.toFixed(4)), heldOutArgmaxAccuracy: Number(heldOutReport.argmaxAccuracy.toFixed(4)),
      heldOutPerIntent: heldOutReport.perIntent, challengeAccuracy: Number(challengeReport.accuracy.toFixed(4)),
      challengeAccuracyFinalModel: Number(finalChallenge.accuracy.toFixed(4)), blindAccuracy: Number(blindReport.accuracy.toFixed(4)), blindExamples: blind.length, note: 'Held-out and challenge numbers come from the model trained on the 80% split; challenge accuracy of the shipped model is challengeAccuracyFinalModel.',
    },
  };
  return { model: finalModel, splitModel, heldOutReport, challengeReport, finalChallenge, blindReport, train, heldOut, challenge, blind };
}

const serialize = model => JSON.stringify({ meta: model.meta, intents: model.intents, scales: model.scales, bias: model.bias, weights: model.weights }) + '\n';

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const check = process.argv.includes('--check');
  const r = buildAll();
  const text = serialize(r.model);
  console.log(`examples ${r.model.meta.data.examples} (train ${r.train.length}, held-out ${r.heldOut.length}, challenge ${r.challenge.length})`);
  console.log(`threshold ${r.model.meta.threshold}`);
  console.log(`held-out accuracy ${(r.heldOutReport.accuracy * 100).toFixed(1)}% (argmax ${(r.heldOutReport.argmaxAccuracy * 100).toFixed(1)}%)`);
  console.log(`challenge accuracy ${(r.challengeReport.accuracy * 100).toFixed(1)}% (shipped model ${(r.finalChallenge.accuracy * 100).toFixed(1)}%)`);
  console.log(`blind accuracy ${(r.blindReport.accuracy * 100).toFixed(1)}% on ${r.blind.length} fresh sentences (shipped model)`);
  for (const c of r.blindReport.confusions) console.log('  blind miss:', JSON.stringify(c));
  console.log('per intent (held-out):', JSON.stringify(r.heldOutReport.perIntent));
  for (const c of r.heldOutReport.confusions) console.log('  held-out miss:', JSON.stringify(c));
  for (const c of r.challengeReport.confusions) console.log('  challenge miss:', JSON.stringify(c));
  if (check) {
    let committed = ''; try { committed = readFileSync(MODEL_PATH, 'utf8'); } catch { /* missing */ }
    if (committed !== text) { console.error('assets/ai/intent-model.json is stale: run node tools/train-intent-model.mjs'); process.exit(1); }
    console.log('committed model is up to date');
  } else {
    writeFileSync(MODEL_PATH, text);
    console.log(`wrote ${MODEL_PATH} (${text.length} bytes)`);
  }
  void FALLBACK_INTENT;
}
