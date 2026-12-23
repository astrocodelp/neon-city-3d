// Kerbglow: the city's posts, yours, who answers, followers and trends. Pure: no DOM; time,
// chance and the world are passed in. Followers buy wallpapers and nothing else. The player's
// typed words are only shown: a tag chosen from them by patterns is all anything else sees.
import { rewrite } from '../ai/rewrite.js';
import { sanitizePlayerText } from '../ai/npc-talk.js';
import { shortText } from '../gemini.js';
import { starsForHeat } from '../wanted-system.js';
import { isUnsafe, plain } from './topics.js';
import { PEOPLE } from './people.js';
import { WALLPAPERS } from './settings-page.js';
import { ANSWER_READY, BACK, CITY, FIXER_CARELESS, OWN, READY, REPLIES, RESIDENTS, TONES, WIRE } from './feed-lines.js';

export const MAX_TEXT = 140;
// A post holds five neighbours, your answer and what comes back to it.
const START = 12, KEPT = 20, MINE = 12, REPLY_CAP = 7, DUE_CAP = 12, POST_CHARS = 5000, FULL = 300;
const CITY_GAP = 8, CALM_AFTER = 150, FRESH = 180, AGAIN = 30, WINDOW = 600, SWAP_WITHIN = 6, ASK_GAP = 20;
const TAKE_DOWN = 20, FIXER_AFTER = 15;
const WORST = { arrest: 6, holdup: 5, chase: 4, contract: 4, crash: 3, job: 2, clip: 2, calm: 0 };
export const PICTURES = ['', 'card-harbor-ghost', 'card-eastside-dawn', 'card-dead-drop-frequency', 'keyart'];

/** Everybody with a page: six residents, the people who can be answered, and the reporter. */
export const ACCOUNTS = [
  ...RESIDENTS,
  ...PEOPLE.filter(p => !p.auto && p.id !== 'rin').map(p => ({
    id: p.id === 'ada' ? 'citywire' : p.id, person: p.id, name: p.name, handle: p.handle,
    bio: p.job[0].toUpperCase() + p.job.slice(1) + '.',
  })),
].map(a => ({ handle: a.id, ...a }));
export const accountById = id => ACCOUNTS.find(a => a.id === id) ?? null;

const TAGS = [
  ['police', /\b(police|cops?|sirens?|wanted|stars?|chase|arrest\w*)\b/],
  ['food', /\b(soup|noodles?|food|eat|hungry|coffee|egg|stall)\b/],
  ['car', /\b(cars?|drive|driving|parking|park|wheels|brakes?|road)\b/],
  ['art', /\b(art|paint\w*|wall|mural|music|neon|pretty|beautiful)\b/],
  ['thanks', /\b(thank(s| you)?|grateful|cheers)\b/],
  ['complaint', /\b(hate|worst|broken|bad|why|never|sick of|annoy\w*)\b/],
  ['district', /\b(old town|neon strip|harbor|downtown|heights|eastside|void|docks?|market)\b/],
  ['people', /\b(people|friends?|neighbou?rs?|someone|somebody|everyone|mara|rook|patch|dex|victor|luna|rin|ada)\b/],
  ['night', /\b(night|rain\w*|fog|dark|moon|sleep\w*|tonight|morning)\b/],
];
export const detectTag = text => TAGS.find(([, pattern]) => pattern.test(plain(text)))?.[0] ?? 'none';

const TREND = { chase: '#hotpursuit', crash: '#wallsurgery', arrest: '#southprecinct', police: '#southprecinct', food: '#noodles', night: '#nightrain', district: '#harborfog' };
const CONTRACT_TREND = { 'after-hours-ledger': '#ledgernight', 'harbor-ghost': '#ghostship', 'dead-drop-frequency': '#deadair', 'heights-ransom': '#lightsout', 'eastside-dawn': '#eastsidedawn' };
const KIND_TREND = { chase: '#hotpursuit', crash: '#wallsurgery', arrest: '#southprecinct', contract: '#goldrun' };
const FILLERS = ['#nightrain', '#harborfog', '#noodles'];

