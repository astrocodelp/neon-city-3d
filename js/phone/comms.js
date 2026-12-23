// Glue between the game and the phone's words: its own clock (the game stands still while the
// phone is open, but people must still answer), what happens in play, and the save part 'phone'.
import { loadIntentModel } from '../ai/intent-model.js';
import { DEBT_GOAL } from '../garage.js';
import { createMessages, money } from './messages.js';
import { TEXTS } from './lines.js';
import { personById } from './people.js';

const STEP = 0.5, SAVE_CHARS = 16000;
const SILENCE_FIRST = 300, SILENCE_AGAIN = 600, SILENCE_TIMES = 3, GOLD_AGAIN = 600, WELCOME_AFTER = 20;

export function createComms({ prefs, facts, watch, notify, getNano = () => null, events = { emit() {} },
  random = Math.random, loadModel = () => loadIntentModel() }) {
  let t = 0, since = 0, timer = 0, model = null, loading = null;
  let once = new Set(), silence = {}, quiet = 0, nextSilence = SILENCE_FIRST, goldAt = -Infinity, seen = null;
  let cache = null, cachedAt = -1, own = 0, failed = null;

  const messages = createMessages({
    random, facts: id => facts(id), getNano, intent: () => model,
    onIncoming(message, person) {
      events.emit('phone:message', { from: person.name });
      notify(message, person);
    },
  });

  const pick = list => list[Math.floor(random() * list.length) % list.length];
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const text = (from, lines, after, extra = {}) => messages.later({ from, text: fill(pick(lines), extra.values ?? {}), after, ...extra });
  const fixerOf = heist => personById(heist?.fixer)?.id;
  const mark = key => { once.add(key); own++; };

  // Debt, homes and shopping have no event of their own: compare what there is now with before.
  function look(w) {
    const now = { debt: w.debt, homes: w.homes, bought: w.bought };
    const before = seen ?? now;
    seen = now;
    if (now.debt < before.debt && !once.has('debt-first')) { mark('debt-first'); text('credit', TEXTS['debt-first'], 5, { values: { debt: money(now.debt) } }); }
    if (now.debt > 0 && now.debt <= DEBT_GOAL / 2 && before.debt > DEBT_GOAL / 2 && !once.has('debt-half')) { mark('debt-half'); text('patch', TEXTS['debt-half'], 60); }
    if (now.debt === 0 && before.debt > 0 && !once.has('debt-clear')) {
      mark('debt-clear');
      text('mara', TEXTS['debt-clear-mara'], 30);
      text('luna', TEXTS['debt-clear-luna'], 90);
    }
    if (now.homes > before.homes) text('luna', TEXTS.home, 40);
    if (now.bought > before.bought && !once.has('shop')) { mark('shop'); text('rin', TEXTS.shop, 20); }
  }

  // A quiet week: somebody with a contract free asks after you, a few times at most.
  function nudge(w) {
    if (w.active || !w.available || w.stars) return;
    if (quiet < nextSilence) return;
    nextSilence = quiet + SILENCE_AGAIN;
    const heist = w.available, id = fixerOf(heist);
    if (!id || (silence[id] ?? 0) >= SILENCE_TIMES) return;
    silence[id] = (silence[id] ?? 0) + 1;
    own++;
    text(id, TEXTS.silence[id], 0, { values: { title: heist.title }, action: { k: 'offer', id: heist.id }, key: 'silence' });
  }

  function step(dt, inPlay) {
    t += dt;
    since += dt;
    if (inPlay) quiet += dt;
    if (since < STEP && !timer) return;
    since = 0;
    const w = watch();
    look(w);
    nudge(w);
    messages.tick(t, w);
  }

  function event(name, detail) {
    if (name === 'heist:heist-complete') {
      const heist = detail.heist, choice = TEXTS.choice[facts().memory?.[heist.fixer]];
      quiet = 0;
      nextSilence = SILENCE_FIRST;
      messages.drop('silence');
      messages.later({ from: fixerOf(heist), text: [pick(TEXTS.done[heist.id]), choice].filter(Boolean).join(' '), after: 25, calm: false });
      if ((watch().done ?? 0) >= 3 && !once.has('ada')) { mark('ada'); text('ada', TEXTS.ada, 90); }
    } else if (name === 'heist:accept') {
      quiet = 0;
      nextSilence = SILENCE_FIRST;
      messages.drop('silence');
      messages.join(detail?.fixer);
      if ((watch().done ?? 0) < 2) text('rook', TEXTS.accept, 20);
    } else if (name === 'heist:failed') {
      const id = fixerOf(detail.heist);
      failed = { id, at: t };
      text(id, TEXTS.failed[id] ?? TEXTS.failed.other, 30, { key: 'failed' });
    } else if (name === 'heist:abandon') {
      text(fixerOf(detail.heist), TEXTS.abandon, 40);
    } else if (name === 'police:detained' || name === 'police:fined') {
      // A contract that ended in this arrest has its fixer write once, not twice.
      messages.drop('failed');
      const fine = money(detail?.fine ?? detail?.amount ?? 0);
      text('precinct', TEXTS.fine, 6, { values: { fine }, calm: false });
      if (name === 'police:detained') {
        // The contract fails just before the arrest is announced, so remember whose it was.
        const theirs = fixerOf(watch().active) ?? (failed && t - failed.at < 1 ? failed.id : null);
        text(theirs ?? 'mara', TEXTS.detained, 30);
      }
    } else if (name === 'police:flatlined') {
      messages.drop('failed');
      text(watch().knowsLuna ? 'luna' : 'rook', TEXTS.flatlined, 40);
    } else if (name === 'job:end') {
      if (detail?.medal === 'gold' && t - goldAt >= GOLD_AGAIN) {
        goldAt = t;
        text('rook', TEXTS.gold, 30, { values: { title: detail.job?.title ?? detail.title ?? 'that one' } });
      }
    } else if (name === 'story:call') {
      messages.hold(8);
    }
  }

  function close() {
    clearInterval(timer);
    timer = 0;
    messages.abort();
    messages.open(null);
  }

  return {
    messages, event, close,
    /** From the frame, in play. */
    tick(dt) { if (!timer) step(dt, true); },
    /** The phone opened: the game is paused, so the phone runs its own seconds. */
    open(onStep = () => {}) {
      loading ??= Promise.resolve(loadModel()).then(loaded => { model = loaded; }).catch(() => {});
      clearInterval(timer);
      timer = setInterval(() => { step(STEP / 2, false); onStep(); }, STEP * 500);
    },
    /** One step of the open phone, for tests. */
    step: seconds => step(seconds, false),
    get time() { return t; },

    serialize() {
      const version = messages.revision + own;
      if (!cache || cachedAt !== version) {
        cachedAt = version;
        cache = { ...prefs.serialize(), ...messages.serialize(), seen: { once: [...once], silence: { ...silence } } };
        // The oldest texts go first if the whole part is still too big.
        while (JSON.stringify(cache).length > SAVE_CHARS - 200) {
          const longest = Object.values(cache.chats).sort((a, b) => b.length - a.length)[0];
          if (!longest?.length) break;
          longest.shift();
        }
      }
      return { ...cache, ...prefs.serialize(), t: Math.round(t * 10) / 10, quiet: Math.round(quiet), next: Math.round(nextSilence) };
    },
    // A new game is a clean phone. Never throws.
    restore(data, { fresh = false } = {}) {
      prefs.restore(data);
      const num = v => (Number.isFinite(v) && v > 0 ? Math.min(v, 1e9) : 0);
      t = num(data?.t);
      quiet = num(data?.quiet);
      nextSilence = num(data?.next) || SILENCE_FIRST;
      since = 0;
      goldAt = -Infinity;
      seen = null;
      failed = null;
      cache = null;
      once = new Set(Array.isArray(data?.seen?.once) ? data.seen.once.filter(k => typeof k === 'string').slice(0, 20) : []);
      silence = {};
      for (const [id, n] of Object.entries(data?.seen?.silence ?? {})) if (personById(id)) silence[id] = num(n);
      messages.restore(data, t);
      // A game from before this phone had messages: say hello once.
      if (!fresh && !data?.chats) messages.later({ from: 'mara', text: TEXTS.welcome[0], after: WELCOME_AFTER });
    },
  };
}
