// Story director: turns game state into short news, dialogue and heist hooks.
// Every generated field is validated and rendered as text, never HTML.
import { shortText } from './gemini.js';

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

// Text shown when a contract is accepted: the generated (or scripted) briefing, never discarded.
export function heistBriefText(heist, result) {
  const body = shortText(result && (result.body || result.line), 260, '') || heist.brief;
  return shortText(heist.fixer + ': ' + body, 300);
}

// Small local models sometimes narrate the prompt or the game rules instead of writing in-world
// copy. Reject those outputs so the curated scripted line wins.
const META_RE = /\b(the player|player|game state|in this game|open[- ]world|as an ai|language model|system prompt|this prompt|game mechanics|the user|json|headline)\b|\b(i'm sorry|i cannot|i can't)\b|<\/?think>/i;
export function isInWorldText(value) {
  return typeof value === 'string' && !META_RE.test(value);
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

  contextText() {
    const s = this.getState();
    const h = this.getHeists ? this.getHeists() : null;
    const active = h && h.active();
    return [
      `Day ${s.day}, ${String(Math.floor(s.minutes / 60) % 24).padStart(2, '0')}:${String(s.minutes % 60).padStart(2, '0')}.`,
      `Money $${s.money}; health ${Math.round(s.health)}; heat ${h ? Math.round(h.heat) : 0}.`,
      `Reputation ${Object.entries(s.rep).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
      active ? `Active heist: ${active.title}, objective ${h.stage() ? h.stage().title : 'complete'}.` : 'No active heist.',
      `Recent events: ${this.memory.slice(0, 5).map(m => m.text).join(' | ') || 'none'}.`,
    ].join('\n');
  }

  async generate(kind, context = {}) {
    const fallback = fallbackFor(kind, context);
    const prompts = {
      dialogue: () => `Write one line of dialogue for ${context.npc.name}, ${context.npc.personality}. Base line: "${context.baseLine}". Keep the same intent. Return {"line":"...","tag":"..."}`,
      reply: () => `Write ${context.npc.name}'s reply to "${context.choiceText}". Base reply: "${context.baseResponse}". Keep the same gameplay meaning. Return {"line":"...","tag":"..."}`,
      heist: () => `Write a 45-word fixer briefing for the heist "${context.heist.title}" in ${context.heist.district}. Keep the title and premise. Return {"headline":"...","body":"...","tag":"..."}`,
      news: () => 'Write one 35-word city news item that reacts to the current state and recent events. Return {"headline":"...","body":"...","tag":"..."}',
    };
    const makePrompt = prompts[kind] || prompts.news;
    const ask = makePrompt();
    const prompt = `${this.contextText()}\n${ask}\nLimits: headline 70 characters, body 260 characters, tag 32 characters.`;
    const usedFields = kind === 'news' || kind === 'heist' ? ['headline', 'body', 'tag'] : ['line', 'tag'];
    const raw = await this.nano.generateJSON(prompt, fallback, { fields: usedFields });
    const fields = usedFields.map(key => raw[key]).filter(value => typeof value === 'string' && value.trim());
    const accepted = raw.source === 'nano' && fields.length > 0 && fields.every(isInWorldText);
    const picked = accepted ? raw : { ...fallback, source: 'scripted' };
    const result = {
      headline: shortText(picked.headline, 70, fallback.headline),
      body: shortText(picked.body || picked.line, 260, fallback.body),
      line: shortText(picked.line || picked.body, 260, fallback.line || fallback.body),
      tag: shortText(picked.tag, 32, fallback.tag),
      source: picked.source === 'nano' ? 'nano' : 'scripted',
    };
    return result;
  }

  // pushNews(): fire-and-forget headline; news(): the async generator it wraps.
  pushNews(reason, opts = {}) { this.news(reason, opts).catch(() => {}); return null; }
  async news(reason = 'city update', { force = false } = {}) {
    if (this.pending && !force) return null;
    if (!force && Date.now() - this.lastNewsAt < 12000) return null;
    this.pending = true;
    try {
      const item = await this.generate('news');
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

  async heistHook(heist) {
    return this.generate('heist', { heist });
  }
}