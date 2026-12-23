// What the player has answered and learned, and the goal that follows from it. Pure, saved as `story`.
import { CASE, CHOICES, NEWS, NEWS_PROTECTED } from './story-content.js';
import { HEISTS } from './heists.js';

const RATINGS = ['ghost', 'clean', 'loud'];
const byId = Object.fromEntries(HEISTS.map(h => [h.id, h]));
const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const money = n => '$' + Math.max(0, Math.round(n || 0)).toLocaleString('en-US');

export function createStoryState({ heists, debt }) {   // debt: () => ({ left, cleared })
  const data = { v: 1, choices: {}, results: {} };
  const knows = id => heists.get(id)?.status === 'complete'; // old saves get their answers for free

  // Unknown ids and values are dropped: a saved file is only ever read, never trusted.
  function restore(saved) {
    data.choices = {}; data.results = {};
    const from = object(saved);
    for (const { id } of HEISTS) {
      const memory = object(from.choices)[id], result = object(from.results)[id];
      if (typeof memory === 'string' && Object.hasOwn(CHOICES[id], memory)) data.choices[id] = memory;
      if (result && RATINGS.includes(result.rating)) data.results[id] = { rating: result.rating, inTime: result.inTime === true };
    }
  }
  const serialize = () => ({ v: 1, choices: { ...data.choices }, results: { ...data.results } });

  // The fixers ask again on every visit, so the latest answer counts until the first task.
  function choose(id, memory) {
    if (!CHOICES[id] || !Object.hasOwn(CHOICES[id], memory)) return false;
    const p = heists.get(id);
    if (!p || p.status === 'complete' || (p.status === 'active' && p.stage > 1) || p.checkpoint > 0) return false;
    data.choices[id] = memory;
    return true;
  }

  // Once per contract: what the job proved and what your answer was worth. null the second time.
  function settle(result) {
    const h = byId[result?.heist?.id];
    if (!h || data.results[h.id]) return null;
    const quiet = result.rating !== 'loud', fast = result.elapsed <= h.par;
    data.results[h.id] = { rating: RATINGS.includes(result.rating) ? result.rating : 'loud', inTime: fast };
    const memory = data.choices[h.id], choice = memory && CHOICES[h.id][memory];
    const kept = choice && (choice.if === 'quiet' ? quiet : choice.if === 'fast' ? fast : true);
    const [headline, body] = NEWS[h.id];
    return {
      question: CASE[h.id].question,
      answer: CASE[h.id].answer,
      line: choice ? (kept ? choice.line : choice.missed) : null,
      cash: kept ? choice.cash || 0 : 0,
      rep: kept ? choice.rep || null : null,
      news: { headline, body: memory === 'protect-sources' && h.id === 'dead-drop-frequency' ? NEWS_PROTECTED : body },
    };
  }

  // One line for where the case stands. `short` is the part before the first full stop.
  function goal() {
    const { left, cleared } = debt();
    const done = HEISTS.filter(h => knows(h.id)).length;
    let long;
    if (cleared && done === HEISTS.length) long = 'Free. The city is yours.';
    else if (cleared) long = knows('heights-ransom') ? 'Debt paid. Quarto sold you. Prove it.' : 'Debt paid. You still do not know who sold you.';
    else if (done === HEISTS.length) long = `Your name is clear. ${money(left)} still to pay.`;
    else if (knows('heights-ransom')) long = `Debt ${money(left)} · owned by Quarto Holdings, and they made you sign. Follow the money.`;
    else if (knows('after-hours-ledger')) long = `Debt ${money(left)} · owned by three buyers. Find their names.`;
    else if (done) long = `Debt ${money(left)} · owner unknown. Follow the next lead.`;
    else long = `Debt ${money(left)} · owner unknown. Find out who bought it.`;
    return { long, short: long.split('.')[0] };
  }

  return { data, serialize, restore, choose, settle, goal, knows };
}
