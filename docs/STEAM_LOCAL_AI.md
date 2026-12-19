# Local AI in the Steam build

## Decision

Do **not** try to ship Chrome's Gemini Nano by copying its model files or bundling Chrome. The Steam
build should use an explicitly redistributable open-weight model instead. The best fit for this game is
**Gemma 4 E2B, QAT Q4_0 GGUF**, running locally through **node-llama-cpp** and Electron 45's local
AI handler. The browser build keeps Chrome's Gemini Nano Prompt API and its scripted fallback.

The desktop implementation is now in `desktop/local-ai.cjs` and `desktop/local-ai-core.cjs`.
It stays disabled unless a model file is present, so normal browser and desktop development are
unchanged. No model weights are checked into this repository. Windows/Linux packaging and real
Steam depot delivery are still release tasks.

## Local proof of concept

A throwaway macOS arm64 probe (not a shipped game feature) verified the critical integration on
2026-12-19:

- Electron `45.8.2` with `AIPromptAPI` and a utility-process `LanguageModelUtility` handler.
- `node-llama-cpp` `3.22.4` loading the exact 3.35 GB Gemma 4 E2B Q4_0 GGUF listed below.
- The renderer's standard `LanguageModel.availability()` returned `available` and `create()`
  succeeded. On the test Mac, the first model load took about 5.4 seconds and a later warm load
  about 1.3 seconds; a short JSON-schema-constrained prompt took about 0.9–1.4 seconds. The final
  probe returned a neon-noir line as valid JSON matching the requested schema.
- Loaded the actual `index.html?debug` game against the same handler. The existing `js/gemini.js`
  reached `mode: "ready"` and returned `source: "nano"` with a generated headline and body. No
  renderer code change was needed for the proof. The UI still said "Gemini Nano" at that stage,
  confirming that Steam-specific labels were required.
- After implementing the desktop shell, verified the real game with model discovery: the start screen
  showed `Gemma 4 E2B: ready to load from this computer`, the model did not load until the Enable
  button was clicked, the news source changed to `LOCAL AI`, and `generateJSON()` returned a generated
  headline/body with `source: "nano"` and no page errors.
- Built and launched the packaged macOS `.app` with the model in `resources/models`. The same lazy
  load, `LOCAL AI` label and generated story worked from the packaged app, with no page errors. This
  verifies the asar/unpacked native runtime layout on macOS.
- Verified the optional-DLC flow on macOS: a base package with no model showed **Install AI Pack**
  when given a DLC AppID, and a simulated `<game install>/models/` DLC folder was discovered on the
  next launch, loaded lazily, and generated a story with `source: "nano"` and no page errors.
- `node-llama-cpp` is ESM with top-level await, so a CommonJS handler must load it with
  `await import('node-llama-cpp')`, not `require()`.
