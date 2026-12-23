// What the player has answered and learned, and the goal that follows from it. Pure, saved as `story`.
import { CALLS, CASE, CHOICES, NEWS, NEWS_PROTECTED } from './story-content.js';
import { HEISTS } from './heists.js';

export const LESSONS = ['walk', 'talk', 'drive', 'hide'];
const RATINGS = ['ghost', 'clean', 'loud'];
const CAP = 40; // no list in a save grows past this
const byId = Object.fromEntries(HEISTS.map(h => [h.id, h]));
const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v, ok) => [...new Set((Array.isArray(v) ? v : []).slice(0, CAP).filter(ok))];
const money = n => '$' + Math.max(0, Math.round(n || 0)).toLocaleString('en-US');

export function createStoryState({ heists, debt, where = () => null }) {   // debt: () => ({ left, cleared }); where: fixer -> district
  // prologue: null (never offered), 'played' or 'skipped'. read: how much the journal has been seen.
  const data = { v: 1, choices: {}, results: {}, prologue: null, lessons: [], calls: [], read: 0 };
  const knows = id => heists.get(id)?.status === 'complete'; // old saves get their answers for free

  // Unknown ids and values are dropped: a saved file is only ever read, never trusted.
  function restore(saved) {
    data.choices = {}; data.results = {};
    const from = object(saved);
    data.prologue = from.prologue === 'played' || from.prologue === 'skipped' ? from.prologue : null;
    data.lessons = list(from.lessons, x => LESSONS.includes(x));
    data.calls = list(from.calls, x => typeof x === 'string' && Object.hasOwn(CALLS, x));
    data.read = Number.isInteger(from.read) && from.read > 0 ? Math.min(from.read, CAP) : 0;
    // The order they were finished in is the order the file has them.
    const order = [...Object.keys(object(from.results)).filter(id => Object.hasOwn(byId, id)), ...HEISTS.map(h => h.id)];
    for (const id of new Set(order)) {
      const memory = object(from.choices)[id], result = object(from.results)[id];
      if (typeof memory === 'string' && Object.hasOwn(CHOICES[id], memory)) data.choices[id] = memory;
      if (result && RATINGS.includes(result.rating)) data.results[id] = { rating: result.rating, inTime: result.inTime === true };
    }
  }
  const serialize = () => ({ v: 1, choices: { ...data.choices }, results: { ...data.results },
    prologue: data.prologue, lessons: [...data.lessons], calls: [...data.calls], read: data.read });
  const add = (key, value, ok) => {
    if (!ok || data[key].includes(value)) return false;
    data[key].push(value);
    return true;
  };
  const learn = id => add('lessons', id, LESSONS.includes(id));
  const mark = id => add('calls', id, Object.hasOwn(CALLS, id));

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

  // Contracts done, oldest first. An old save has no order, so it gets the order of the list.
  function finished() {
    const settled = Object.keys(data.results).filter(knows);
    return [...HEISTS.map(h => h.id).filter(id => knows(id) && !settled.includes(id)), ...settled];
  }
  const told = id => CHOICES[id]?.[data.choices[id]]?.told ?? null;
  const step = s => s[0].toLowerCase() + s.slice(1);

  // "Previously": what you owe, what you know, what you said, what is next. Two to four sentences.
  function recap() {
    const { left, cleared, total = left } = debt();
    const done = finished(), lines = [];
    if (cleared) lines.push('Your debt is paid.');
    else if (total - left > 0) lines.push(`You have paid ${money(total - left)} of ${money(total)}.`);
    else lines.push(`You owe ${money(left)} to someone who signed your name.`);
    lines.push(done.length ? CASE[done.at(-1)].answer : 'You have not finished a contract yet.');
    const said = [...done].reverse().map(told).find(Boolean);
    if (said) lines.push(said);
    const active = HEISTS.find(h => heists.get(h.id)?.status === 'active');
    const next = HEISTS.find(h => !knows(h.id));
    if (active) lines.push(`You were in the middle of ${active.title}: ${step(active.stages[heists.get(active.id).stage]?.action || active.title)}.`);
    else if (next) lines.push(`Next: talk to ${next.fixer}${where(next.fixer) ? ' in ' + where(next.fixer) : ''}.`);
    return lines;
  }

  // What the journal prints. Only what has been proved is listed as known.
  function journal() {
    const done = finished();
    return {
      goal: goal().long,
      known: done.map(id => ({ question: CASE[id].question, answer: CASE[id].answer })),
      open: HEISTS.filter(h => !knows(h.id)).map(h => CASE[h.id].question),
      choices: HEISTS.map(h => told(h.id)).filter(Boolean),
      done,
    };
  }
  const news = () => HEISTS.filter(h => knows(h.id)).length + data.calls.length;
  const unread = () => Math.max(0, news() - data.read);
  const seen = () => { data.read = news(); };

  return { data, serialize, restore, choose, settle, goal, knows, learn, mark, recap, journal, unread, seen };
}
