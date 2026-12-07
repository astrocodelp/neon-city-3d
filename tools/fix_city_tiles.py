#!/usr/bin/env python3
"""Repair the V2.1 city tiles written by "neon-split".

Each tile's glTF JSON has no "buffers" array and every bufferView has byteOffset 0,
so three.js GLTFLoader throws on load (json.buffers is undefined). The BIN chunk holds
the views back to back, each padded to 4 bytes, so the real offsets are the running sum.
This rewrites the JSON chunk only; the BIN bytes are untouched. Safe to run twice.
Usage: python3 tools/fix_city_tiles.py [--check] assets/city/tile_*.glb
"""
import json, struct, sys

def fix(path, check_only=False):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    jl, jt = struct.unpack('<II', b[12:20]); assert jt == 0x4E4F534A
    j = json.loads(b[20:20 + jl])
    rest = b[20 + jl:]
    bl, bt = struct.unpack('<II', rest[:8]); assert bt == 0x004E4942
    if 'buffers' in j and any(v.get('byteOffset', 0) for v in j['bufferViews'][1:]):
        return 'ok'
    off = 0
    for v in j['bufferViews']:
        v['byteOffset'] = off
        off += (v['byteLength'] + 3) // 4 * 4
    if off != bl:
        raise SystemExit(f'{path}: views sum {off} != BIN {bl}, not repairing')
    j['buffers'] = [{'byteLength': bl}]
    if check_only:
        return 'broken'
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
    open(path, 'wb').write(out)
    return 'fixed'

if __name__ == '__main__':
    chk = '--check' in sys.argv
    for p in [a for a in sys.argv[1:] if a != '--check']:
        print(p, fix(p, chk))
