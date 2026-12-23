// Story director: turns game state into short news, dialogue and heist hooks.
// Every generated field is validated and rendered as text, never HTML.
import { shortText } from './gemini.js';
import { hasAmount, isInjection, isInWorldText } from './ai/story-guard.js';
import { HEISTS } from './heists.js';
export { isInWorldText };

export const FALLBACK_NEWS = [
  { headline: 'Neon Strip curfew debate', body: 'Club owners and residents are arguing over a proposed midnight curfew. Mara Chen has not commented.' },
  { headline: 'Harbor manifest discrepancy', body: 'A shipping clerk found two versions of the same manifest. Both are stamped by the same office.' },
  { headline: 'Community mural restored', body: 'Luna Reyes and Eastside volunteers repainted the market wall after another night of vandalism.' },
  { headline: 'Heights security contract', body: 'A private security firm won a no-bid contract covering three mansion blocks and the service roads.' },
  { headline: 'Pirate signal on dead band', body: 'Listeners reported a ninety-second broadcast reading names, account numbers and dates.' },
  { headline: 'Violet Hour changes hands', body: 'The club’s ownership filing changed twice in one week. The new owner is a holding company.' },
];

function fallbackFor(kind, context) {
  if (kind === 'dialogue') {
    return {
      line: context.baseLine,
      headline: context.npc.name,
      body: context.baseLine,
      tag: context.npc.district,
    };
  }
  if (kind === 'reply') {
    return { line: context.baseResponse, body: context.baseResponse, headline: context.npc.name, tag: context.npc.district };
  }
  if (kind === 'heist') {
    return {
      headline: context.heist.title,
      body: context.heist.brief,
      line: context.heist.brief,
      tag: context.heist.fixer + ' · ' + context.heist.district,
    };
  }
  const item = FALLBACK_NEWS[Math.floor(Math.random() * FALLBACK_NEWS.length)];
  return { ...item, line: item.body, tag: 'Neon City Wire' };
}

// A save can be edited by hand: restored memory passes the same checks as new entries.
export const restoreMemory = saved => (Array.isArray(saved) ? saved : [])
  .filter(m => typeof m?.type === 'string' && typeof m.text === 'string' && !isInjection(m.text))
  .slice(0, 8)
  .map(m => ({ day: Number.isFinite(m.day) ? m.day : 1, type: shortText(m.type, 20), text: shortText(m.text, 140) }));

// Text shown when a contract is accepted: the generated (or scripted) briefing, never discarded.
export function heistBriefText(heist, result) {
  const body = shortText(result && (result.body || result.line), 260, '') || heist.brief;
  return shortText(heist.fixer + ': ' + body, 300);
}

const VOICES = {
  'Mara Chen': 'a nightclub owner: poised, strategic, a little dangerous',
  'Patch': 'a gruff harbor mechanic: blunt, honest, few words',
  'Dex Holloway': 'an information broker: smooth, wry, always weighing the angle',
  'Victor Sato': 'a corporate executive: cold, precise, principled',
  'Luna Reyes': 'a street artist and organiser: warm, direct, protective of her neighbours',
};

// The whole briefing request. The scripted brief is the only source of facts, so the model is
// never asked to keep a premise it was not given.
export function heistPrompt(heist, { attempt = 1, checkpoint = 0 } = {}) {
  const steps = (heist.stages || []).map((stage, i) => `${i + 1}. ${stage.title}`).join('\n');
  return [
    `You are ${heist.fixer}, ${VOICES[heist.fixer] || 'a Neon City fixer'}. Brief your new hire on "${heist.title}" in ${heist.district}.`,
    `Facts, and the only facts: ${JSON.stringify(heist.brief)}`,
    steps && `Steps, in order:\n${steps}`,
    'The getaway needs a car, and the handover needs the police off their back.',
    checkpoint > 0 ? 'They have the goods already and are resuming at the getaway; acknowledge it briefly.'
      : attempt > 1 ? 'This is another try after the last one went wrong; acknowledge it briefly.' : '',
    'Write two sentences, first person, at most 35 words, no amounts, no names or places beyond those given.',
    'Return only JSON: {"body":"..."}',
  ].filter(Boolean).join('\n');
}

