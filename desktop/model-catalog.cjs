// Optional on-device story models. Each one is shipped as its own free Steam DLC/model depot.
// Keep sizes, hashes and license files in sync with tools/download-local-model.mjs and docs.
const MODELS = Object.freeze({
  deepseek: Object.freeze({
    id: 'deepseek',
    name: 'DeepSeek R1 7B',
    file: 'DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf',
    kind: 'deepseek',
    size: '4.68 GB',
    bytes: 4683073504,
    sha256: '731ece8d06dc7eda6f6572997feb9ee1258db0784827e642909d9b565641937b',
    url: 'https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF/resolve/main/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf',
    source: 'https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF',
    baseModel: 'https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    licenses: Object.freeze([
      Object.freeze({ from: 'vendor/LICENSE.deepseek-mit.txt', to: 'LICENSE.deepseek.txt' }),
      Object.freeze({ from: 'vendor/LICENSE.apache-2.0.txt', to: 'LICENSE.qwen.txt' }),
    ]),
    noticeFile: 'NOTICE.deepseek.txt',
    notice: 'DeepSeek-R1-Distill-Qwen-7B (Q4_K_M GGUF)\n'
      + 'Source: https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF\n'
      + 'Base model: https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-7B\n'
      + 'Model file: DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf\n'
      + 'License: MIT (see LICENSE.deepseek.txt); base Qwen2.5 model: Apache 2.0 (see LICENSE.qwen.txt)\n'
      + 'The GGUF file is distributed unmodified by Neon City.\n',
  }),
  gemma: Object.freeze({
    id: 'gemma',
    name: 'Gemma 4 E2B',
    file: 'gemma-4-E2B_q4_0-it.gguf',
    kind: 'gemma',
    size: '3.35 GB',
    bytes: 3349516256,
    sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
    url: 'https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/main/gemma-4-E2B_q4_0-it.gguf',
    source: 'https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf',
    baseModel: '',
    licenses: Object.freeze([
      Object.freeze({ from: 'vendor/LICENSE.apache-2.0.txt', to: 'LICENSE.gemma.txt' }),
    ]),
    noticeFile: 'NOTICE.gemma.txt',
    notice: 'Gemma 4 E2B QAT Q4_0 GGUF\n'
      + 'Source: https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf\n'
      + 'Model file: gemma-4-E2B_q4_0-it.gguf\n'
      + 'License: Apache License 2.0 (see LICENSE.gemma.txt)\n'
      + 'The GGUF file is distributed unmodified by Neon City.\n',
  }),
});

// Default discovery preference when more than one optional model is installed.
const MODEL_ORDER = Object.freeze(['deepseek', 'gemma']);

function modelById(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
}

function modelByFile(file) {
  const name = String(file || '').replaceAll('\\', '/').split('/').pop();
  return Object.values(MODELS).find(model => model.file === name) || null;
}

function modelByPath(modelPath) {
  const direct = modelByFile(modelPath);
  if (direct) return direct;
  const name = String(modelPath || '');
  if (/deepseek/i.test(name)) return MODELS.deepseek;
  if (/gemma/i.test(name)) return MODELS.gemma;
  return null;
}

function orderedModels(preferred = '') {
  const first = modelById(String(preferred || '').trim().toLowerCase());
  if (!first) return MODEL_ORDER.map(id => MODELS[id]);
  return [first, ...MODEL_ORDER.filter(id => id !== first.id).map(id => MODELS[id])];
}

module.exports = {
  MODELS,
  MODEL_ORDER,
  modelById,
  modelByFile,
  modelByPath,
  orderedModels,
};
