import test from 'node:test';
import assert from 'node:assert/strict';
import {
  textOf,
  splitMessages,
  modelKind,
  isTrustedLocalAIOrigin,
  resolveLocalAIConfig,
  LocalModelRuntime,
  createLocalLanguageModelClass,
} from '../desktop/local-ai-core.cjs';

const MODEL = '/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf';
const GEMMA_MODEL = '/models/gemma-4-E2B_q4_0-it.gguf';

test('local AI config finds either DLC model and respects explicit paths and disable flag', () => {
  const files = new Set([MODEL, GEMMA_MODEL, '/resources/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf', '/custom/model.gguf']);
  const exists = file => files.has(file);
  const discovered = resolveLocalAIConfig({ env: {}, resourcesPath: '/resources', appPath: '/app', exists });
  assert.equal(discovered.enabled, true);
  assert.equal(discovered.modelPath, '/resources/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf');
  assert.equal(discovered.source, 'resources');
  assert.equal(discovered.modelId, 'deepseek');
  assert.equal(discovered.modelName, 'DeepSeek R1 7B');

  const explicit = resolveLocalAIConfig({ env: { NEON_LOCAL_AI_MODEL: '/custom/model.gguf' }, resourcesPath: '/resources', exists });
  assert.equal(explicit.modelPath, '/custom/model.gguf');
  assert.equal(explicit.source, 'environment');
  assert.equal(explicit.enabled, true);
  assert.equal(explicit.modelId, '');

  const dlc = resolveLocalAIConfig({ env: {}, dlcPath: '/game/models', exists: file => file === '/game/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf' });
  assert.equal(dlc.enabled, true);
  assert.equal(dlc.source, 'dlc');
  assert.equal(dlc.modelId, 'deepseek');
  assert.equal(dlc.modelPath, '/game/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf');

  const gemmaDlc = resolveLocalAIConfig({ env: {}, dlcPath: '/game/models', exists: file => file === '/game/models/gemma-4-E2B_q4_0-it.gguf' });
  assert.equal(gemmaDlc.enabled, true);
  assert.equal(gemmaDlc.source, 'dlc');
  assert.equal(gemmaDlc.modelId, 'gemma');
  assert.equal(gemmaDlc.modelName, 'Gemma 4 E2B');

  const both = resolveLocalAIConfig({ env: {}, dlcPath: '/game/models', exists: file => file === '/game/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf' || file === '/game/models/gemma-4-E2B_q4_0-it.gguf' });
  assert.equal(both.modelId, 'deepseek', 'DeepSeek is preferred when both DLC models are installed');
  const preferGemma = resolveLocalAIConfig({ env: { NEON_LOCAL_AI_PREFER: 'gemma' }, dlcPath: '/game/models', exists: file => file === '/game/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf' || file === '/game/models/gemma-4-E2B_q4_0-it.gguf' });
  assert.equal(preferGemma.modelId, 'gemma');
  assert.equal(preferGemma.modelPath, '/game/models/gemma-4-E2B_q4_0-it.gguf');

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

function fakeRuntime({ modelExists = true, modelPath = MODEL } = {}) {
  const calls = { prompts: [], sessions: [], grammars: [] };
  class FakeSession {
    constructor(options) {
      this.options = options;
      calls.sessions.push(options);
    }
    resetChatHistory() { calls.resets = (calls.resets || 0) + 1; }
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
    DeepSeekChatWrapper: class { constructor(options) { this.kind = 'deepseek'; this.options = options; } },
    Gemma4ChatWrapper: class { constructor(options) { this.kind = 'gemma'; this.options = options; } },
  };
  const runtime = new LocalModelRuntime({
    modelPath,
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
  assert.equal(calls.sessions[0].chatWrapper.kind, 'deepseek');
  assert.deepEqual(calls.sessions[0].chatWrapper.options, { keepOnlyLastThought: true });

  const schema = { type: 'object', properties: { line: { type: 'string' } }, required: ['line'] };
  const answer = await model.prompt([{ role: 'user', content: [{ type: 'text', value: 'Write a line.' }] }], { responseConstraint: schema });
  assert.equal(answer, '{"line":"constrained"}');
  assert.equal(calls.prompts[0].prompt, 'Write a line.');
  assert.equal(calls.prompts[0].options.maxTokens, 77);
  assert.equal(calls.prompts[0].options.temperature, 0.6);
  assert.equal(calls.prompts[0].options.responsePrefix, '\n\n');
  assert.equal(calls.resets, 1);
  assert.deepEqual(calls.grammars, [schema]);
  assert.deepEqual(calls.prompts[0].options.grammar, { schema });

  const clone = await model.clone();
  assert.equal(clone.contextWindow, 2048);
  model.destroy();
  clone.destroy();
  assert.equal(runtime.sessions.size, 0);
});

test('model kind keeps Gemma models on the Gemma wrapper as an optional fallback', async () => {
  assert.equal(modelKind(MODEL), 'deepseek');
  assert.equal(modelKind('/models/gemma-4-E2B_q4_0-it.gguf'), 'gemma');
  assert.equal(modelKind('/models/custom.gguf'), 'generic');
  const { runtime, calls } = fakeRuntime({ modelPath: '/models/gemma-4-E2B_q4_0-it.gguf' });
  class Base { constructor(state) { Object.assign(this, state); } }
  const Local = createLocalLanguageModelClass({ LanguageModelUtility: Base, runtime });
  const model = await Local.create();
  await model.prompt('Write a line.');
  assert.equal(calls.sessions[0].chatWrapper.kind, 'gemma');
  assert.deepEqual(calls.sessions[0].chatWrapper.options, { reasoning: false });
  assert.equal(calls.prompts[0].options.temperature, 0.4);
  assert.equal('responsePrefix' in calls.prompts[0].options, false);
  model.destroy();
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