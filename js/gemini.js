// Chrome's built-in Gemini Nano, with a scripted story director as the fallback.
// No network calls and no API key: the model runs on the player's device when available.

export const NANO_SYSTEM = [
  'You are the story director of Neon City, a neon-noir open-world game.',
  'The player starts with $500, a basic car and a small apartment.',
  'Write concise, original, grounded crime-drama text. No real people, no graphic violence.',
  'Return only the JSON object the prompt asks for. No markdown, no commentary.'
].join(' ');

export function extractJSON(text) {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(clean); } catch { /* find the object below */ }
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(clean.slice(start, end + 1)); } catch { return null; }
}

export function shortText(value, max, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const text = value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return fallback;
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

// The options Chrome expects for an English-only text session. Chrome 148+ warns or
// refuses when the languages are missing, so they go to both availability() and create().
export const LANG_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

// Returns "available", "downloadable", "downloading" or "unavailable" for both the
// current LanguageModel API and the older window.ai.languageModel API.
export async function nanoAvailability(root = globalThis) {
  const modern = root.LanguageModel;
  const legacy = root.ai && root.ai.languageModel;
  const known = ['available', 'downloadable', 'downloading', 'unavailable'];
  let sawApi = false;
  try {
    if (modern && typeof modern.availability === 'function') {
      sawApi = true;
      let value;
      try { value = await modern.availability(LANG_OPTIONS); } catch { value = await modern.availability(); }
      // Early builds said "readily" / "after-download" / "no".
      value = { readily: 'available', 'after-download': 'downloadable', no: 'unavailable' }[value] || value;
      if (known.includes(value)) return value;
    }
    if (legacy && typeof legacy.capabilities === 'function') {
      sawApi = true;
      const caps = await legacy.capabilities().catch(() => null);
      if (caps && caps.available) {
        return { readily: 'available', 'after-download': 'downloadable', no: 'unavailable' }[caps.available] || 'unavailable';
      }
    }
  } catch { /* fall through */ }
  // The API exists but would not say: let the player try Enable instead of hiding it.
  if (sawApi) return 'downloadable';
  return 'unavailable';
}

// Why Gemini Nano cannot run, in words a player can act on.
export function unavailableReason(root = globalThis) {
  if (root.isSecureContext === false) return 'this page is not on https';
  const ua = (root.navigator && root.navigator.userAgent) || '';
  if (/Android|iPhone|iPad|Mobile/i.test(ua)) return 'phones are not supported yet, desktop Chrome only';
  const chrome = ua.match(/Chrome\/(\d+)/);
  const isEdgeOrOpera = /Edg\/|OPR\//.test(ua);
  if (!chrome || isEdgeOrOpera) {
    if (!root.LanguageModel && !(root.ai && root.ai.languageModel)) return 'this browser has no built-in Gemini Nano, use desktop Chrome 148 or later';
  }
  if (!root.LanguageModel && !(root.ai && root.ai.languageModel)) {
    const v = chrome ? Number(chrome[1]) : 0;
    if (v && v < 148) return 'Chrome ' + v + ': the Prompt API is off by default in this version. Open chrome://flags, turn on #prompt-api-for-gemini-nano and #optimization-guide-on-device-model (BypassPerfRequirement), relaunch — or update to Chrome 148+';
    return 'the Prompt API is switched off in this Chrome (chrome://flags: #prompt-api-for-gemini-nano, #optimization-guide-on-device-model)';
  }
  return 'Chrome reports the model is unavailable on this device (check chrome://on-device-internals)';
}

const SCRIPTED = 'not available, using scripted story';

export class GeminiNano {
  constructor({ onStatus = () => {}, root = globalThis } = {}) {
    this.onStatus = onStatus;
    this.root = root;
    this.session = null;
    this.mode = 'checking';
    this.message = 'Gemini Nano: checking Chrome…';
    this.reason = '';
    this.progress = 0;
    this.queue = Promise.resolve();
    this.generationCount = 0;
  }

  status() { return { mode: this.mode, message: this.message, progress: this.progress, reason: this.reason, ready: this.mode === 'ready' }; }

  setStatus(mode, message, progress = this.progress) {
    this.mode = mode; this.message = message; this.progress = progress;
    this.onStatus(this.status());
  }

  api() {
    const r = this.root;
    if (r.LanguageModel && typeof r.LanguageModel.create === 'function') return { modern: true, api: r.LanguageModel };
    if (r.ai && r.ai.languageModel) return { modern: false, api: r.ai.languageModel };
    return null;
  }

  markUnavailable(reason) {
    this.reason = reason || unavailableReason(this.root);
    this.setStatus('unavailable', 'Gemini Nano: ' + SCRIPTED + ' (' + this.reason + ')', 0);
    return false;
  }

  // Automatic setup never downloads the model. A player click calls enable() for that.
  async init() {
    if (!this.api()) return this.markUnavailable();
    const availability = await nanoAvailability(this.root);
    if (availability === 'available') return this.enable();
    if (availability === 'downloadable') {
      this.reason = '';
      this.setStatus('downloadable', 'Gemini Nano: ready to download (about 4 GB, once). Press Enable on-device AI.', 0);
    } else if (availability === 'downloading') {
      this.reason = '';
      this.setStatus('downloadable', 'Gemini Nano: Chrome is downloading it. Press Enable on-device AI to see progress.', 0);
    } else {
      return this.markUnavailable();
    }
    return false;
  }

  // Must be called straight from a click: create() starts the download and Chrome
  // refuses it (NotAllowedError) without a user gesture.
  async enable() {
    if (this.session) { this.setStatus('ready', 'Gemini Nano: ready, writing the story on this device', 1); return true; }
    const found = this.api();
    if (!found) return this.markUnavailable();
    this.setStatus('downloading', 'Gemini Nano: starting…', 0);
    const monitor = m => {
      if (m && typeof m.addEventListener === 'function') {
        m.addEventListener('downloadprogress', e => {
          let p = typeof e.loaded === 'number' ? e.loaded : 0;
          if (typeof e.total === 'number' && e.total > 1) p = p / e.total;
          p = Math.max(0, Math.min(1, p));
          this.setStatus('downloading', 'Gemini Nano: downloading ' + Math.round(p * 100) + '%', p);
        });
      }
    };
    const attempts = found.modern
      ? [
          { ...LANG_OPTIONS, initialPrompts: [{ role: 'system', content: NANO_SYSTEM }], monitor },
          { initialPrompts: [{ role: 'system', content: NANO_SYSTEM }], monitor },
        ]
      : [
          { systemPrompt: NANO_SYSTEM, monitor },
          { initialPrompts: [{ role: 'system', content: NANO_SYSTEM }], monitor },
        ];
    let lastError = null;
    for (const opts of attempts) {
      try {
        this.session = await found.api.create(opts);
        break;
      } catch (error) {
        lastError = error;
        if (error && error.name === 'NotAllowedError') {
          this.setStatus('downloadable', 'Gemini Nano: Chrome needs a click to start the download. Press Enable on-device AI again.', 0);
          return false;
        }
      }
    }
    if (!this.session) {
      console.warn('Gemini Nano could not start', lastError);
      const name = lastError && lastError.name ? lastError.name : 'error';
      return this.markUnavailable('Chrome refused to start it: ' + name + ', check chrome://on-device-internals');
    }
    this.reason = '';
    this.setStatus('ready', 'Gemini Nano: ready, writing the story on this device', 1);
    return true;
  }

  // One prompt at a time; a slow model never blocks the game loop.
  // One prompt at a time through a single queue, so a slow model never blocks the
  // game loop or races another prompt. Resolves { ok, text } and never rejects.
  _run(prompt, { timeout = 20000 } = {}) {
    this.generationCount++;
    const run = async () => {
      try {
        const text = await Promise.race([
          this.session.prompt(prompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Gemini Nano timed out')), timeout)),
        ]);
        return { ok: true, text: typeof text === 'string' ? text : text && text.text };
      } catch (error) {
        console.warn('Gemini Nano generation failed', error);
        return { ok: false, error };
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  // Validated JSON for the director. Any failure resolves the scripted fallback.
  generateJSON(prompt, fallback, { timeout = 20000 } = {}) {
    if (!this.session || this.mode !== 'ready') return Promise.resolve({ ...fallback, source: 'scripted' });
    return this._run(prompt, { timeout }).then(({ ok, text }) => {
      const parsed = ok ? extractJSON(text) : null;
      if (!parsed) return { ...fallback, source: 'scripted' };
      return { ...parsed, source: 'nano' };
    });
  }

  // Free-form line for the dialogue embellishment in story.js. Resolves
  // { ok: true, text } or { ok: false, reason } and never rejects.
  generateText(prompt, { timeout = 20000 } = {}) {
    if (!this.session || this.mode !== 'ready') return Promise.resolve({ ok: false, reason: 'scripted' });
    return this._run(prompt, { timeout });
  }

  destroy() {
    if (this.session && typeof this.session.destroy === 'function') this.session.destroy();
    this.session = null;
  }
}