// A briefing may not quote money, or bring in another fixer or another district. Fixer names are
// case-sensitive ("patch the cameras" is fine); districts match by full name only.
export function isFaithfulBrief(heist, text) {
  if (!isInWorldText(text) || hasAmount(text)) return false;
  const given = [heist.fixer, heist.district, heist.title, heist.brief, ...(heist.stages || []).map(stage => stage.title)].join(' ');
  const foreign = (name, flags) => { const re = new RegExp(`\\b${name}\\b`, flags); return re.test(text) && !re.test(given); };
  return !HEISTS.some(other => (other.fixer !== heist.fixer && foreign(other.fixer.split(' ')[0], '')) || foreign(other.district, 'i'));
}

export class StoryDirector {
  constructor({ nano, getState, getHeists, onNews = () => {} }) {
    this.nano = nano;
    this.getState = getState;
    this.getHeists = getHeists;
    this.onNews = onNews;
    this.memory = [];
    this.newsFeed = [];
    this.pending = false;
    this.lastNewsAt = 0;
    this.said = new Map(); // ai-talk: NPC name -> the player's last 3 typed lines
    this.lastSayEventAt = 0;
  }

  // ai-talk: remembers what the player typed to an NPC. The last 3 lines per NPC are kept for
  // callbacks. Only a meaningful line becomes a memory event (not small talk or injection
  // attempts, at most one per 3 s, no repeats), so typing cannot flood the event log.
  hear(npcName, text, { intent = 'small_talk', injection = false } = {}) {
    const line = shortText(text, 80);
    if (!line) return;
    const list = this.said.get(npcName) || [];
    list.push(line);
    this.said.set(npcName, list.slice(-3));
    const now = Date.now();
    if (injection || intent === 'small_talk' || now - this.lastSayEventAt < 3000) return;
    if (this.memory.some(m => m.type === 'say' && m.text === `${npcName} heard: ${line}`)) return;
    this.lastSayEventAt = now;
    this.remember('say', `${npcName} heard: ${line}`);
  }

  remember(type, text) {
    this.memory.unshift({ day: this.getState().day, type, text: shortText(text, 140) });
    this.memory = this.memory.slice(0, 12);
  }

  // What the player typed never reaches a director prompt as fact ('say' events are left out),
  // and entries restored from a save are checked like new ones.
  recentEvents() {
    return this.memory.filter(m => typeof m?.type === 'string' && m.type !== 'say' && !isInjection(m.text))
      .slice(0, 5).map(m => shortText(m.text, 140)).filter(Boolean);
  }

