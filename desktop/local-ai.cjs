// Electron utility-process adapter: Chromium's LanguageModel API -> local GGUF model.
// The renderer never sees Node, this file, the model path or arbitrary IPC.
const { localAIHandler, LanguageModelUtility } = require('electron/utility');
const path = require('node:path');
const {
  resolveLocalAIConfig,
  isTrustedLocalAIOrigin,
  LocalModelRuntime,
  createLocalLanguageModelClass,
} = require('./local-ai-core.cjs');

const config = resolveLocalAIConfig({
  env: process.env,
  resourcesPath: process.resourcesPath,
  appPath: path.join(__dirname, '..'),
});

const runtime = new LocalModelRuntime({
  modelPath: config.modelPath,
  contextSize: config.contextSize,
  maxTokens: config.maxTokens,
  timeoutMs: config.timeoutMs,
});
const LocalLanguageModel = createLocalLanguageModelClass({ LanguageModelUtility, runtime });

localAIHandler.setPromptAPIHandler(({ securityOrigin }) => {
  if (!isTrustedLocalAIOrigin(securityOrigin)) {
    console.warn('Local AI refused origin:', securityOrigin);
    return null;
  }
  if (!runtime.available()) {
    console.warn('Local AI model is missing:', config.modelPath);
    return null;
  }
  return LocalLanguageModel;
});

process.on('exit', () => { runtime.destroy(); });
console.log('Local AI handler ready for', config.modelName, 'at', config.modelPath);