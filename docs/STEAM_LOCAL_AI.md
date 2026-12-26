# Local AI in the Steam build

## Decision

Do **not** try to ship Chrome's Gemini Nano by copying its model files or bundling Chrome. The Steam
build uses explicitly redistributable open-weight models through **node-llama-cpp** and Electron 45's
local AI handler. Two models are supported, each as its own optional free Steam DLC/model depot:

- **DeepSeek-R1-Distill-Qwen-7B, Q4_K_M GGUF** (MIT weights; Qwen2.5 base model Apache 2.0).
- **Gemma 4 E2B, QAT Q4_0 GGUF** (Apache 2.0).

The browser build keeps Chrome's Gemini Nano Prompt API and its scripted fallback. Base desktop and
Steam packages contain no model weights. Normal desktop development and the browser tests stay
scripted unless a model is installed.

The desktop implementation lives in `desktop/local-ai.cjs`, `desktop/local-ai-core.cjs` and
`desktop/model-catalog.cjs`. No model weights are checked into this repository. Windows/Linux
packaging and real Steam depot delivery are still release tasks.

## Test builds without DLCs

Valve's test AppID 480 cannot have DLCs. A package built with it (and `npm run desktop`) therefore shows
**Download** buttons for the same packs: `desktop/ai-download.cjs` fetches the file named in
`model-catalog.cjs` into the player's data folder (`models/`), goes on after a broken connection, checks
the size and SHA-256, and offers a restart. With a real AppID the buttons open the free Steam DLC instead,
once `STEAM_DLC_APP_ID_*` is set as described in `STEAM.md`.

## Local proof of concept

Verified on macOS arm64 (Electron `45.8.2`, `node-llama-cpp` `3.22.4`):

- Electron `45.8.2` with `AIPromptAPI` and a utility-process `LanguageModelUtility` handler.
- The renderer's standard `LanguageModel.availability()` returned `available` and `create()`
  succeeded. On the test Mac, the first Gemma 4 E2B load took about 5.4 seconds and a later warm
  load about 1.3 seconds; a short JSON-schema-constrained prompt took about 0.9–1.4 seconds. The
  final probe returned a neon-noir line as valid JSON matching the requested schema.
- Loaded the actual `index.html?debug` game against the same handler. The existing `js/gemini.js`
  reached `mode: "ready"` and returned `source: "nano"` with a generated headline and body. The UI
  still said "Gemini Nano" at that stage, confirming that Steam-specific labels were required.
- Verified the real game with model discovery: the start screen named the model, the model did not
  load until the Enable button was clicked, the news source changed to `LOCAL AI`, and
  `generateJSON()` returned a generated headline/body with `source: "nano"` and no page errors.
- Built and launched the packaged macOS `.app` with the model in `resources/models`. The same lazy
  load, `LOCAL AI` label and generated story worked from the packaged app, with no page errors. This
  verifies the asar/unpacked native runtime layout on macOS.
- Verified the optional-DLC flow on macOS: a base package with no model showed the install option
  when given a DLC AppID, and a simulated `<game install>/models/` DLC folder was discovered on the
  next launch, loaded lazily, and generated a story with `source: "nano"` and no page errors.
- `node-llama-cpp` is ESM with top-level await, so a CommonJS handler must load it with
  `await import('node-llama-cpp')`, not `require()`.
- Electron's message content uses `{ type: 'text', value: '...' }`. The adapter must read that
  `value` field (and tolerate `text` for compatibility), including for `initialPrompts`, or prompts
  and system instructions will silently be empty.

DeepSeek R1 7B notes:

- Downloaded `DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf` from the pinned Hugging Face repository and
  verified its size (`4683073504` bytes) and SHA-256
  (`731ece8d06dc7eda6f6572997feb9ee1258db0784827e642909d9b565641937b`).
- `DeepSeekChatWrapper` keeps reasoning segments out of the final answer. The game prompts pass
  `responsePrefix: '\n\n'` and temperature `0.6`; without the prefix the distill can spend the whole
  token budget in `<think>` and return empty text. Each prompt also resets the rolling chat history
  so one request cannot leak narration into the next.
- JSON-schema grammar constraints produce valid structured output. Small reasoning models can still
  narrate the prompt or the game rules, so `js/director.js` rejects meta text and keeps the curated
  scripted fallback.

This proves the API bridge, local model loading and structured output on one Apple Silicon machine.
It does **not** prove Windows/Linux packaging, low-spec performance, model quality in every scene, or
Steam depot behavior; those remain release tasks.

## Why not Gemini Nano?

- Chrome's Prompt API is a Chrome/Edge feature. Electron does not provide Chrome's model manager or
  model weights, and Google does not publish a supported way to redistribute the desktop Gemini Nano
  weights in an application depot.
