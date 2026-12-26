// Loads one of the city's people into three.js in Node. There is no picture decoder here, so the
// one texture is left out; mesh, skeleton and clips are the real ones.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from '../js/GLTFLoader.js';

export const CHARACTERS = new URL('../assets/models/Characters/', import.meta.url);

export function glbJson(bytes) { return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))); }

export async function loadCharacter(file) {
  const bytes = readFileSync(new URL(file, CHARACTERS)), json = glbJson(bytes), rest = bytes.subarray(20 + bytes.readUInt32LE(12));
  for (const m of json.materials) delete m.pbrMetallicRoughness.baseColorTexture;
  delete json.textures; delete json.images;
  for (const key of ['extensionsUsed', 'extensionsRequired']) json[key] = json[key].filter(e => e !== 'EXT_texture_webp');
  let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]);
  const head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length + rest.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
  const all = new Uint8Array(Buffer.concat([head, text, rest]));
  return new GLTFLoader().parseAsync(all.buffer, '');
}