  contextText() {
    const s = this.getState();
    const h = this.getHeists ? this.getHeists() : null;
    const active = h && h.active();
    return [
      `Day ${s.day}, ${String(Math.floor(s.minutes / 60) % 24).padStart(2, '0')}:${String(s.minutes % 60).padStart(2, '0')}.`,
      `Money $${s.money}; health ${Math.round(s.health)}; heat ${h ? Math.round(h.heat) : 0}.`,
      `Reputation ${Object.entries(s.rep).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
      active ? `Active heist: ${active.title}, objective ${h.stage() ? h.stage().title : 'complete'}.` : 'No active heist.',
      `Recent events: ${this.recentEvents().join(' | ') || 'none'}.`,
    ].join('\n');
  }

  async generate(kind, context = {}) {
    const fallback = fallbackFor(kind, context);
    // Only heist and contract triggers are passed on; other reasons talk about the player.
    const reason = /heist|contract/i.test(context.reason || '') && isInWorldText(context.reason) ? shortText(context.reason, 80) : '';
    const limit = 'Calm and concrete, at most 35 words. Use only the facts given; no amounts, no rewards, no new names or places.';
    const prompts = {
      dialogue: () => `${this.contextText()}\nWrite one line spoken by ${context.npc.name}, ${context.npc.personality}. Say the same thing as this line, first person: ${JSON.stringify(context.baseLine)}\n${limit}\nReturn only JSON: {"line":"..."}`,
      reply: () => `${this.contextText()}\nWrite ${context.npc.name}'s reply, first person, to ${JSON.stringify(context.choiceText)}. It must mean the same as: ${JSON.stringify(context.baseResponse)}\n${limit}\nReturn only JSON: {"line":"..."}`,
      heist: () => heistPrompt(context.heist, context),
      news: () => [
        this.contextText(),
        reason && `Lead with this: ${reason}.`,
        'Write one city wire item about what people in Neon City would notice. Third person, two sentences at most, calm, at most 35 words. No amounts, no invented names, never mention money or health.',
        'Limits: headline 70 characters, body 260 characters, tag 32 characters.',
        'Return only JSON: {"headline":"...","body":"...","tag":"..."}',
      ].filter(Boolean).join('\n'),
    };
    const prompt = (prompts[kind] || prompts.news)();
    // Request only what is shown: a brief's headline and tag are never displayed.
    const usedFields = kind === 'heist' ? ['body'] : kind === 'dialogue' || kind === 'reply' ? ['line'] : ['headline', 'body', 'tag'];
    const raw = await this.nano.generateJSON(prompt, fallback, { fields: usedFields });
    const text = kind === 'heist' ? raw.body || raw.line : null;
    const has = value => typeof value === 'string' && value.trim();
    // A tag is judged on its own below, so a bad one never throws away a good item.
    const accepted = raw.source === 'nano' && (kind === 'heist'
      ? Boolean(has(text)) && isFaithfulBrief(context.heist, text)
      : usedFields.some(key => has(raw[key])) && usedFields.every(key => key === 'tag' || !has(raw[key]) || isInWorldText(raw[key])));
    const picked = !accepted ? { ...fallback, source: 'scripted' }
      : kind === 'heist' ? { body: text, source: 'nano' }
      : { ...raw, tag: isInWorldText(raw.tag) ? raw.tag : fallback.tag };
    const result = {
      headline: shortText(picked.headline, 70, fallback.headline),
      body: shortText(picked.body || picked.line, 260, fallback.body),
      line: shortText(picked.line || picked.body, 260, fallback.line || fallback.body),
      tag: shortText(picked.tag, 32, fallback.tag),
      source: picked.source === 'nano' ? 'nano' : 'scripted',
    };
    return result;
  }

  // A headline the game already wrote: what the story says happened is not the model's to decide.
  publish({ headline, body, tag, reason = 'story', source = 'scripted' }) {
    const entry = { headline, body, tag, reason, source, day: this.getState().day };
    this.newsFeed.unshift(entry);
    this.newsFeed = this.newsFeed.slice(0, 6);
    this.lastNewsAt = Date.now();
    this.onNews(entry);
    return entry;
  }

  // pushNews(): fire-and-forget headline; news(): the async generator it wraps.
  pushNews(reason, opts = {}) { this.news(reason, opts).catch(() => {}); return null; }
  async news(reason = 'city update', { force = false } = {}) {
    if (this.pending && !force) return null;
    if (!force && Date.now() - this.lastNewsAt < 12000) return null;
    this.pending = true;
    try {
      const item = await this.generate('news', { reason });
      const entry = { ...item, day: this.getState().day, reason };
      this.newsFeed.unshift(entry);
      this.newsFeed = this.newsFeed.slice(0, 6);
      this.lastNewsAt = Date.now();
      this.onNews(entry);
      return entry;
    } finally {
      this.pending = false;
    }
  }

  async dialogue(npc, baseLine) {
    return this.generate('dialogue', { npc, baseLine });
  }

  async reply(npc, choiceText, baseResponse) {
    return this.generate('reply', { npc, choiceText, baseResponse });
  }

  async heistHook(heist, { attempt, checkpoint } = {}) {
    const progress = this.getHeists?.()?.get?.(heist.id);
    return this.generate('heist', { heist, attempt: attempt ?? progress?.attempt, checkpoint: checkpoint ?? progress?.checkpoint });
  }
}