- Copying `weights.bin` or the optimization-guide component out of a Chrome profile is not a stable
  or supportable distribution mechanism. It also would not provide Chrome's eligibility checks,
  updates, hardware fallback or licensing terms.
- Chrome's own model requirements are unsuitable as a hidden game dependency: Chrome downloads the
  model on demand and expects at least 22 GB of free profile-volume storage plus supported GPU/CPU
  hardware. A Steam game cannot guarantee that the player has Chrome, the model, or those conditions.
- Electron 45 explicitly says that it **does not bundle a model or inference engine**. It supplies a
  bridge from the renderer's `LanguageModel` API to an implementation chosen by the app.

The practical result is: **the actual Gemini Nano model is not a bundleable Steam dependency**. Use
the redistributable DeepSeek and/or Gemma GGUF models and describe the active model accurately in the
store, UI and AI disclosure.

## Architecture

```text
renderer (existing js/gemini.js, LanguageModel API)
        │ Electron 45 AIPromptAPI
        ▼
session.registerLocalAIHandler(utility process)
        │
        ▼
Electron LanguageModelUtility adapter
        │
        ▼
node-llama-cpp (main/utility process, never the sandboxed renderer)
        │
        ├─ DeepSeek DLC: <game install>/models/DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf
        └─ Gemma DLC:    <game install>/models/gemma-4-E2B_q4_0-it.gguf
```

The renderer already uses the standard `LanguageModel` API in `js/gemini.js`, so the local AI
adapter remains a desktop-only implementation detail. Browser behavior stays unchanged.

Use these constraints:

1. Upgrade the desktop shell to Electron 45 or newer and set
   `webPreferences.enableBlinkFeatures = 'AIPromptAPI'`. Keep `contextIsolation: true`,
   `sandbox: true` and `nodeIntegration: false`.
2. Fork an AI utility process and register it with `session.registerLocalAIHandler()`. Validate the
   caller's `securityOrigin` and only serve the game's own `file://` origin.
3. Load `node-llama-cpp` in the trusted process. Never expose Node, the model path or arbitrary IPC
   to the renderer. Unpack native binaries from asar.
4. Resolve one model from the app's read-only resources directory or the optional DLC install folder.
   Do not download it on first run. If the model or runtime is missing/incompatible, report
   `unavailable` and keep the scripted story. Do not load multi-GB weights during game boot: the
   desktop flow only reports availability and waits for a click.
5. Implement `availability()`, `create()`, `prompt()`, `clone()` and `destroy()`. Map
   `responseConstraint` to `llama.createGrammarForJsonSchema()` so story responses stay structured.
6. Cap context (start at 4K), output tokens, queue depth and generation time. Keep the existing
   validation, text sanitization and gameplay fallback. Do not give model output direct game-state
   mutation or tool execution.
7. Make the UI label dynamic: browser = "Gemini Nano"; desktop = the installed model's name
   ("DeepSeek R1 7B" or "Gemma 4 E2B") or "On-device AI". Never label local model output as Gemini
   Nano.

### Model choices

| Model | Download / footprint | Notes |
| --- | --- | --- |
| **DeepSeek-R1-Distill-Qwen-7B Q4_K_M GGUF** | 4.68 GB model file (4,683,073,504 bytes) | MIT weights; Qwen2.5 base model Apache 2.0. Reasoning distill needs `DeepSeekChatWrapper`, `responsePrefix: '\n\n'` and a JSON grammar. Higher memory use than Gemma. |
| **Gemma 4 E2B QAT Q4_0 GGUF** | 3.35 GB model file (3,349,516,256 bytes) | Apache 2.0. Official GGUF, smaller and faster; uses `Gemma4ChatWrapper` with reasoning disabled. |
| Gemma 4 E4B Q4_0 | Larger than E2B (about 4.5 GB weights; more RAM/VRAM) | Consider only as another optional model after testing. |
| Gemini Nano copied from Chrome | Chrome-managed download, about 4 GB | **Not supported for redistribution.** |
| Cloud Gemini API | Small client, ongoing cost | Not offline; keys need protection, so it does not meet the "inside Steam" goal. |

Exact file names, sizes, SHA-256 hashes, download URLs and license/notice metadata live in
`desktop/model-catalog.cjs`. Do not silently swap models. Test 8 GB machines for Gemma and expect
16 GB RAM for DeepSeek; CPU-only inference works, but generation latency and battery use vary. The
scripted fallback must remain a first-class experience.

## Packaging and Steam delivery

### Development

- `node-llama-cpp` is an optional desktop dependency; the browser runtime has no new dependencies.
- Packages leave out the CUDA builds (`@node-llama-cpp/*cuda*`, about 540 MB on Linux). Inference
  uses the CPU or Vulkan. Test on an NVIDIA machine before release.
