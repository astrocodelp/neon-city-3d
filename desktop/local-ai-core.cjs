// Testable local model plumbing for the optional Electron AI handler.
// The Electron-specific wrapper lives in local-ai.cjs; this module has no Electron imports.
const fs = require('node:fs');
const path = require('node:path');
const { MODELS, orderedModels, modelByPath } = require('./model-catalog.cjs');

const DEFAULT_MODEL_FILE = MODELS.deepseek.file;
const DEFAULT_MODEL_NAME = 'On-device AI';
const DEFAULT_CONTEXT_SIZE = 4096;
const DEFAULT_MAX_TOKENS = 180;
const DEFAULT_TIMEOUT_MS = 20000;

function modelKind(modelPath = '') {
  return modelByPath(modelPath)?.kind || 'generic';
}

function isTrustedLocalAIOrigin(origin) {
  return origin === 'file://' || origin === 'file:///';
}

const clampInt = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

// Electron currently sends { type: 'text', value: '...' }. Accept the older/text shape too.
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(textOf).join('');
  if (content && typeof content.value === 'string') return content.value;
  if (content && typeof content.text === 'string') return content.text;
  return '';
}

function messageText(message) {
  return textOf(message?.content);
}

function splitMessages(input, initialPrompts = []) {
  const messages = [
    ...(Array.isArray(initialPrompts) ? initialPrompts : []),
    ...(Array.isArray(input) ? input : [{ role: 'user', content: input }]),
  ];
  const system = messages.filter(m => m?.role === 'system').map(messageText).filter(Boolean).join('\n');
  const prompt = messages.filter(m => m?.role !== 'system').map(messageText).filter(Boolean).join('\n');
  return { system, prompt };
}

function resolveLocalAIConfig({ env = process.env, resourcesPath = '', appPath = '', dlcPath = '', userPath = '', exists = fs.existsSync } = {}) {
  const requested = typeof env.NEON_LOCAL_AI_MODEL === 'string' && env.NEON_LOCAL_AI_MODEL.trim();
  const disabled = env.NEON_NO_LOCAL_AI === '1';
  // Both models can be installed at once (one free DLC each). Explicit env/path wins, then
  // NEON_LOCAL_AI_PREFER=gemma|deepseek, then the catalog order (DeepSeek, then Gemma).
  const models = orderedModels(env.NEON_LOCAL_AI_PREFER);
  const config = found => {
    const info = found?.modelPath ? modelByPath(found.modelPath) : null;
    return {
      enabled: Boolean(found) && !disabled,
      requested: requested || '',
      modelPath: found?.modelPath || '',
      source: found?.source || '',
      modelId: info?.id || '',
      modelName: String(env.NEON_LOCAL_AI_MODEL_NAME || info?.name || DEFAULT_MODEL_NAME).slice(0, 64),
      contextSize: clampInt(env.NEON_LOCAL_AI_CONTEXT, DEFAULT_CONTEXT_SIZE, 1024, 32768),
      maxTokens: clampInt(env.NEON_LOCAL_AI_MAX_TOKENS, DEFAULT_MAX_TOKENS, 32, 1024),
      timeoutMs: clampInt(env.NEON_LOCAL_AI_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1000, 120000),
    };
  };
  // An explicit path is authoritative; never silently load a different model.
  if (requested) {
    return config(exists(requested) ? { modelPath: requested, source: 'environment' } : null);
  }
  const bases = [
    resourcesPath ? { dir: path.join(resourcesPath, 'models'), source: 'resources' } : null,
    appPath ? { dir: path.join(appPath, 'models'), source: 'app' } : null,
    dlcPath ? { dir: dlcPath, source: 'dlc' } : null,
    userPath ? { dir: userPath, source: 'download' } : null,
  ].filter(Boolean);
  let found = null;
  for (const base of bases) {
    for (const model of models) {
      const modelPath = path.join(base.dir, model.file);
      if (exists(modelPath)) {
        found = { modelPath, source: base.source };
        break;
      }
    }
    if (found) break;
  }
  return config(found);
}

const defaultRuntimeLoader = () => import('node-llama-cpp');

class LocalModelRuntime {
  constructor({ modelPath, loadRuntime = defaultRuntimeLoader, contextSize = DEFAULT_CONTEXT_SIZE,
    maxTokens = DEFAULT_MAX_TOKENS, timeoutMs = DEFAULT_TIMEOUT_MS, logger = console,
    exists = fs.existsSync } = {}) {
    this.modelPath = modelPath;
    this.kind = modelKind(modelPath);
    this.loadRuntime = loadRuntime;
    this.contextSize = contextSize;
    this.maxTokens = maxTokens;
    this.timeoutMs = timeoutMs;
    this.logger = logger;
    this.exists = exists;
    this.lib = null;
    this.llama = null;
    this.model = null;
    this.loading = null;
    this.sessions = new Set();
  }

  available() {
    return Boolean(this.modelPath) && this.exists(this.modelPath);
  }

