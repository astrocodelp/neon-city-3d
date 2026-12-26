# The people of the city

Builds `assets/models/Characters/NC7_*.glb`: 23 clothed adults, 7-10k triangles, two draw calls,
one 1024 px WebP picture, clips Idle, Walk and Run.

1. Download and unpack, each into its own empty folder:
   - the data of <https://github.com/makehumancommunity/mpfb2> (`src/mpfb/data`, CC0);
   - these packs from <https://static.makehumancommunity.org/assets/assetpacks.html>, over each other in
     one folder: makehuman_system_assets, skins01, skins02, shirts01, pants01, skirts01, dress01,
     suits01, shoes01, hats01, glasses01, hair01.
2. `python tools/people/build.py --assets PACKS --mpfb DATA --out RAW [name ...]` (numpy, scipy, Pillow, opencv).
3. `node tools/people/finish.mjs RAW` simplifies, compresses and writes into `assets/`.
4. Bump `ASSET_VERSION` (js/asset-version.js) and `CACHE_VERSION` (sw.js), run `npm test`.

| File | What it does |
|---|---|
| `cast.py` | Who everybody is: body, skin, hair, clothes, colours |
| `body.py` | Base mesh, body targets, clothes laid on the body, skin weights, licence check |
| `extras.py` | Dyes, brows and lashes painted on the skin, police cap, vest and belt |
| `build.py` | Puts one person together: hidden skin removed, one picture packed, glTF written |
| `retarget.py` | The skeleton (old bone names) and its clips: standing, walk, run and the curl of the fingers are drawn here |
| `clips.py`, `clips.json` | Idle and Run of the earlier rig, as world rotations. Only the hang of the arms and the length of the run are still used |
| `finish.mjs` | Triangle budget per part, joining, WebP, meshopt |
| `sources.json` | Every asset used, with author and pack (written by a full build) |

`body.py` refuses a file that names another licence than CC0. Some community packs hold such files.