- `desktop/local-ai.cjs` is the Electron utility-process adapter. `desktop/local-ai-core.cjs` holds
  testable config, message conversion, runtime lifecycle and JSON-grammar logic. Tests cover
  availability, caller-origin rejection, lazy loading, system prompts, grammar constraints, cloning,
  cleanup, both model wrappers and both DLC discovery paths.
- `npm run ai:model` downloads DeepSeek R1 7B; `npm run ai:model:gemma` downloads Gemma 4 E2B;
  `npm run ai:models` downloads both into the git-ignored `models/` folder and verifies each file's
  size and SHA-256. Nothing is downloaded automatically by install, tests or the game.
- `NEON_LOCAL_AI_MODEL=/path/to/model.gguf` overrides discovery with one exact file.
  `NEON_LOCAL_AI_PREFER=deepseek|gemma` picks which installed model to use when both are present
  (default `deepseek`). `NEON_LOCAL_AI_MODEL_NAME`, `NEON_LOCAL_AI_CONTEXT`,
  `NEON_LOCAL_AI_MAX_TOKENS` and `NEON_LOCAL_AI_TIMEOUT_MS` tune the desktop handler.
  `NEON_NO_LOCAL_AI=1` disables it.
- `npm run desktop` uses a model in the git-ignored `models/` folder. Ordinary desktop runs and the
  browser suite work without model files; the shell stays scripted.
- `npm run dist:desktop:ai` builds a standalone desktop package with the catalog models found in
  `models/` bundled for local testing. Set `NEON_BUNDLE_LOCAL_AI_MODELS=deepseek` or `gemma` to
  limit it to one model. Normal `npm run dist:desktop` builds do not bundle models.

### Release: base game and two optional model DLCs

The base game and each model are separate downloads. Create **two free DLC apps** in Steamworks and
note their AppIDs (Steam uses each DLC AppID as its depot ID).

1. Build the base Windows/macOS/Linux packages **on their own OS/CI runner** with
   `npm --prefix desktop run dist -- --dir`. These do not include a model. node-llama-cpp does not
   support cross-packaging, so the one-machine `npm run steam:build` is not AI-ready and clears the
   DLC/model environment variables.
2. Build the base app with both DLC AppIDs so `desktop/ai-config.json` records them:

   ```bash
   STEAM_DLC_APP_ID_DEEPSEEK=YOUR_DEEPSEEK_DLC_APP_ID \
   STEAM_DLC_APP_ID_GEMMA=YOUR_GEMMA_DLC_APP_ID \
   STEAM_AI_PREFERRED_MODEL=deepseek \
   npm --prefix desktop run dist -- --dir
   ```

   The renderer then shows an install button for each configured DLC when no model is installed.
   `STEAM_DLC_APP_ID` / `STEAM_DEPOT_MODEL` remain legacy aliases for the Gemma DLC only.
3. On the upload machine, stage the platform depots and either or both optional model depots:

   ```bash
   STEAM_APP_ID=YOUR_APP_ID \
   STEAM_DEPOT_WINDOWS=... STEAM_DEPOT_MACOS=... STEAM_DEPOT_LINUX=... \
   STEAM_DEPOT_MODEL_DEEPSEEK=YOUR_DEEPSEEK_DLC_APP_ID \
   STEAM_DEPOT_MODEL_GEMMA=YOUR_GEMMA_DLC_APP_ID \
   STEAM_MODEL_DIR=/path/to/models \
   npm run steam:prepare
   ```

   This writes `steam/content/model-deepseek/models/` and
   `steam/content/model-gemma/models/`, renders `steam/generated/depot_model_deepseek.vdf` and
   `depot_model_gemma.vdf`, and adds the requested depots to `app_build.vdf`. Omit one ID to stage
   only that one model. Each model depot installs into `<game install>/models/`, which the desktop
   shell discovers on the next launch. `STEAM_DEPOT_MODEL` remains a legacy alias for the Gemma
   depot. `STEAM_DLC_APP_ID_DEEPSEEK` / `STEAM_DLC_APP_ID_GEMMA` are also accepted as fallbacks.
4. Associate each model depot with its free DLC in Steamworks and add them to the appropriate
   package. Upload the generated VDFs with SteamCMD, set the build live on a private branch, and
   test all four states: no DLC, DeepSeek only, Gemma only, and both installed.
5. Each model depot includes its own license and notice files: DeepSeek has
   `LICENSE.deepseek.txt`, `LICENSE.qwen.txt` and `NOTICE.deepseek.txt`; Gemma has
   `LICENSE.gemma.txt` and `NOTICE.gemma.txt`. SteamPipe chunks each multi-GB file, so unchanged
   models are not downloaded again on every game patch.