const normal = text => plain(text).replace(/ /g, '');
const hash = text => [...normal(text)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
// Likes and followers grow from the post's own age, so a reload neither loses nor repeats them.
const curve = age => { const t = Math.max(0, Math.min(1, age / FULL)); return 1 - (1 - t) ** 2; };
const fill = (text, values) => {
  let whole = true;
  const out = text.replace(/\{(\w+)\}/g, (_, key) => (values[key] === undefined || values[key] === '' ? (whole = false, '') : values[key]));
  return whole ? out[0].toUpperCase() + out.slice(1) : null;
};

export function createFeed({ random = Math.random, getNano = () => null, onPost = () => {}, onReply = () => {} } = {}) {
  let posts, due, followed, ever, hist, times, followers, best, ids, t = 0, revision = 0;
  let pending, lastCity, lastMine, lastAsk, events, unseen, chaseUsed, recent;
  const asks = new Set();
  const changed = () => { revision++; };

  function reset() {
    abort();
    posts = []; due = []; followed = new Set(); ever = new Set(); hist = []; times = [];
    followers = best = START; ids = 1;
    pending = null; lastCity = -CITY_GAP; lastMine = -AGAIN; lastAsk = -ASK_GAP;
    events = []; unseen = 0; chaseUsed = false; recent = [];
    changed();
  }
  function abort() {
    for (const ask of asks) ask.abort();
    asks.clear();
  }
  reset();

  const pick = list => list[Math.floor(random() * list.length) % list.length];
  const byId = id => posts.find(p => p.i === id);
  const gain = n => {
    followers = Math.max(START, followers + n);
    best = Math.max(best, followers);
    changed();
  };

  function trim() {
    const drop = test => {
      for (let i = posts.length - 1; i >= 0; i--) if (test(posts[i])) return posts.splice(i, 1);
      return null;
    };
    while (posts.filter(p => p.me).length > MINE) drop(p => p.me);
    while (posts.length > KEPT) drop(p => !p.me) ?? posts.pop();
    while (posts.length > 1 && JSON.stringify(posts).length > POST_CHARS) {
      // One of yours that leaves early still pays what it was going to.
      const { G, P } = posts.pop();
      if (G > P) gain(G - P);
    }
  }

  // The model says a scripted line in its own words. It is shown only if it comes back quickly
  // and the player has not opened the post in the meantime; the scripted line is already up.
  function reword(base, account, facts, apply) {
    const nano = getNano();
    if (!nano?.status?.().ready || nano.pending !== 0 || t - lastAsk < ASK_GAP) return;
    lastAsk = t;
    const at = t, ask = new AbortController();
    asks.add(ask);
    rewrite(nano, {
      base, facts, max: MAX_TEXT, min: 20, priority: 2, timeout: SWAP_WITHIN * 1000, signal: ask.signal,
      ask: [
        `Rewrite this post by @${account.handle}. How they write: ${account.bio} Same meaning, at most ${MAX_TEXT} characters, one or two sentences.`,
        'Use only these facts:', ...facts,
        `Text: ${JSON.stringify(base)}`,
      ],
    }).then(result => {
      asks.delete(ask);
      if (ask.signal.aborted || result.source === 'scripted' || t - at > SWAP_WITHIN || result.text.includes('\n')) return;
      apply(result.text, result.source === 'local' ? 'l' : 'n');
    });
  }

  function add(post) {
    posts.unshift({ i: ids++, w: post.w, k: post.k ?? 'calm', x: post.x, d: post.d ?? 1, t: post.t ?? 0, c: post.c ?? t,
      L: post.L ?? 0, G: post.G ?? 0, P: 0, me: post.me ? 1 : 0, s: 'c', g: post.g ?? 'none', z: post.z ?? '', p: post.p ?? 0,
      lk: 0, o: 0, h: post.h ?? '', r: [] });
    const made = posts[0];
    trim();
    changed();
    return made;
  }

  /** A resident (or the fixer of a contract) posts about something that happened. */
  function cityPost({ kind, facts = {}, day, minute, age = 0 }) {
    const values = { ...facts, hour: `${String(Math.floor((minute ?? 0) / 60) % 24).padStart(2, '0')}:${String(Math.floor((minute ?? 0) % 60)).padStart(2, '0')}` };
    const lines = (CITY[kind] ?? []).map(l => ({ w: l.w, x: fill(l.x, values), raw: l.x })).filter(l => l.x);
    const fresh = lines.filter(l => !recent.includes(l.raw));
    const line = pick(fresh.length ? fresh : lines);
    if (!line) return null;
    recent = [...recent, line.raw].slice(-6);
    const made = add({ w: line.w, k: kind, x: line.x, d: day, t: minute, c: t - age, L: 3 + Math.floor(random() * 90), g: kind, z: facts.district ?? '', h: facts.contract ?? '' });
    if (!age) {
      unseen++;
      onPost(made);
      const known = [values.district && `It happened in ${values.district}.`, values.shop && `The shop is ${values.shop}.`,
        values.stars && `The police are at ${values.stars} stars.`, `It is ${values.hour}.`].filter(Boolean);
      reword(line.x.replace(/\n/g, ' '), accountById(line.w), known, (text, source) => {
        if (!byId(made.i) || made.o) return;
        made.x = text; made.s = source; changed();
      });
    }
    return made;
  }

  /** Something happened in play: it may be posted about, and a post about it soon fits. */
  function event(kind, facts = {}) {
    events = [...events.filter(e => t - e.at < FRESH), { kind, at: t, used: false, district: facts.district ?? '', contract: facts.contract ?? '' }];
    // A burst keeps the worst of it.
    // A new home is yours to tell: nobody else posts about it.
    if (CITY[kind] && (!pending || WORST[kind] >= WORST[pending.kind])) pending = { kind, facts };
  }

  const freshEvent = () => events.filter(e => t - e.at < FRESH).sort((a, b) => b.at - a.at)[0] ?? null;

  /** Four ready posts that fit the last few minutes; a calm mood if nothing happened. */
  function ready() {
    const kind = freshEvent()?.kind ?? 'calm';
    return READY[kind].map(([text, tag], i) => ({ id: `${kind}:${i}`, text, tag }));
  }

  /** What posting now would cost, before it is posted: null when it gives nothing away. */
  function careless(show, { district = '', stars = 0, sinceCrime = Infinity } = {}) {
    if (!show || (!stars && sinceCrime >= 90)) return null;
    const where = district ? `in ${district.replace(/^The /, 'the ')}` : 'somewhere in the city';
    return stars
      ? { title: 'You are wanted.', text: `This post shows you are ${where}. It starts the police search again.` }
      : { title: 'That was a minute ago.', text: 'People will put it together.' };
  }

  function followersFor(match, playtime) {
    const earlier = times.filter(at => playtime - at < WINDOW).length;
    const share = [1, 0.6, 0.3][earlier] ?? 0;
    const bonus = match && !match.used ? 10 : 0;
    return Math.round((3 + bonus) * share);
  }

  /** Your post. `world` is what the game knows: district, stars, playtime, day, minutes. */
  function compose({ text = '', ready: id = null, photo = 0, showDistrict = false, world = {} }) {
    const chosen = id ? ready().find(r => r.id === id) ?? null : null;
    const words = chosen ? chosen.text
      : shortText(sanitizePlayerText(text).replace(/\b(https?:\/\/|www\.)\S+/gi, '').replace(/\S+\.(com|net|org)\b\S*/gi, ''), MAX_TEXT);
    if (!words.trim()) return { ok: false, reason: 'Write something first.' };
    if (isUnsafe(words)) return { ok: false, reason: 'Not this one. Try other words.' };
    const wait = Math.ceil(AGAIN - (t - lastMine));
    if (wait > 0) return { ok: false, reason: `Give it a moment. ${wait} s.` };
    const key = hash(words);
    if (hist.includes(key)) return { ok: false, reason: 'You said that already.' };
    const playtime = world.playtime ?? t;
    const match = freshEvent();
    const warn = careless(showDistrict, world);
    const G = followersFor(match, playtime);
    if (match) match.used = true;
    lastMine = t;
    hist = [...hist, key].slice(-10);
    times = [...times.filter(at => playtime - at < WINDOW), playtime].slice(-4);
    const tag = chosen?.tag ?? detectTag(words);
    const L = Math.round((5 + followers * 0.3) * (0.6 + random())) + (match ? 12 : 0);
    const post = add({ w: 'you', k: match?.kind ?? 'calm', x: words, d: world.day, t: world.minutes, L, G, me: 1, g: tag,
      z: showDistrict ? world.district ?? '' : '', p: photo >= 0 && photo < PICTURES.length ? photo : 0, h: match?.contract ?? '' });
    react(post);
    if (warn) {
      const fixer = pick(Object.keys(FIXER_CARELESS));
      due.push({ post: post.i, at: t + FIXER_AFTER, fixer });
      post.risk = t + TAKE_DOWN;
    }
    return { ok: true, post, warn };
  }

  // One to five replies over the next minutes. Fixers answer only if followed, or about their own job.
  function react(post) {
    const theirs = PEOPLE.find(p => p.contract && p.contract === post.h)?.id;
    const own = Object.keys(OWN).filter(id => followed.has(id) || id === theirs);
    const writers = [...RESIDENTS.map(r => r.id), ...own].sort(() => random() - 0.5);
    if (theirs) writers.unshift(...writers.splice(writers.indexOf(theirs), 1));
    const slots = [[6, 15], [25, 60], [70, 150], [160, 260], [280, 400]];
    const count = 1 + Math.floor(random() * slots.length);
    const used = new Set();
    for (let i = 0; i < count; i++) {
      const who = writers[i];
      // Nobody says what the one above just said.
      const tones = OWN[who] ? [OWN[who]] : TONES.map(tone => (REPLIES[post.g] ?? REPLIES.none)[tone]);
      const banks = tones.map(bank => bank.filter(line => !used.has(line))).filter(bank => bank.length);
      const x = pick(banks.length ? pick(banks) : REPLIES.none.kind);
      used.add(x);
      due.push({ post: post.i, who, x, at: t + slots[i][0] + random() * (slots[i][1] - slots[i][0]), say: i === 1 ? 1 : 0 });
    }
    due = due.slice(-DUE_CAP);
  }

  function addReply(post, who, x, source = 'c') {
    if (post.r.length >= REPLY_CAP) return null;
    const entry = { w: who, x, s: source, m: who === 'you' ? 1 : 0 };
    post.r.push(entry);
    trim();
    changed();
    return entry;
  }

  /** Your answer under a post. One person answers you once, and it ends there. */
  function reply(id, text) {
    const post = byId(id);
    if (!post || post.r.some(r => r.m)) return { ok: false, reason: '' };
    const words = shortText(sanitizePlayerText(text).replace(/\b(https?:\/\/|www\.)\S+/gi, ''), MAX_TEXT);
    if (!words.trim()) return { ok: false, reason: 'Write something first.' };
    if (isUnsafe(words)) return { ok: false, reason: 'Not this one. Try other words.' };
    const to = post.me ? post.r.at(-1)?.w : post.w;
    if (!addReply(post, 'you', words)) return { ok: false, reason: 'This one is full.' };
    post.o = 1;
    if (to) due.push({ post: id, who: to, x: pick(BACK), at: t + 5 + random() * 12, say: 0 });
    return { ok: true };
  }

  function like(id) {
    const post = byId(id);
    if (!post || post.me) return false;
    post.lk = post.lk ? 0 : 1;
    changed();
    return true;
  }

  function follow(who) {
    if (!accountById(who)) return false;
    if (followed.has(who)) followed.delete(who);
    else {
      followed.add(who);
      // Only the first time ever counts, so following and unfollowing earns nothing.
      if (!ever.has(who)) { ever.add(who); gain(1); }
    }
    changed();
    return followed.has(who);
  }

  function remove(id) {
    const post = byId(id);
    if (!post?.me) return false;
    posts.splice(posts.indexOf(post), 1);
    due = due.filter(d => d.post !== id || d.fixer);
    if (post.P) gain(-post.P);
    changed();
    return true;
  }

  // The careless post was left up: the search starts over, if that cannot add a star.
  function noticed(post, world) {
    delete post.risk;
    if (!world.stars || world.strict || chaseUsed || !world.wanted) return;
    const now = world.wanted.heat;
    if (starsForHeat(now + 1) !== starsForHeat(now)) return;
    chaseUsed = true;
    world.wanted.addHeat(1, 'post');
    gain(-10);
    add({ w: 'citywire', k: 'chase', x: WIRE.careless, L: 20 + Math.floor(random() * 40), g: 'police' });
    unseen++;
    world.toast?.('Your post was noticed. The search starts again.');
  }

  function tick(now, world = {}) {
    t = now;
    if (world.wanted && !world.wanted.stars) chaseUsed = false;
    if (pending && t - lastCity >= CITY_GAP) {
      cityPost({ ...pending, day: world.day, minute: world.minutes });
      pending = null;
      lastCity = t;
    } else if (!pending && t - lastCity >= CALM_AFTER) {
      cityPost({ kind: 'calm', facts: { district: world.district }, day: world.day, minute: world.minutes });
      lastCity = t;
    }
    for (const post of posts) {
      if (post.risk && t >= post.risk) noticed(post, world);
      if (post.G && post.P < post.G) {
        const owed = Math.floor(post.G * curve(t - post.c)) - post.P;
        if (owed > 0) { post.P += owed; gain(owed); }
      }
    }
    for (const item of due.filter(d => d.at <= t)) {
      due.splice(due.indexOf(item), 1);
      if (item.fixer) { onReply({ from: item.fixer, text: FIXER_CARELESS[item.fixer] }); changed(); continue; }
      const post = byId(item.post);
      const entry = post && addReply(post, item.who, item.x);
      if (!entry) continue;
      unseen++;
      // Once per post one of the answers may be said in the writer's own words.
      if (item.say && !post.o && !OWN[item.who]) {
        reword(item.x.replace(/@\w+/g, 'neighbor'), accountById(item.who), [], (text, source) => {
          if (post.o || !post.r.includes(entry)) return;
          entry.x = text; entry.s = source; changed();
        });
      }
    }
  }

  function trends() {
    const count = new Map();
    const add = (tag, n) => tag && count.set(tag, (count.get(tag) ?? 0) + n);
    for (const post of posts) {
      if (t - post.c >= WINDOW) continue;
      if (post.h && post.k === 'contract') add(CONTRACT_TREND[post.h], 4);
      else add(KIND_TREND[post.k] ?? TREND[post.g], 1);
    }
    const top = [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([tag]) => tag).slice(0, 3);
    return [...new Set([...top, ...FILLERS])].slice(0, 3);
  }
  const hasTrend = (post, tag) => CONTRACT_TREND[post.h] === tag || (KIND_TREND[post.k] ?? TREND[post.g]) === tag || post.x.includes(tag);

  return {
    tick, event, cityPost, compose, reply, like, follow, remove, ready, careless, trends, abort,
    /** A contract is worth followers without a post; a gold medal a few. */
    earn: gain,
    open(id) { const post = byId(id); if (post && !post.o) { post.o = 1; changed(); } return post ?? null; },
    post: byId,
    posts(filter = 'city') {
      if (filter === 'city') return [...posts];
      if (filter === 'following') return posts.filter(p => followed.has(p.w));
      if (filter === 'mine') return posts.filter(p => p.me);
      if (filter.startsWith('#')) return posts.filter(p => hasTrend(p, filter));
      return posts.filter(p => p.w === filter);
    },
    likes: post => Math.round(post.L * curve(t - post.c)) + (post.lk ? 1 : 0),
    age: post => Math.max(0, t - post.c),
    riskLeft: post => (post.risk ? Math.max(0, Math.ceil(post.risk - t)) : 0),
    follows: who => followed.has(who),
    get answers() { return ANSWER_READY; },
    get followers() { return followers; },
    get best() { return best; },
    goal() {
      const next = WALLPAPERS.filter(w => w.followers > best).sort((a, b) => a.followers - b.followers)[0];
      const last = Math.max(0, ...WALLPAPERS.filter(w => w.followers <= best).map(w => w.followers));
      return next ? { name: next.name, need: next.followers - followers, part: Math.max(0, Math.min(1, (followers - last) / (next.followers - last))) } : null;
    },
    unread: () => unseen,
    markSeen() { if (unseen) { unseen = 0; changed(); } },
    get revision() { return revision; },

    serialize() {
      return {
        fol: followers, best, follow: [...followed], ever: [...ever],
        posts: posts.map(({ risk, ...p }) => ({ ...p, r: p.r.map(r => ({ ...r })) })),
        due: due.filter(d => !d.fixer).map(d => ({ ...d })), hist: [...hist], times: [...times], mine: lastMine, city: lastCity,
      };
    },
    // Every field is checked; a broken part is dropped alone. A careless post left up stays up.
    restore(data, time = 0) {
      reset();
      t = time;
      const num = (v, min = 0, max = 1e9, or = min) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : or);
      const list = value => (Array.isArray(value) ? value : []);
      followers = num(data?.fol, START, 1e6);
      best = Math.max(followers, num(data?.best, START, 1e6));
      for (const id of list(data?.follow)) if (accountById(id)) followed.add(id);
      for (const id of list(data?.ever)) if (accountById(id)) ever.add(id);
      hist = list(data?.hist).filter(Number.isInteger).slice(-10);
      times = list(data?.times).filter(Number.isFinite).slice(-4);
      lastMine = num(data?.mine, -AGAIN, t, -AGAIN);
      lastCity = num(data?.city, -CITY_GAP, t, t);
      const known = who => who === 'you' || Boolean(accountById(who));
      for (const p of list(data?.posts).slice(0, KEPT)) {
        // A poem keeps its two lines.
        const x = typeof p?.x === 'string' ? p.x.split('\n').slice(0, 2).map(line => shortText(line, MAX_TEXT + 20)).join('\n').trim() : '';
        if (!x || !known(p.w) || !Number.isInteger(p.i) || byId(p.i)) continue;
        const G = num(p.G, 0, 40);
        posts.push({ i: p.i, w: p.w, k: p.k in CITY || p.k === 'calm' ? p.k : 'calm', x,
          d: num(p.d, 1, 1e6, 1), t: num(p.t, 0, 1439), c: num(p.c, -1e9, t, t), L: num(p.L, 0, 1e5), G, P: num(p.P, 0, G),
          me: p.w === 'you' ? 1 : 0, s: ['n', 'l'].includes(p.s) ? p.s : 'c', g: typeof p.g === 'string' ? p.g.slice(0, 12) : 'none',
          z: shortText(p.z, 24), p: num(p.p, 0, PICTURES.length - 1) | 0, lk: p.lk ? 1 : 0, o: p.o ? 1 : 0,
          h: typeof p.h === 'string' ? p.h.slice(0, 24) : '',
          r: list(p.r).slice(0, REPLY_CAP).filter(r => known(r?.w) && shortText(r.x, MAX_TEXT))
            .map(r => ({ w: r.w, x: shortText(r.x, MAX_TEXT), s: ['n', 'l'].includes(r.s) ? r.s : 'c', m: r.w === 'you' ? 1 : 0 })) });
      }
      ids = 1 + Math.max(0, ...posts.map(p => p.i));
      for (const d of list(data?.due).slice(0, DUE_CAP)) {
        const x = shortText(d?.x, MAX_TEXT);
        if (x && known(d.who) && byId(d.post)) due.push({ post: d.post, who: d.who, x, at: num(d.at, 0, t + 600), say: d.say ? 1 : 0 });
      }
      trim();
      changed();
    },
    /** A new feed is not an empty room: two neighbours have already said something. */
    seed(day = 1, minute = 1320) {
      cityPost({ kind: 'calm', facts: {}, day, minute: Math.max(0, minute - 14), age: 800 });
      cityPost({ kind: 'calm', facts: {}, day, minute: Math.max(0, minute - 5), age: 300 });
      lastCity = t - CALM_AFTER / 2;
    },
  };
}
