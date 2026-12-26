# The people of the city

Makes `assets/models/Characters/NC7_*.glb`: 28 adults, 8-10k triangles, two draw calls, one 1024 px WebP
picture, clips Idle, Walk and Run. `generated.json` says who everybody is, what made them and with which options.

1. A portrait: one invented adult, whole body, arms slightly out, palms forward, plain grey wall, 3:4.
2. Image to 3D: low poly (18,000 polygons), textured, A-pose, rigged with a Mixamo skeleton and fingers.
3. `python tools/people/scan.py in.glb RAW NC7_Name_001 --photo portrait.png [options]` (numpy, scipy, Pillow, opencv).
   `--debug x.png` shows the model's face, the portrait where it was found, and the portrait.
4. `node tools/people/finish.mjs RAW` simplifies, compresses and writes into `assets/`.
5. Bump `ASSET_VERSION` (js/asset-version.js) and `CACHE_VERSION` (sw.js), run `npm test`.

| File | What it does |
|---|---|
| `scan.py` | Moves a generated figure onto the city's skeleton. `--bones` names bones a rig got wrong, `--stands` says where the person is when the wall is uneven |
| `repaint.py` | Lays the portrait's face over the smudged one, takes the studio light off, packs the picture anew with the head larger than life |
| `retarget.py` | The skeleton (old bone names) and its clips: standing, walk, run and the curl of the fingers are drawn here |
| `clips.py`, `clips.json` | Idle and Run of the earliest rig, as world rotations. Only the hang of the arms and the length of the run are still used |
| `finish.mjs` | Triangle budget per part, joining, WebP, meshopt |
| `build.py` | Writes the glTF. Also the build of the earlier cast, below |

## The earlier cast

`build.py`, `cast.py`, `body.py`, `extras.py` and `sources.json` made the previous 23 people from CC0 MakeHuman data.
They still run: `python tools/people/build.py --assets PACKS --mpfb DATA --out RAW [name ...]`, with the data of
<https://github.com/makehumancommunity/mpfb2> (`src/mpfb/data`) and the packs makehuman_system_assets, skins01, skins02,
shirts01, pants01, skirts01, dress01, suits01, shoes01, hats01, glasses01 and hair01 from
<https://static.makehumancommunity.org/assets/assetpacks.html>. `body.py` refuses a file that names another licence than CC0.
