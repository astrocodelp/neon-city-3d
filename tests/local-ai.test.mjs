import test from 'node:test';
import assert from 'node:assert/strict';
import {
  textOf,
  splitMessages,
  isTrustedLocalAIOrigin,
  resolveLocalAIConfig,
  LocalModelRuntime,
  createLocalLanguageModelClass,
} from '../desktop/local-ai-core.cjs';

const MODEL = '/models/gemma-4-E2B_q4_0-it.gguf';

test('local AI config finds bundled models and respects explicit paths and disable flag', () => {
  const files = new Set([MODEL, '/resources/models/gemma-4-E2B_q4_0-it.gguf', '/custom/model.gguf']);
  const exists = file => files.has(file);
  const discovered = resolveLocalAIConfig({ env: {}, resourcesPath: '/resources', appPath: '/app', exists });
  assert.equal(discovered.enabled, true);
  assert.equal(discovered.modelPath, '/resources/models/gemma-4-E2B_q4_0-it.gguf');
  assert.equal(discovered.source, 'resources');
  assert.equal(discovered.modelName, 'Gemma 4 E2B');

  const explicit = resolveLocalAIConfig({ env: { NEON_LOCAL_AI_MODEL: '/custom/model.gguf' }, resourcesPath: '/resources', exists });
  assert.equal(explicit.modelPath, '/custom/model.gguf');
  assert.equal(explicit.source, 'environment');
  assert.equal(explicit.enabled, true);

  const dlc = resolveLocalAIConfig({ env: {}, dlcPath: '/game/models', exists: file => file === '/game/models/gemma-4-E2B_q4_0-it.gguf' });
  assert.equal(dlc.enabled, true);
  assert.equal(dlc.source, 'dlc');
  assert.equal(dlc.modelPath, '/game/models/gemma-4-E2B_q4_0-it.gguf');

  const missing = resolveLocalAIConfig({ env: { NEON_LOCAL_AI_MODEL: '/missing.gguf' }, resourcesPath: '/resources', dlcPath: '/game/models', exists });
  assert.equal(missing.enabled, false);
  assert.equal(missing.modelPath, '');
  assert.equal(missing.requested, '/missing.gguf');

  const disabled = resolveLocalAIConfig({ env: { NEON_NO_LOCAL_AI: '1' }, resourcesPath: '/resources', exists });
  assert.equal(disabled.enabled, false);
  const tuned = resolveLocalAIConfig({ env: { NEON_LOCAL_AI_CONTEXT: '999999', NEON_LOCAL_AI_MAX_TOKENS: '2', NEON_LOCAL_AI_TIMEOUT_MS: '999999' }, resourcesPath: '/resources', exists });
  assert.equal(tuned.contextSize, 32768);
  assert.equal(tuned.maxTokens, 32);
  assert.equal(tuned.timeoutMs, 120000);
});

test('message conversion handles Electron value content and system prompts', () => {
  assert.equal(textOf([{ type: 'text', value: 'hello ' }, { type: 'text', value: 'world' }]), 'hello world');
  assert.equal(textOf({ text: 'legacy' }), 'legacy');
  const { system, prompt } = splitMessages([
    { role: 'user', content: [{ type: 'text', value: 'Write a line.' }] },
  ], [
    { role: 'system', content: [{ type: 'text', value: 'Return JSON only.' }] },
  ]);
  assert.equal(system, 'Return JSON only.');
  assert.equal(prompt, 'Write a line.');
  assert.equal(splitMessages('plain string').prompt, 'plain string');
});

test('only the local file origin can use the local AI handler', () => {
  assert.equal(isTrustedLocalAIOrigin('file://'), true);
  assert.equal(isTrustedLocalAIOrigin('file:///'), true);
  assert.equal(isTrustedLocalAIOrigin('https://example.com'), false);
  assert.equal(isTrustedLocalAIOrigin('null'), false);
  assert.equal(isTrustedLocalAIOrigin(''), false);
});