Runtime discovery order is: explicit `NEON_LOCAL_AI_MODEL`; otherwise
`NEON_LOCAL_AI_PREFER`/`preferredModel`; standalone `resources/models`; the development `models/`
folder; then the DLC install folder `<game>/models`. When both models are installed and no
preference is set, DeepSeek is chosen first and Gemma is the fallback. The renderer never receives
the model path. Each install button opens `steam://install/<DLC AppID>` through the main process;
players can also install either free DLC from their Steam library.

Test Windows x64, macOS arm64 and Linux x64 independently: base install without a DLC, each DLC
installed alone, both DLCs installed, model load, offline launch, memory pressure, generation
timeout, Steam overlay and fallback when a model depot is absent. Publish each model checksum and
exact revision with each release; do not silently swap models.

### License and store compliance

DeepSeek R1 weights are MIT; the Qwen2.5 base model is Apache 2.0. Gemma 4 is Apache 2.0. Include
the applicable license and required notices with each distribution, retain copyright/attribution
notices, and mark modified files. Also include node-llama-cpp/llama.cpp and Electron notices. Do not
use DeepSeek, Qwen or Google branding to imply endorsement or that the game is their product.

Steam treats runtime-generated story/dialogue as **Live-Generated AI**. In the Content Survey,
describe the exact model(s) and the guardrails: offline inference, fixed prompts, output schema,
field length limits, HTML stripping, allowlisted gameplay effects, scripted fallback and no
player-to-player free text or image generation. Keep test evidence showing that malformed or unsafe
output cannot change game rules. The Steam disclosure must name **DeepSeek** and **Gemma**, not
"Gemini Nano".

## Implementation order

1. **Done on macOS:** build a proof of concept with Electron 45, `node-llama-cpp`, and the E2B Q4_0
   Gemma model. Verify `LanguageModel.availability()`, session creation, plain text and
   JSON-schema output.
2. **Done:** add the desktop handler behind model discovery, leaving normal browser and desktop runs
   unchanged when no model is present.
3. **Done:** integrate honest labels, lazy loading, cleanup, error handling and tests. Verify the
   full `npm run verify` suite and desktop boot with no model present.
4. **Done on macOS:** verify the standalone packaged `.app`, then make the model an optional free
   DLC with a separate model depot and an in-game install hook.
5. **Done on macOS:** add DeepSeek R1 7B as a second optional model/DLC, with the DeepSeek chat
   wrapper, blank response prefix, JSON grammar and meta-text rejection. The standalone packaged
   `.app` with the DeepSeek model was rechecked: it showed `DeepSeek R1 7B`, loaded lazily after a
   click, and `generateJSON()` returned a generated headline/body with `source: "nano"` and no page
   errors.
6. Repeat the base and both-DLC install tests on Windows/Linux. Measure cold model load, first-token
   latency, tokens/second, peak RSS and a complete 20-minute play session on minimum-spec hardware
   for both models. Tune context/output limits before shipping. Real Steam DLC delivery remains
   blocked on Steamworks verification.

## Sources

- Electron: [Local AI Handler](https://electronjs.org/docs/latest/tutorial/local-ai-handler),
  [Electron 45 release](https://electronjs.org/blog/electron-45-0), and
  [LanguageModelPromptOptions](https://electronjs.org/docs/latest/api/structures/language-model-prompt-options)
  (`responseConstraint`).
- DeepSeek: [DeepSeek-R1-Distill-Qwen-7B](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-7B),
  [GGUF quantization](https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF).
- Qwen: [Qwen2.5 license](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct).
- Google: [Gemma 4 overview](https://ai.google.dev/gemma/docs/core), [Gemma 4 Apache 2.0 license](https://ai.google.dev/gemma/apache_2),
  [Gemma 4 GGUF / llama.cpp instructions](https://ai.google.dev/gemma/docs/integrations/llamacpp),
  and the exact [QAT Q4_0 model files](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf).
- node-llama-cpp: [Electron support](https://node-llama-cpp.withcat.ai/guide/electron) and
  [Gemma 4 support](https://node-llama-cpp.withcat.ai/blog/v3.19-gemma-4).
- Chrome: [Prompt API](https://developer.chrome.com/docs/ai/prompt-api), [hardware requirements](https://developer.chrome.com/docs/ai/get-started),
  and [Prompt API polyfill](https://developer.chrome.com/docs/ai/prompt-api-polyfill) (local backend
  alternative).
- Steamworks: [Content Survey / Live-Generated AI](https://partner.steamgames.com/doc/gettingstarted/contentsurvey)
  and [DLC depots and on-demand installation](https://partner.steamgames.com/doc/store/application/dlc).
