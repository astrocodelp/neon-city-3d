# Third-party code

The game's own code is MIT-licensed (see [LICENSE](LICENSE)). It ships with the third-party
code listed below, which keeps its own license. Asset credits are in [CREDITS.md](CREDITS.md).

## Shipped to the browser

| Component | Files in this repo | Version | License | License text |
|---|---|---|---|---|
| three.js | `js/three.module.js` (minified ES module) | r160 | MIT | [vendor/LICENSE.three.txt](vendor/LICENSE.three.txt) |
| three.js GLTFLoader addon | `js/GLTFLoader.js` | r160 | MIT | [vendor/LICENSE.three.txt](vendor/LICENSE.three.txt) |
| three.js MeshoptDecoder addon | `js/meshopt_decoder.module.js` (decodes meshopt-compressed GLBs; WebAssembly, needs `'wasm-unsafe-eval'` in the CSP) | r160 (meshoptimizer 0.18) | MIT | [vendor/LICENSE.three.txt](vendor/LICENSE.three.txt) |
| three.js PointerLockControls addon | `js/PointerLockControls.js` (modified: pointer-lock refusal is handled as a recoverable UI event; imports `./three.module.js`) | r160 | MIT | [vendor/LICENSE.three.txt](vendor/LICENSE.three.txt) |
| three.js SkeletonUtils and BufferGeometryUtils addons | `utils/SkeletonUtils.js`, `utils/BufferGeometryUtils.js` | r160 | MIT | [vendor/LICENSE.three.txt](vendor/LICENSE.three.txt) |

three.js is Copyright © 2010-2023 three.js authors. The vendored files are not edited, except
for the `js/PointerLockControls.js` wrapper noted above.

## Development only (not shipped)

These are installed by `npm ci` for linting, or on demand for the browser tests. None of them
are loaded by the game.

| Tool | Used for | License |
|---|---|---|
| ESLint, `@eslint/js` | `npm run lint` | MIT |
| `globals` | ESLint global definitions | MIT |
| Playwright (installed separately) | `npm run test:e2e` browser harnesses | Apache-2.0 |
| `@gltf-transform/core`, `extensions`, `functions`, `meshoptimizer`, `sharp` | `tools/optimize-assets.mjs`, `tools/extract-trees.mjs`, `tools/people/finish.mjs` (asset pipeline) | MIT / MIT / MIT / MIT / Apache-2.0 |
| NumPy, SciPy, Pillow, opencv-python | `tools/people/build.py` (builds the characters) | BSD / BSD / MIT-CMU / Apache-2.0 |
| `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` | Optional Android wrapper (`android/`, `www/` staging) | MIT |
| Expo, React Native, `react-native-webview`, EAS CLI | Optional cloud Android shell (`mobile-expo/`) and build service | MIT |
| gitleaks (CI only) | Secret scanning | MIT |

## Browser platform APIs

- **Chrome built-in AI (Gemini Nano, Prompt API).** `js/gemini.js` calls the browser's
  `LanguageModel` API when it is available. The model is downloaded and run by Chrome on the
  player's device under Google's terms. No model weights are included in this repository.

## Desktop/Steam only (not shipped to the browser)

| Component | Used for | License |
|---|---|---|
| Electron | Optional desktop shell and local AI bridge | MIT |
| `node-llama-cpp` / llama.cpp | Optional local GGUF inference in the desktop utility process | MIT |
| DeepSeek-R1-Distill-Qwen-7B Q4_K_M GGUF | Optional on-device story model, downloaded explicitly with `npm run ai:model` | MIT (DeepSeek weights); Qwen2.5 base model Apache-2.0 |
| Gemma 4 E2B QAT Q4_0 GGUF | Optional on-device story model, downloaded explicitly with `npm run ai:model:gemma` | Apache-2.0 |

Neither model is in git. Base desktop/Steam packages do not include them; players install each one
as its own optional free DLC/model depot. Standalone test packages (`npm run dist:desktop:ai`)
include whichever catalog models are present in `models/` (limit with `NEON_BUNDLE_LOCAL_AI_MODELS`).
Each standalone package and model depot includes the matching license and notice files:

- DeepSeek: `LICENSE.deepseek.txt` (MIT), `LICENSE.qwen.txt` (Apache 2.0), `NOTICE.deepseek.txt`.
- Gemma: `LICENSE.gemma.txt` (Apache 2.0), `NOTICE.gemma.txt`.

The Steam UI names the active model **DeepSeek R1 7B** or **Gemma 4 E2B** (or **local AI**), never
Gemini Nano. The exact model files and checksums are in `desktop/model-catalog.cjs`.