function fakeRuntime({ modelExists = true } = {}) {
  const calls = { prompts: [], sessions: [], grammars: [] };
  class FakeSession {
    constructor(options) {
      this.options = options;
      calls.sessions.push(options);
    }
    async prompt(prompt, options) {
      calls.prompts.push({ prompt, options });
      return options.grammar ? '{"line":"constrained"}' : 'free text';
    }
    dispose() { this.disposed = true; }
  }
  class FakeContext {
    getSequence() { return { dispose() {} }; }
    dispose() { this.disposed = true; }
  }
  const fakeModel = {
    async createContext(options) { calls.context = options; return new FakeContext(); },
    async dispose() {},
  };
  const fakeLib = {
    async getLlama() {
      return {
        async loadModel({ modelPath }) { calls.modelPath = modelPath; return fakeModel; },
        async createGrammarForJsonSchema(schema) { calls.grammars.push(schema); return { schema }; },
      };
    },
    LlamaChatSession: FakeSession,
    Gemma4ChatWrapper: class { constructor(options) { this.options = options; } },
  };
  const runtime = new LocalModelRuntime({
    modelPath: MODEL,
    loadRuntime: async () => fakeLib,
    contextSize: 2048,
    maxTokens: 77,
    exists: () => modelExists,
  });
  return { runtime, calls };
}

test('local language model loads lazily, passes system prompt and grammar, and cleans up', async () => {
  const { runtime, calls } = fakeRuntime();
  class Base {
    constructor(state) { this.contextUsage = state.contextUsage; this.contextWindow = state.contextWindow; }
  }
  const Local = createLocalLanguageModelClass({ LanguageModelUtility: Base, runtime, logger: { warn() {} } });
  assert.equal(await Local.availability(), 'available');
  const model = await Local.create({ initialPrompts: [{ role: 'system', content: [{ type: 'text', value: 'Be concise.' }] }] });
  assert.equal(model.contextWindow, 2048);
  assert.equal(calls.modelPath, MODEL);
  assert.equal(calls.sessions[0].systemPrompt, 'Be concise.');
  assert.deepEqual(calls.sessions[0].chatWrapper.options, { reasoning: false });

  const schema = { type: 'object', properties: { line: { type: 'string' } }, required: ['line'] };
  const answer = await model.prompt([{ role: 'user', content: [{ type: 'text', value: 'Write a line.' }] }], { responseConstraint: schema });
  assert.equal(answer, '{"line":"constrained"}');
  assert.equal(calls.prompts[0].prompt, 'Write a line.');
  assert.equal(calls.prompts[0].options.maxTokens, 77);
  assert.deepEqual(calls.grammars, [schema]);
  assert.deepEqual(calls.prompts[0].options.grammar, { schema });

  const clone = await model.clone();
  assert.equal(clone.contextWindow, 2048);
  model.destroy();
  clone.destroy();
  assert.equal(runtime.sessions.size, 0);
});

test('local language model reports unavailable when the model file is absent', async () => {
  const { runtime } = fakeRuntime({ modelExists: false });
  class Base { constructor(state) { Object.assign(this, state); } }
  const Local = createLocalLanguageModelClass({ LanguageModelUtility: Base, runtime });
  assert.equal(await Local.availability(), 'unavailable');
});

test('local prompts abort at the configured timeout', async () => {
  const fakeLib = {
    async getLlama() {
      return {
        async loadModel() { return { async createContext() { return { getSequence: () => ({}), dispose() {} }; } }; },
      };
    },
    LlamaChatSession: class {
      prompt(_prompt, { signal }) {
        return new Promise((_resolve, reject) => {
          if (signal.aborted) reject(signal.reason);
          else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      }
      dispose() {}
    },
    Gemma4ChatWrapper: class {},
  };
  const runtime = new LocalModelRuntime({
    modelPath: MODEL,
    loadRuntime: async () => fakeLib,
    timeoutMs: 5,
    exists: () => true,
  });
  const record = await runtime.createSession();
  await assert.rejects(runtime.prompt(record, 'slow prompt'), /timed out/);
  runtime.dispose(record);
});