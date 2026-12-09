import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJSON, shortText, GeminiNano, nanoAvailability } from '../js/gemini.js';
import { StoryDirector } from '../js/director.js';
import { createHeistSystem, HEISTS } from '../js/heists.js';

test('extractJSON handles fenced, wrapped and malformed output', () => {
  assert.deepEqual(extractJSON('```json\n{"line":"ok"}\n```'), { line: 'ok' });
  assert.deepEqual(extractJSON('Here you go: {"headline":"News","body":"Text"}.'), { headline: 'News', body: 'Text' });
  assert.equal(extractJSON('not json'), null);
  assert.equal(extractJSON(''), null);
  assert.equal(extractJSON(null), null);
});

test('shortText strips HTML and caps length', () => {
  assert.equal(shortText('<img src=x onerror=alert(1)> Hello\nworld', 40), 'Hello world');
  assert.equal(shortText('abcdef', 4), 'abc…');
  assert.equal(shortText(undefined, 10, 'fallback'), 'fallback');
});

test('nano availability supports modern and legacy APIs and never throws', async () => {
  assert.equal(await nanoAvailability({ LanguageModel: { availability: async () => 'available' } }), 'available');
  assert.equal(await nanoAvailability({ ai: { languageModel: { capabilities: async () => ({ available: 'after-download' }) } } }), 'downloadable');
  assert.equal(await nanoAvailability({ LanguageModel: { availability: async () => { throw new Error('no'); } } }), 'unavailable');
  assert.equal(await nanoAvailability({}), 'unavailable');
});

test('Nano does not auto-download; enable creates a session and reports status', async () => {
  const old = globalThis.LanguageModel;
  globalThis.LanguageModel = {
    availability: async () => 'downloadable',
    create: async opts => ({ prompt: async () => '{"line":"AI line"}', destroy() {} }),
  };
  try {
    const statuses = [];
    const nano = new GeminiNano({ onStatus: s => statuses.push(s) });
    assert.equal(await nano.init(), false);
    assert.equal(nano.status().mode, 'downloadable');
    assert.equal(await nano.enable(), true);
    assert.equal(nano.status().ready, true);
    assert.equal(statuses.at(-1).message, 'Gemini Nano · on-device story director');
  } finally { if (old) globalThis.LanguageModel = old; else delete globalThis.LanguageModel; }
});

test('director validates AI fields and uses script when Nano is absent', async () => {
  const state = { money: 500, health: 100, day: 2, minutes: 600, rep: { trust: 1, prestige: 0, notoriety: 0, influence: 0, community: 0 } };
  const heists = createHeistSystem();
  const nano = new GeminiNano();
  const d = new StoryDirector({ nano, getState: () => state, getHeists: () => heists });
  const result = await d.dialogue({ name: 'Mara Chen', district: 'Neon Strip' }, 'Mara has a job.');
  assert.equal(result.source, 'scripted');
  assert.equal(result.line, 'Mara has a job.');
  nano.session = { prompt: async () => JSON.stringify({ line: '<script>alert(1)</script>Neon job.', tag: 'Mara' }) };
  nano.mode = 'ready';
  const ai = await d.dialogue({ name: 'Mara Chen', district: 'Neon Strip' }, 'Mara has a job.');
  assert.equal(ai.source, 'nano');
  assert.equal(ai.line, 'Neon job.');
  const news = await d.generate('news');
  assert.equal(news.source, 'nano');
  assert.ok(news.headline.length <= 70);
  assert.ok(news.body.length <= 260);
  assert.ok(news.tag.length <= 32);
});
