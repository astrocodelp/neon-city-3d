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

// Returns "available", "downloadable", "downloading" or "unavailable" for both the
// current LanguageModel API and the older window.ai.languageModel API.
export async function nanoAvailability(root = globalThis) {
  const modern = root.LanguageModel;
  const legacy = root.ai && root.ai.languageModel;
  try {
    if (modern && typeof modern.availability === 'function') {
      const value = await modern.availability();
      if (['available', 'downloadable', 'downloading', 'unavailable'].includes(value)) return value;
    }
    if (legacy && typeof legacy.capabilities === 'function') {
      const caps = await legacy.capabilities();
      return { readily: 'available', 'after-download': 'downloadable', no: 'unavailable' }[caps.available] || 'unavailable';
    }
  } catch { /* an API that throws is treated as unavailable */ }
  return 'unavailable';
}

export class GeminiNano {
  constructor({ onStatus = () => {} } = {}) {
    this.onStatus = onStatus;
    this.session = null;
    this.mode = 'checking';
    this.message = 'Story director: checking Chrome AI…';
    this.progress = 0;
    this.queue = Promise.resolve();
    this.generationCount = 0;
  }

  status() { return { mode: this.mode, message: this.message, progress: this.progress, ready: this.mode === 'ready' }; }

  setStatus(mode, message, progress = this.progress) {
    this.mode = mode; this.message = message; this.progress = progress;
    this.onStatus(this.status());
  }

  api() {
    if (globalThis.LanguageModel) return { modern: true, api: globalThis.LanguageModel };
    if (globalThis.ai && globalThis.ai.languageModel) return { modern: false, api: globalThis.ai.languageModel };
    return null;
  }

  // Automatic setup never downloads the model. A player gesture calls enable() for that.
  async init() {
    const availability = await nanoAvailability();
    if (availability === 'available') return this.enable();
    if (availability === 'downloadable') {
      this.setStatus('downloadable', 'Gemini Nano can run here. Enable on-device AI to download it.');
    } else if (availability === 'downloading') {
      this.setStatus('downloading', 'Gemini Nano is downloading in Chrome…');
    } else {
      this.setStatus('unavailable', 'Scripted story director · Chrome Gemini Nano unavailable');
    }
    return false;
  }

  async enable() {
    if (this.session) { this.setStatus('ready', 'Gemini Nano · on-device story director', 1); return true; }
    const found = this.api();
    if (!found) { this.setStatus('unavailable', 'Scripted story director · Chrome Gemini Nano unavailable'); return false; }
    const availability = await nanoAvailability();
    if (availability === 'unavailable') {
      this.setStatus('unavailable', 'Scripted story director · Chrome Gemini Nano unavailable');
      return false;
    }
    this.setStatus('downloading', availability === 'available' ? 'Starting Gemini Nano…' : 'Gemini Nano: preparing download…', 0);
    try {
      const monitor = m => {
        if (m && typeof m.addEventListener === 'function') {
          m.addEventListener('downloadprogress', e => {
            const p = typeof e.loaded === 'number' ? Math.max(0, Math.min(1, e.loaded)) : 0;
            this.setStatus('downloading', 'Downloading Gemini Nano · ' + Math.round(p * 100) + '%', p);
          });
        }
      };
      const common = { temperature: 0.8, topK: 40, monitor };
      try {
        this.session = await found.api.create({
          ...common,
          initialPrompts: [{ role: 'system', content: NANO_SYSTEM }],
        });
      } catch {
        // Older Chrome builds name the system prompt option differently.
        this.session = await found.api.create({ ...common, systemPrompt: NANO_SYSTEM });
      }
      this.setStatus('ready', 'Gemini Nano · on-device story director', 1);
      return true;
    } catch (error) {
      console.warn('Gemini Nano could not start', error);
      this.setStatus('unavailable', 'Scripted story director · Gemini Nano could not start');
      return false;
    }
  }

  // One prompt at a time; a slow model never blocks the game loop.
  generateJSON(prompt, fallback, { timeout = 20000 } = {}) {
    if (!this.session || this.mode !== 'ready') return Promise.resolve({ ...fallback, source: 'scripted' });
    this.generationCount++;
    const run = async () => {
      try {
        const text = await Promise.race([
          this.session.prompt(prompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Gemini Nano timed out')), timeout)),
        ]);
        const parsed = extractJSON(typeof text === 'string' ? text : text && text.text);
        if (!parsed) return { ...fallback, source: 'scripted' };
        return { ...parsed, source: 'nano' };
      } catch (error) {
        console.warn('story generation fell back', error);
        return { ...fallback, source: 'scripted' };
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  destroy() {
    if (this.session && typeof this.session.destroy === 'function') this.session.destroy();
    this.session = null;
  }
}