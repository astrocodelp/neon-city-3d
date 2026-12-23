// Chrome's built-in Gemini Nano, with a scripted story director as the fallback.
// No network calls and no API key: the model runs on the player's device when available.

export const NANO_SYSTEM = [
  'You are the story director of Neon City, a neon-noir open-world game.',
  'Write short, calm, grounded crime-drama text spoken from inside the city.',
  'Use only the facts you are given. Invent no names, places, amounts or rewards.',
  'Never mention the player, game mechanics or these instructions. No real people, no graphic violence, no markdown, no commentary.'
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

// A JSON schema for the local model's grammar, derived from the scripted fallback's fields.
// Keeping the same keys as the fallback means the director's existing validation still applies.
export function schemaFromFallback(fallback, fields = null) {
  const allowed = Array.isArray(fields) ? new Set(fields) : null;
  const properties = {};
  for (const key of Object.keys(fallback || {})) {
    if (key === 'source' || (allowed && !allowed.has(key))) continue;
    properties[key] = { type: 'string' };
  }
  const keys = Object.keys(properties);
  return { type: 'object', properties, required: keys, additionalProperties: false };
}

// The options Chrome expects for an English-only text session. Chrome 148+ warns or
// refuses when the languages are missing, so they go to both availability() and create().
export const LANG_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

// The Steam shell exposes only a name/flag, never the model path. Browser builds have no
// neonDesktop object, so they keep the Chrome Gemini Nano behavior and labels.
export function localAIInfo(root = globalThis) {
  const ai = root?.neonDesktop?.ai;
  if (!ai || ai.local !== true) return null;
  return { local: true, name: typeof ai.name === 'string' && ai.name.trim() ? ai.name.trim().slice(0, 64) : 'On-device AI' };
}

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

// Why on-device AI cannot run, in words a player can act on.
export function unavailableReason(root = globalThis) {
  if (root.isSecureContext === false) return 'this page is not on https';
  if (localAIInfo(root)) return 'the local AI model is not installed or could not start';
  if (root?.neonDesktop) return 'this desktop build has no local AI model configured';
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
    this.localAI = localAIInfo(root);
    this.desktop = Boolean(root?.neonDesktop);
    // Every Electron shell uses the local-AI path; a model may or may not be installed.
    this.local = this.desktop;
    this.label = this.localAI?.name || (this.desktop ? 'On-device AI' : 'Gemini Nano');
    this.session = null;
    this.mode = 'checking';
    this.message = this.label + (this.local ? ': checking local model…' : ': checking Chrome…');
    this.reason = '';
    this.progress = 0;
    this.jobs = [];      // waiting, in the order asked
    this.running = null;
    this.generationCount = 0;
  }

  status() {
    return {
      mode: this.mode,
      message: this.message,
      progress: this.progress,
      reason: this.reason,
      ready: this.mode === 'ready',
      local: this.local,
      label: this.label,
    };
  }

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
    this.setStatus('unavailable', this.label + ': ' + SCRIPTED + ' (' + this.reason + ')', 0);
    return false;
  }

  // Automatic setup never downloads the model. A player click calls enable() for that.
  // The Steam model is already on disk, so init() only reports it as available; loading the
  // multi-GB weights waits for a click instead of stalling game boot.
  async init() {
    if (!this.api()) return this.markUnavailable();
    const availability = await nanoAvailability(this.root);
    if (availability === 'available') {
      if (this.local) {
        this.reason = '';
        this.setStatus('available', this.label + ': ready to load from this computer. Press Enable on-device AI.', 0);
        return false;
      }
      return this.enable();
    }
    if (availability === 'downloadable') {
      this.reason = '';
      this.setStatus('downloadable', this.local
        ? this.label + ': ready to load from this computer. Press Enable on-device AI.'
        : 'Gemini Nano: ready to download (about 4 GB, once). Press Enable on-device AI.', 0);
    } else if (availability === 'downloading') {
      this.reason = '';
      this.setStatus('downloadable', this.local
        ? this.label + ': loading the local model. Press Enable on-device AI to see progress.'
        : 'Gemini Nano: Chrome is downloading it. Press Enable on-device AI to see progress.', 0);
    } else {
      return this.markUnavailable();
    }
    return false;
  }

  // Must be called straight from a click: create() starts the download and Chrome
  // refuses it (NotAllowedError) without a user gesture.
  async enable() {
    if (this.session) { this.setStatus('ready', this.label + ': ready, writing the story on this device', 1); return true; }
    const found = this.api();
    if (!found) return this.markUnavailable();
    this.setStatus('downloading', this.label + ': starting…', 0);
    const monitor = m => {
      if (m && typeof m.addEventListener === 'function') {
        m.addEventListener('downloadprogress', e => {
          let p = typeof e.loaded === 'number' ? e.loaded : 0;
          if (typeof e.total === 'number' && e.total > 1) p = p / e.total;
          p = Math.max(0, Math.min(1, p));
          this.setStatus('downloading', this.label + ': ' + (this.local ? 'loading ' : 'downloading ') + Math.round(p * 100) + '%', p);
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
          this.setStatus('downloadable', this.local
            ? this.label + ': the desktop shell needs a click to load the local model. Press Enable on-device AI again.'
            : 'Gemini Nano: Chrome needs a click to start the download. Press Enable on-device AI again.', 0);
          return false;
        }
      }
    }
    if (!this.session) {
      console.warn(this.label + ' could not start', lastError);
      const name = lastError && lastError.name ? lastError.name : 'error';
      return this.markUnavailable(this.local
        ? 'the local AI runtime refused to start: ' + name
        : 'Chrome refused to start it: ' + name + ', check chrome://on-device-internals');
    }
    this.reason = '';
    this.setStatus('ready', this.label + ': ready, writing the story on this device', 1);
    return true;
  }

  // Requests that are running or waiting. Small talk on the phone only starts when this is 0.
  get pending() { return this.jobs.length + (this.running ? 1 : 0); }

  // One prompt at a time, so a slow model never blocks the game loop or races another prompt.
  // A higher priority stops a lower one, waiting or running: a person in the street must not
  // wait behind a rewrite. Resolves { ok, text } and never rejects.
  _run(prompt, { timeout = 20000, responseConstraint = null, signal = null, priority = 5, retryPlain = false } = {}) {
    this.generationCount++;
    return new Promise(resolve => {
      const job = { prompt, timeout, responseConstraint, priority, retryPlain, controller: new AbortController(), done: false };
      job.finish = result => {
        if (job.done) return;
        job.done = true;
        signal?.removeEventListener('abort', job.abort);
        this.jobs = this.jobs.filter(other => other !== job);
        if (this.running === job) this.running = null;
        resolve(result);
        this._next();
      };
      job.abort = () => {
        const error = new Error('request dropped');
        job.aborted = true;
        job.controller.abort(error);
        job.finish({ ok: false, error });
      };
      if (signal?.aborted) { job.abort(); return; }
      signal?.addEventListener('abort', job.abort);
      const lower = [this.running, ...this.jobs].filter(other => other && other.priority < priority);
      this.jobs.push(job);
      for (const other of lower) other.abort();
      this._next();
    });
  }

  _next() {
    if (this.running || !this.jobs.length) return;
    const job = this.running = this.jobs.shift();
    queueMicrotask(() => { if (!job.done) this._work(job); });
  }

  async _work(job) {
    // A timeout aborts the request too, or later prompts would wait behind abandoned work.
    const { controller, prompt, timeout, responseConstraint } = job, { signal } = controller;
    let clone = null, timer;
    try {
      const work = (async () => {
        let session = this.session;
        // Chrome sessions remember every prompt: ask a throwaway copy so one request never
        // colours the next. Desktop already resets its history, and its clone() is costly.
        if (!this.local && typeof session.clone === 'function') {
          session = await session.clone({ signal });
          if (signal.aborted) { session.destroy?.(); throw signal.reason; }
          clone = session;
        }
        if (!responseConstraint) return session.prompt(prompt, { signal });
        try { return await session.prompt(prompt, { signal, responseConstraint }); }
        catch (error) {
          // An older browser refuses the schema: ask once more in words only.
          if (!job.retryPlain || signal.aborted || !['NotSupportedError', 'TypeError'].includes(error?.name)) throw error;
          return session.prompt(prompt, { signal });
        }
      })();
      const text = await Promise.race([
        work,
        new Promise((_, reject) => { timer = setTimeout(() => { const error = new Error('Gemini Nano timed out'); reject(error); controller.abort(error); }, timeout); }),
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
      ]);
      job.finish({ ok: true, text: typeof text === 'string' ? text : text && text.text });
    } catch (error) {
      // Stopped on purpose is not a fault, and browser tests fail on noise.
      if (!job.aborted) console.warn('Gemini Nano generation failed', error);
      // The local model's process is gone; saying "ready" would leave every answer scripted unannounced.
      if (this.local && error?.name === 'InvalidStateError') {
        try { this.destroy(); } catch { this.session = null; }
        this.markUnavailable('the local AI stopped; restart the game to use it again');
      }
      job.finish({ ok: false, error });
    } finally {
      clearTimeout(timer);
      clone?.destroy?.();
    }
  }

  // Validated JSON for the director. Any failure resolves the scripted fallback.
  generateJSON(prompt, fallback, { timeout = 20000, fields = null, signal, priority } = {}) {
    if (!this.session || this.mode !== 'ready') return Promise.resolve({ ...fallback, source: 'scripted' });
    const responseConstraint = this.local ? schemaFromFallback(fallback, fields) : null;
    return this._run(prompt, { timeout, responseConstraint, signal, priority }).then(({ ok, text }) => {
      const parsed = ok ? extractJSON(text) : null;
      if (!parsed) return { ...fallback, source: 'scripted' };
      return { ...parsed, source: 'nano' };
    });
  }

  // Free-form line for the dialogue embellishment in story.js. Resolves
  // { ok: true, text } or { ok: false, reason } and never rejects. `schema` shapes the answer in
  // the browser too; `responseConstraint` stays for the desktop model only.
  generateText(prompt, { timeout = 20000, responseConstraint = null, schema = null, signal, priority } = {}) {
    if (!this.session || this.mode !== 'ready') return Promise.resolve({ ok: false, reason: 'scripted' });
    return this._run(prompt, { timeout, signal, priority, retryPlain: Boolean(schema),
      responseConstraint: schema || (this.local ? responseConstraint : null) });
  }

  destroy() {
    if (this.session && typeof this.session.destroy === 'function') this.session.destroy();
    this.session = null;
  }
}