- Electron's message content uses `{ type: 'text', value: '...' }`. The adapter must read that
  `value` field (and tolerate `text` for compatibility), including for `initialPrompts`, or prompts
  and system instructions will silently be empty.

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
Gemma (Google's open-weight family) and describe it accurately in the store, UI and AI disclosure.

## Recommended architecture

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
        ▼
Standalone: resources/models/gemma-4-E2B_q4_0-it.gguf
Steam DLC:  <game install>/models/gemma-4-E2B_q4_0-it.gguf
```

The renderer already uses the standard `LanguageModel` API in `js/gemini.js`, so the local AI
adapter can remain a desktop-only implementation detail. Browser behavior stays unchanged.

Use these constraints:

1. Upgrade the desktop shell to Electron 45 or newer and set
   `webPreferences.enableBlinkFeatures = 'AIPromptAPI'`. Keep `contextIsolation: true`,
   `sandbox: true` and `nodeIntegration: false`.
2. Fork an AI utility process and register it with `session.registerLocalAIHandler()`. Validate the
   caller's `securityOrigin` and only serve the game's own `file://` origin.
3. Load `node-llama-cpp` in the trusted process. Never expose Node, the model path or arbitrary IPC
   to the renderer. Unpack native binaries from asar.
4. Resolve the model from the app's read-only resources directory. Do not download it on first run.
   If the model or runtime is missing/incompatible, report `unavailable` and keep the scripted story.
   Do not load 3.35 GB of weights during game boot: the current `GeminiNano.init()` auto-enables an
   `available` model, so the desktop flow must opt in or lazily initialize on the first story request.
5. Implement `availability()`, `create()`, `prompt()`, `clone()` and `destroy()`. Map
   `responseConstraint` to `llama.createGrammarForJsonSchema()` so story responses stay structured.
6. Cap context (start at 4K), output tokens, queue depth and generation time. Keep the existing
   validation, text sanitization and gameplay fallback. Do not give model output direct game-state
   mutation or tool execution.
7. Make the UI label dynamic: browser = "Gemini Nano"; Steam = "Gemma 4 E2B (on-device)" or simply
   "On-device AI". Do not label Gemma output as Gemini Nano.

### Model choice

| Candidate | Download / footprint | Assessment |
| --- | --- | --- |
| **Gemma 4 E2B QAT Q4_0 GGUF** | 3.35 GB model file; about 4.5 GB runtime at 8K context in public estimates; roughly 5 GB+ with the game and Electron | **Recommended.** Good quality/size tradeoff, 128K architecture (use a 4K game context), Apache 2.0, official GGUF and node-llama-cpp support. |
| Gemma 4 E4B Q4_0 | Larger than E2B (about 4.5 GB weights; more RAM/VRAM) | Consider only as an optional higher-quality model after testing. |
| Gemma 3n E2B | About 2 GB-class effective model, but older toolchain | Fallback if Gemma 4 packaging or quality is unsuitable. |
| Gemini Nano copied from Chrome | Chrome-managed download, about 4 GB | **Not supported for redistribution.** |
| Cloud Gemini API | Small client, ongoing cost | Not offline; keys need protection, so it does not meet the "inside Steam" goal. |

The 3.35 GB figure is the actual size of Google's `gemma-4-E2B_q4_0-it.gguf`
(3,349,516,256 bytes; SHA-256 `fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634`).
Do not ship the separate multimodal projector unless the game needs image/audio input; text-only play
does not. Memory estimates include model weights and KV cache, not the game. Test 8 GB machines but
expect to recommend 16 GB RAM. CPU-only inference works, but generation latency and battery use will
vary; the scripted fallback must remain a first-class experience.

## Packaging and Steam delivery

### Development

- `node-llama-cpp` is an optional desktop dependency; the browser runtime has no new dependencies.
- `desktop/local-ai.cjs` is the Electron utility-process adapter. `desktop/local-ai-core.cjs` holds
  testable config, message conversion, runtime lifecycle and JSON-grammar logic. Tests cover
  availability, caller-origin rejection, lazy loading, system prompts, grammar constraints, cloning
  and cleanup.
- `npm run ai:model` downloads the exact GGUF into the git-ignored `models/` folder and verifies its
  size and SHA-256. It is never run automatically by install, tests or the game.
- `NEON_LOCAL_AI_MODEL=/path/to/model.gguf` overrides discovery. `NEON_LOCAL_AI_MODEL_NAME`,
  `NEON_LOCAL_AI_CONTEXT`, `NEON_LOCAL_AI_MAX_TOKENS` and `NEON_LOCAL_AI_TIMEOUT_MS` tune the
  desktop handler. `NEON_NO_LOCAL_AI=1` disables it.
- `npm run desktop` uses a model in the git-ignored `models/` folder. Ordinary desktop runs and the
  browser suite work without model files; the shell stays scripted.
- `npm run dist:desktop:ai` builds a standalone desktop package with the model bundled for local
  testing. Normal `npm run dist:desktop` builds do not bundle the model.

### Release: base game and optional model DLC

The base game and the 3.35 GB model are separate downloads:

1. Build the base Windows/macOS/Linux packages **on their own OS/CI runner** with
   `npm --prefix desktop run dist -- --dir`. These do not include the model. node-llama-cpp does not
   support cross-packaging, so the one-machine `npm run steam:build` is not AI-ready and clears the
   DLC/model environment variables.
2. Create a **free DLC** app in Steamworks and note its AppID. Steam uses the DLC AppID as its depot
   ID. Build the base app with `STEAM_DLC_APP_ID=<DLC AppID>` so `desktop/ai-config.json` records it;
   the renderer then shows an **Install AI Pack** button when the model is absent.
3. On the upload machine, stage the platform depots and the optional model depot:

   ```bash
   STEAM_APP_ID=YOUR_APP_ID \
   STEAM_DEPOT_WINDOWS=... STEAM_DEPOT_MACOS=... STEAM_DEPOT_LINUX=... \
   STEAM_DEPOT_MODEL=YOUR_DLC_APP_ID \
   STEAM_MODEL_DIR=/path/to/models \
   npm run steam:prepare
   ```

   This writes `steam/content/model/models/` and `steam/generated/depot_model.vdf`, and adds the
   model depot to `app_build.vdf`. The model depot installs into `<game install>/models/`, which the
   desktop shell discovers on the next launch. `STEAM_DEPOT_MODEL` is the DLC AppID; it is not a
   separate base-game depot.
4. Associate the model depot with the free DLC in Steamworks and add it to the appropriate package.
   Upload the generated VDFs with SteamCMD, set the build live on a private branch, and test both
   with and without the DLC installed.
5. The model depot includes `LICENSE.gemma.txt` and `NOTICE.gemma.txt`. SteamPipe chunks the 3.35 GB
   file, so an unchanged model is not downloaded again on every game patch.

Runtime discovery order is the explicit `NEON_LOCAL_AI_MODEL` path, standalone
`resources/models`, the development `models/` folder, then the DLC install folder `<game>/models`.
The renderer never receives the model path. The DLC install button opens `steam://install/<DLC AppID>`
through the main process; players can also install the free DLC from their Steam library.

Test Windows x64, macOS arm64 and Linux x64 independently: base install without the DLC, DLC
install and restart, model load, offline launch, memory pressure, generation timeout, Steam overlay
and fallback when the model depot is absent. Publish the model checksum and exact revision with each
release; do not silently swap models.

### License and store compliance

Gemma 4 is Apache 2.0. Include the license and any required notices with the distribution, retain
copyright/attribution notices, and mark modified files. Also include node-llama-cpp/llama.cpp and
Electron notices. Do not use Google branding to imply that the game is a Google product.

Steam treats runtime-generated story/dialogue as **Live-Generated AI**. In the Content Survey,
describe the exact model and the guardrails: offline inference, fixed prompts, output schema, field
length limits, HTML stripping, allowlisted gameplay effects, scripted fallback and no player-to-player
free text or image generation. Keep test evidence showing that malformed or unsafe output cannot
change game rules. The Steam disclosure must say **Gemma**, not "Gemini Nano", for the Steam build.

## Implementation order

1. **Done on macOS:** build a proof of concept with Electron 45, `node-llama-cpp`, and the E2B Q4_0
   model. Verify `LanguageModel.availability()`, session creation, plain text and JSON-schema output.
2. **Done:** add the desktop handler behind model discovery, leaving normal browser and desktop runs
   unchanged when no model is present.
3. **Done:** integrate honest labels, lazy loading, cleanup, error handling and tests. Verify the
   full `npm run verify` suite and desktop boot with no model present.
4. **Done on macOS:** verify the standalone packaged `.app`, then make the model an optional free
   DLC with a separate model depot and an in-game install hook. The base package showed the DLC
   install path, and a simulated `<game install>/models/` DLC folder was discovered and generated
   without rebundling the model into the app. Real Steam DLC delivery remains blocked on Steamworks
   verification.
5. Repeat the base and DLC install tests on Windows/Linux. Measure cold model load, first-token
   latency, tokens/second, peak RSS and a complete 20-minute play session on minimum-spec hardware.
   Tune context/output limits before shipping.

## Sources

- Electron: [Local AI Handler](https://electronjs.org/docs/latest/tutorial/local-ai-handler),
  [Electron 45 release](https://electronjs.org/blog/electron-45-0), and
  [LanguageModelPromptOptions](https://electronjs.org/docs/latest/api/structures/language-model-prompt-options)
  (`responseConstraint`).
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