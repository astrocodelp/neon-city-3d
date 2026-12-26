// Zero-dependency static server for local play and the browser harnesses.
// It applies the same response headers as vercel.json (CSP, nosniff, caching),
// so a Content-Security-Policy problem shows up locally before it ships.
//
//   node tools/serve.mjs [port]        (default: $PORT or 8123; 0 picks a free port)
//   python3 -m http.server 8123         works too, but without the vercel.json headers
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

/**
 * Turn a Vercel `source` pattern such as "/assets/(.*)\\.(glb|png)" into a RegExp.
 * As in path-to-regexp, parenthesised groups are raw regular expressions and a
 * backslash escapes the next character; everything else matches literally.
 */
export function sourceToRegExp(source) {
  const escape = ch => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\' && i + 1 < source.length) { out += escape(source[++i]); continue; }
    if (ch === '(') {
      let depth = 0, j = i;
      for (; j < source.length; j++) {
        if (source[j] === '\\') { j++; continue; }
        if (source[j] === '(') depth++;
        else if (source[j] === ')' && --depth === 0) break;
      }
      out += source.slice(i, j + 1);
      i = j;
      continue;
    }
    out += escape(ch);
  }
  return new RegExp('^' + out + '$');
}

/** Read the header rules from vercel.json; later rules override earlier ones, as on Vercel. */
export async function loadHeaderRules(root = ROOT) {
  const config = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
  return (config.headers || []).map(rule => ({ re: sourceToRegExp(rule.source), headers: rule.headers }));
}

export function headersFor(rules, pathname) {
  const out = {};
  for (const rule of rules) if (rule.re.test(pathname)) for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
  return out;
}

async function resolveFile(root, pathname) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const base = join(root, safe);
  if (base !== root.replace(/[/\\]$/, '') && !base.startsWith(root.endsWith(sep) ? root : root + sep)) return null;
  const candidates = pathname.endsWith('/') ? [join(base, 'index.html')] : [base, base + '.html', join(base, 'index.html')];
  for (const file of candidates) {
    try { if ((await stat(file)).isFile()) return file; } catch {}
  }
  return null;
}

export async function startServer({ port = 0, root = ROOT, quiet = true, crew = false } = {}) {
  const rules = await loadHeaderRules(root);
  const server = createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      const file = await resolveFile(root, pathname);
      if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); return; }
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
        'content-length': body.length,
        ...headersFor(rules, pathname),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      if (!quiet) console.log(req.method, pathname, 200);
    } catch (error) {
      if (!res.headersSent) res.writeHead(400, { 'content-type': 'text/plain' });
      res.end(String(error.message));
    }
  });
  // Crew rooms on the same port, where a local game looks for them.
  const rooms = crew ? (await import('../server/local.mjs')).attachCrew(server, { prefix: '/crew', ...(crew === true ? {} : crew) }) : null;
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { server, url, rooms, close: () => { rooms?.close(); return new Promise(resolve => server.close(resolve)); } };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 8123);
  const { url } = await startServer({ port, quiet: false, crew: await import('ws').then(() => true, () => false) });
  console.log(`Neon City is being served at ${url}/  (Ctrl+C to stop)`);
}
