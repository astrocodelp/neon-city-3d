// Downloads an optional AI model in test builds, where there is no Steam DLC yet. A release uses the
// free DLCs instead. The file continues where it stopped, and is used only when its checksum is right.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { once } = require('node:events');

const SPARE = 1e9; // bytes that stay free on the disk

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
const sizeOf = file => { try { return fs.statSync(file).size; } catch { return 0; } };

/** tell({ id, state: 'loading' | 'checking' | 'done' | 'failed', progress, reason }) */
function createModelDownload({ dir, licenses = '', fetch: get = fetch, tell = () => {}, freeSpace = async d => { const s = await fs.promises.statfs(d); return s.bavail * s.bsize; } }) {
  let running = null;
  async function run(model, signal) {
    const file = path.join(dir, model.file), part = file + '.part';
    fs.mkdirSync(dir, { recursive: true });
    if (sizeOf(file) !== model.bytes) {
      let have = sizeOf(part);
      if (have > model.bytes) { fs.rmSync(part); have = 0; }
      if (have < model.bytes) {
        if (await freeSpace(dir) < model.bytes - have + SPARE) throw Object.assign(new Error('disk full'), { reason: 'space' });
        const res = await get(model.url, { signal, headers: have ? { Range: `bytes=${have}-` } : {} });
        if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
        if (have && res.status !== 206) have = 0; // the server starts again
        const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
        let said = 0;
        try {
          for await (const chunk of res.body) {
            have += chunk.length;
            if (!out.write(chunk)) await once(out, 'drain');
            if (Date.now() - said > 500) { said = Date.now(); tell({ id: model.id, state: 'loading', progress: Math.min(1, have / model.bytes) }); }
          }
        } finally { out.end(); await once(out, 'close'); }
      }
      tell({ id: model.id, state: 'checking', progress: 1 });
      if (sizeOf(part) !== model.bytes || await sha256(part) !== model.sha256) { if (sizeOf(part) >= model.bytes) fs.rmSync(part); throw new Error('incomplete or damaged download'); }
      fs.renameSync(part, file);
    }
    for (const { from, to } of model.licenses || []) fs.copyFileSync(path.join(licenses, from), path.join(dir, to));
    if (model.noticeFile) fs.writeFileSync(path.join(dir, model.noticeFile), model.notice);
  }
  return {
    get busy() { return !!running; },
    /** True when it started. The end comes through tell(). */
    start(model) {
      if (running) return false;
      const stop = running = new AbortController();
      tell({ id: model.id, state: 'loading', progress: 0 });
      this.done = run(model, stop.signal).then(() => { running = null; tell({ id: model.id, state: 'done', progress: 1 }); return true; },
        error => { running = null; tell({ id: model.id, state: 'failed', progress: 0, reason: error.reason || 'network' }); return false; });
      return true;
    },
    stop() { running?.abort(); },
  };
}
module.exports = { createModelDownload };
