import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJSON, shortText, schemaFromFallback, GeminiNano, nanoAvailability, unavailableReason, localAIInfo, LANG_OPTIONS } from '../js/gemini.js';
import { StoryDirector } from '../js/director.js';
import { createHeistSystem, HEISTS } from '../js/heists.js';
import { sourceLabel } from '../js/story.js';
import { aiChip } from '../js/ai/npc-talk.js';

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
  assert.equal(await nanoAvailability({ LanguageModel: { availability: async () => { throw new Error('no'); } } }), 'downloadable'); // API present but unsure: let the player try Enable
  assert.equal(await nanoAvailability({}), 'unavailable');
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
    assert.equal(statuses.at(-1).message, 'Gemini Nano: ready, writing the story on this device');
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

test('availability passes English language options and maps old values', async () => {
  let seen = null;
  assert.equal(await nanoAvailability({ LanguageModel: { availability: async o => { seen = o; return 'downloading'; } } }), 'downloading');
  assert.deepEqual(seen, LANG_OPTIONS);
  assert.equal(await nanoAvailability({ LanguageModel: { availability: async () => 'readily' } }), 'available');
});

test('no API gives a visible reason and scripted fallback', async () => {
  const root = { isSecureContext: true, navigator: { userAgent: 'Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36' } };
  const nano = new GeminiNano({ root });
  assert.equal(await nano.init(), false);
  assert.equal(nano.status().mode, 'unavailable');
  assert.match(nano.status().message, /^Gemini Nano: not available, using scripted story/);
  assert.match(nano.status().message, /Chrome 140: the Prompt API is off by default/);
  assert.match(nano.status().message, /#prompt-api-for-gemini-nano/);
  assert.match(nano.status().message, /update to Chrome 148\+/);
  assert.match(unavailableReason({ isSecureContext: false }), /https/);
  assert.match(unavailableReason({ navigator: { userAgent: 'Firefox/130' } }), /no built-in Gemini Nano/);
});

test('desktop local AI is labelled honestly and does not load until the player clicks', async () => {
  let creates = 0;
  const root = {
    neonDesktop: { ai: { local: true, name: 'Gemma 4 E2B' } },
    LanguageModel: {
      availability: async () => 'available',
      create: async () => { creates++; return { prompt: async () => '{"line":"local"}', destroy() {} }; },
    },
  };
  assert.deepEqual(localAIInfo(root), { local: true, name: 'Gemma 4 E2B' });
  const statuses = [];
  const nano = new GeminiNano({ root, onStatus: s => statuses.push(s) });
  assert.equal(nano.status().label, 'Gemma 4 E2B');
  assert.equal(nano.status().local, true);
  assert.equal(await nano.init(), false);
  assert.equal(nano.status().mode, 'available');
  assert.equal(creates, 0, 'multi-GB model is not loaded during boot');
  assert.match(nano.status().message, /Gemma 4 E2B: ready to load/);
  assert.equal(await nano.enable(), true);
  assert.equal(creates, 1);
  assert.equal(nano.status().ready, true);
  assert.match(statuses.at(-1).message, /Gemma 4 E2B: ready/);
  assert.match(sourceLabel(nano.status()), /Gemma 4 E2B may embellish/);
  assert.equal(aiChip({ nanoReady: true, label: nano.status().label }).text, 'AI: Gemma 4 E2B (on-device)');
});

test('local JSON generation passes a schema derived from the fallback', async () => {
  const calls = [];
  const root = {
    neonDesktop: { ai: { local: true, name: 'DeepSeek R1 7B' } },
    LanguageModel: {
      availability: async () => 'available',
      create: async () => ({ prompt: async (_prompt, options) => { calls.push(options); return '{"headline":"Harbor news","body":"A clerk found two manifests.","tag":"Harbor"}'; }, destroy() {} }),
    },
  };
  const nano = new GeminiNano({ root });
  assert.equal(await nano.enable(), true);
  const result = await nano.generateJSON('news', { headline: 'Fallback', body: 'Fallback body', tag: 'Fallback' });
  assert.equal(result.source, 'nano');
  assert.equal(result.headline, 'Harbor news');
  assert.deepEqual(schemaFromFallback({ headline: 'a', body: 'b', tag: 'c', source: 'scripted' }), {
    type: 'object',
    properties: { headline: { type: 'string' }, body: { type: 'string' }, tag: { type: 'string' } },
    required: ['headline', 'body', 'tag'],
    additionalProperties: false,
  });
  assert.equal(calls.at(-1).responseConstraint.type, 'object');
  const partial = schemaFromFallback({ headline: 'a', body: 'b', tag: 'c' }, ['headline', 'tag']);
  assert.deepEqual(Object.keys(partial.properties), ['headline', 'tag']);
  assert.deepEqual(partial.required, ['headline', 'tag']);
});

test('desktop local AI failures do not send players to Chrome flags', async () => {
  const root = { neonDesktop: { ai: { local: true, name: 'Gemma 4 E2B' } }, navigator: { userAgent: 'Electron' } };
  const nano = new GeminiNano({ root });
  assert.equal(await nano.init(), false);
  assert.equal(nano.status().mode, 'unavailable');
  assert.match(nano.status().message, /Gemma 4 E2B/);
  assert.doesNotMatch(nano.status().message, /chrome:\/\/flags/);
  assert.match(unavailableReason(root), /local AI model/);

  const noModel = new GeminiNano({ root: { neonDesktop: { ai: { local: false, dlcAppId: '444' } }, navigator: { userAgent: 'Electron' } } });
  assert.equal(noModel.status().label, 'On-device AI');
  assert.equal(noModel.status().local, true);
  assert.equal(await noModel.init(), false);
  assert.doesNotMatch(noModel.status().message, /Gemini Nano/);
});

test('enable reports download progress, needs a click, and never sends temperature or topK', async () => {
  const calls = [];
  let allow = false;
  const root = {
    LanguageModel: {
      availability: async () => 'downloadable',
      create: async opts => {
        calls.push(opts);
        if (!allow) { const e = new Error('gesture'); e.name = 'NotAllowedError'; throw e; }
        opts.monitor({ addEventListener: (t, fn) => { fn({ loaded: 0.5 }); fn({ loaded: 1 }); } });
        return { prompt: async () => '{}' };
      },
    },
  };
  const statuses = [];
  const nano = new GeminiNano({ root, onStatus: s => statuses.push(s.message) });
  assert.equal(await nano.enable(), false);
  assert.equal(nano.status().mode, 'downloadable');
  assert.match(nano.status().message, /needs a click/);
  allow = true;
  assert.equal(await nano.enable(), true);
  assert.ok(statuses.includes('Gemini Nano: downloading 50%'));
  for (const o of calls) { assert.equal('temperature' in o, false); assert.equal('topK' in o, false); }
  assert.deepEqual(calls.at(-1).expectedOutputs, LANG_OPTIONS.expectedOutputs);
});

test('a local model that has stopped is reported instead of staying ready', async () => {
  const stopped = Object.assign(new Error('gone'), { name: 'InvalidStateError' });
  const root = {
    neonDesktop: { ai: { local: true, name: 'Gemma 4 E2B' } },
    navigator: { userAgent: 'Electron' },
    LanguageModel: { availability: async () => 'available', create: async () => ({ prompt: async () => { throw stopped; }, destroy() {} }) },
  };
  const nano = new GeminiNano({ root });
  await nano.enable();
  assert.equal(nano.mode, 'ready');
  const warn = console.warn;
  console.warn = () => {};
  try { assert.equal((await nano.generateText('hi')).ok, false); } finally { console.warn = warn; }
  assert.equal(nano.mode, 'unavailable');
  assert.match(nano.status().message, /restart the game/);
});