  async load() {
    if (this.model) return;
    if (!this.loading) {
      this.loading = (async () => {
        this.lib = await this.loadRuntime();
        this.llama = await this.lib.getLlama();
        this.model = await this.llama.loadModel({ modelPath: this.modelPath });
      })();
    }
    try { await this.loading; } catch (error) { this.loading = null; throw error; }
  }

  async createSession(options = {}) {
    await this.load();
    const context = await this.model.createContext({ contextSize: this.contextSize });
    const sequence = context.getSequence();
    const { system } = splitMessages([], options.initialPrompts || []);
    const sessionOptions = { contextSequence: sequence };
    if (system) sessionOptions.systemPrompt = system;
    // Reasoning models can emit thought segments. The game wants only the short final line/JSON.
    if (this.kind === 'deepseek' && typeof this.lib.DeepSeekChatWrapper === 'function') {
      sessionOptions.chatWrapper = new this.lib.DeepSeekChatWrapper({ keepOnlyLastThought: true });
    } else if (this.kind === 'gemma' && typeof this.lib.Gemma4ChatWrapper === 'function') {
      sessionOptions.chatWrapper = new this.lib.Gemma4ChatWrapper({ reasoning: false });
    }
    const session = new this.lib.LlamaChatSession(sessionOptions);
    const record = { context, sequence, session };
    this.sessions.add(record);
    return record;
  }

  async prompt(record, input, options = {}) {
    if (!record?.session) throw new Error('Local AI session is not ready');
    const { prompt } = splitMessages(input);
    if (!prompt) return '';
    // Every game prompt is self-contained. Clearing the rolling chat prevents one request's
    // narration from leaking into the next one (small reasoning models are especially prone to it).
    record.session.resetChatHistory?.();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Local AI timed out')), this.timeoutMs);
    const external = options.signal;
    const abort = () => controller.abort(external?.reason);
    if (external?.aborted) abort();
    else external?.addEventListener?.('abort', abort, { once: true });
    const promptOptions = {
      maxTokens: this.maxTokens,
      temperature: this.kind === 'deepseek' ? 0.6 : 0.4,
      signal: controller.signal,
    };
    // DeepSeek-R1 distills otherwise spend the token budget inside <think> before answering.
    // A blank response prefix makes the model start with the final answer.
    if (this.kind === 'deepseek') promptOptions.responsePrefix = '\n\n';
    try {
      const constraint = options.responseConstraint;
      if (constraint && typeof constraint === 'object' && !(constraint instanceof RegExp)) {
        promptOptions.grammar = await this.llama.createGrammarForJsonSchema(constraint);
      }
      return await record.session.prompt(prompt, promptOptions);
    } finally {
      clearTimeout(timer);
      external?.removeEventListener?.('abort', abort);
    }
  }

  dispose(record) {
    if (!record || !this.sessions.delete(record)) return;
    try { record.session?.dispose?.(); } catch { /* already disposed */ }
    try { record.sequence?.dispose?.(); } catch { /* already disposed */ }
    try { record.context?.dispose?.(); } catch { /* already disposed */ }
  }

  async destroy() {
    for (const record of [...this.sessions]) this.dispose(record);
    try { await this.model?.dispose?.(); } catch { /* already disposed */ }
    this.model = null;
    this.llama = null;
    this.lib = null;
    this.loading = null;
  }
}

function createLocalLanguageModelClass({ LanguageModelUtility, runtime, logger = console } = {}) {
  if (!LanguageModelUtility) throw new Error('LanguageModelUtility is required');
  if (!runtime) throw new Error('LocalModelRuntime is required');
  return class LocalLanguageModel extends LanguageModelUtility {
    static async availability() {
      return runtime.available() ? 'available' : 'unavailable';
    }

    static async create(options = {}) {
      const record = await runtime.createSession(options);
      return new LocalLanguageModel(
        { contextUsage: 0, contextWindow: runtime.contextSize },
        { record, options },
      );
    }

    constructor(state, { record, options } = {}) {
      super(state);
      this.record = record;
      this.options = options;
    }

    async prompt(input, options = {}) {
      try {
        return await runtime.prompt(this.record, input, options);
      } catch (error) {
        logger.warn?.('Local AI prompt failed:', error?.message || error);
        throw error;
      }
    }

    async append() { return undefined; }

    async measureContextUsage() { return 0; }

    async clone(options = {}) {
      return LocalLanguageModel.create({ ...this.options, ...options });
    }

    destroy() {
      runtime.dispose(this.record);
      this.record = null;
    }
  };
}

module.exports = {
  DEFAULT_MODEL_FILE,
  DEFAULT_MODEL_NAME,
  DEFAULT_CONTEXT_SIZE,
  DEFAULT_MAX_TOKENS,
  DEFAULT_TIMEOUT_MS,
  textOf,
  splitMessages,
  modelKind,
  isTrustedLocalAIOrigin,
  resolveLocalAIConfig,
  LocalModelRuntime,
  createLocalLanguageModelClass,
};