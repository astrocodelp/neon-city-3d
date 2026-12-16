// Every relative link in the top-level docs must point at a file that exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// Docs written by other work lanes. Remove an entry once its file is committed.
const PENDING = new Set(['docs/AI_PIPELINE.md', 'docs/PERFORMANCE.md']);

const files = [
  ...readdirSync(root).filter(f => f.endsWith('.md')),
  ...readdirSync(join(root, 'docs')).filter(f => f.endsWith('.md')).map(f => 'docs/' + f),
];

test('relative markdown links resolve', () => {
  const broken = [];
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8').replace(/```[\s\S]*?```/g, '');
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(?:[a-z]+:|#)/i.test(target)) continue;
      const path = relative(root, join(root, dirname(file), decodeURIComponent(target.split('#')[0])));
      if (!existsSync(join(root, path)) && !PENDING.has(path)) broken.push(`${file} -> ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('README in-page anchors exist', () => {
  const text = readFileSync(join(root, 'README.md'), 'utf8');
  const slugs = new Set([...text.matchAll(/^#+\s+(.+)$/gm)].map(([, h]) =>
    h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-')));
  for (const [, anchor] of text.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(slugs.has(anchor), anchor);
});
