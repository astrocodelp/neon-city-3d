# Desktop and Steam release guide

Neon City stays a static browser game. The optional Steam package is an Electron shell around the
same `index.html`, `js/` and `assets/` files; there is no game build step and the Vercel deployment
is unchanged.

## What is included

| Piece | Location | Purpose |
|---|---|---|
| Desktop shell | `desktop/main.cjs` | Secure `BrowserWindow` (`contextIsolation`, no Node in the page), F11 / Alt+Enter fullscreen, external links open in the system browser |
| Preload bridge | `desktop/preload.cjs` | Exposes only `window.neonDesktop.steam` (`available`, `unlock`, `setRichPresence`) |
| Platform rules | `js/platform.js` | No-op in browsers; maps the eight in-game achievements to Steam API names and builds rich-presence text |
| Packaging | `desktop/electron-builder.json`, `desktop/build.cjs` | Copies the static game into the desktop package and builds Windows NSIS, macOS DMG and Linux AppImage artifacts |
| App ID | `steam_appid.txt` | Development placeholder only |

The game continues to run when Electron, Steam, or `steamworks.js` is missing. `?debug` exposes the
platform object as `window.__nc.platform` for checking `available` and mapped achievement calls.

For the offline AI plan, see [Local AI in the Steam build](STEAM_LOCAL_AI.md). Short version: Chrome's
Gemini Nano cannot be bundled as a supported Steam dependency; the Steam implementation supports two
explicitly redistributable models, **DeepSeek R1 7B** and **Gemma 4 E2B**, through a local runtime,
each delivered as its own optional free DLC so the base download stays small. The browser build keeps
the Chrome Prompt API.

## Development

```bash
# From the repository root; the browser game needs neither command.
npm run desktop:install   # installs Electron, electron-builder, steamworks.js and node-llama-cpp
npm run desktop           # opens the local game in Electron
NEON_NO_STEAM=1 npm run desktop
npm run ai:model          # optional: download DeepSeek R1 7B (4.68 GB)
npm run ai:model:gemma    # optional: download Gemma 4 E2B (3.35 GB)
npm run ai:models         # optional: download both models
npm run dist:desktop:ai   # standalone macOS/Windows/Linux package with available models bundled
```

Useful environment switches:

- `NEON_FULLSCREEN=1` starts fullscreen.
- `NEON_NO_STEAM=1` skips Steamworks initialization.
- `NEON_STEAM=1` forces Steamworks initialization outside the Steam client (for development with
  Steam running). Normally the shell only initializes Steamworks when Steam launches the game, which
  avoids the native API quitting the app to relaunch it through Steam.
- `NEON_STEAM_OVERLAY=1` calls `electronEnableSteamOverlay()` before the app is ready.
- `STEAM_APP_ID=480` overrides the app ID while testing.
- `NEON_LOCAL_AI_MODEL=/path/to/model.gguf` uses a specific local AI model. Without it, the shell
  looks in `models/` in development, `resources/models/` in a packaged app, and `<game>/models/` for
  an installed DLC model. `NEON_LOCAL_AI_PREFER=deepseek|gemma` chooses which installed model wins
  when both DLC models are present (default DeepSeek).
- `NEON_NO_LOCAL_AI=1` disables local AI. `NEON_LOCAL_AI_MODEL_NAME`, `NEON_LOCAL_AI_CONTEXT`,
  `NEON_LOCAL_AI_MAX_TOKENS` and `NEON_LOCAL_AI_TIMEOUT_MS` tune the local handler.
- `NEON_DEBUG=1` opens the game with `?debug` for local testing.
- `NEON_AI_DLC_APP_ID_DEEPSEEK` and `NEON_AI_DLC_APP_ID_GEMMA` override the two AI DLC AppIDs at
  runtime. At build time, `STEAM_DLC_APP_ID_DEEPSEEK` / `STEAM_DLC_APP_ID_GEMMA` (or
  `STEAM_DEPOT_MODEL_DEEPSEEK` / `STEAM_DEPOT_MODEL_GEMMA`) are written to `desktop/ai-config.json`
  for the install buttons. The old `NEON_AI_DLC_APP_ID`, `STEAM_DLC_APP_ID` and `STEAM_DEPOT_MODEL`
  variables remain legacy aliases for the Gemma DLC. `NEON_BUNDLE_LOCAL_AI=1` is the
  standalone-build equivalent of `npm run dist:desktop:ai`; set
  `NEON_BUNDLE_LOCAL_AI_MODELS=deepseek` or `gemma` to bundle only one model.

Local AI is off when no model file exists or `node-llama-cpp` is unavailable. When a model is
present, Electron 45 exposes the standard `LanguageModel` API to the renderer and a utility process
runs the active model locally. The renderer labels it with the configured model name (DeepSeek R1 7B
or Gemma 4 E2B), loads it only after a click, and keeps the scripted story as fallback. The model
can come from either optional DLC install folder, a standalone AI package, or the development
`models/` folder. See [Local AI in the Steam build](STEAM_LOCAL_AI.md).

## Build

```bash
npm run dist:desktop       # base game: no AI model bundled
npm run dist:desktop:ai    # standalone test build: model bundled from models/
```

`desktop/build.cjs` copies `index.html`, the root stylesheets, `js/`, `utils/`, `assets/`,
`data/` and `steam_appid.txt` into `desktop/game/`, then electron-builder writes to `release/`. The
generated `desktop/game/`, `desktop/models/`, `desktop/ai-config.json` and `release/` paths are
git-ignored. The base build does not bundle a model; each model is delivered as its own optional
DLC. The standalone AI build copies the catalog models present in `models/` into `resources/models/`
for local testing only (use `NEON_BUNDLE_LOCAL_AI_MODELS` to limit it to one model).

Build each operating system on that operating system (or a CI runner for it). Steamworks is a
native module, so a Windows depot needs a Windows build, a macOS depot a macOS build, and so on.
macOS distribution additionally needs a Developer ID signature and notarization; Windows needs a
code-signing certificate for a clean SmartScreen reputation.

## SteamPipe upload

The short version is: create the app in Steamworks, define depots and launch options, build the
unpacked game on each OS, then upload those folders with the SDK's `ContentBuilder` tool.

### One-time Steamworks setup

1. Join [Steamworks](https://partner.steamgames.com/) as a partner, pay the Steam Direct fee for the
   app, and complete the identity, tax and bank paperwork.
2. Create the app and note its **AppID**. Replace `steam_appid.txt` with that ID before packaging.
   **480 is Valve's Spacewar test app and must not be shipped.** `STEAM_APP_ID` can also be set at
   build time; `desktop/build.cjs` writes it into the package.
3. In **General Installation Settings**, add launch options:
   - Windows: `Neon City.exe` in the Windows depot root.
   - macOS: `Neon City.app` (preferred) or `Neon City.app/Contents/MacOS/Neon City`.
   - Linux: the executable in the Linux depot root.
4. In **Depots**, create Windows, macOS and Linux depots (or one all-OS depot). Note their depot IDs.
   Add those depots to your Developer Comp package and publish the changes.
5. For the optional AI models, create **two free DLC** apps (one for DeepSeek R1 7B, one for
   Gemma 4 E2B) and note their AppIDs. Create a depot associated with each DLC; Steam uses each DLC
   AppID as its depot ID. Build the base app with `STEAM_DLC_APP_ID_DEEPSEEK=<DeepSeek DLC AppID>`
   and `STEAM_DLC_APP_ID_GEMMA=<Gemma DLC AppID>` so the install buttons know which DLC to open.
   (The old singular `STEAM_DLC_APP_ID` is a legacy alias for Gemma.)
6. Download the [Steamworks SDK](https://partner.steamgames.com/doc/sdk) on the upload machine. Its
   `tools/ContentBuilder` directory contains SteamCMD and the upload scripts.

### Build the depot content

Run on each target OS (or CI runners for all three):

```bash
STEAM_APP_ID=YOUR_APP_ID npm run dist:desktop
```

Or build and stage all three depot folders on one machine:

```bash
STEAM_APP_ID=YOUR_APP_ID \
STEAM_DEPOT_WINDOWS=YOUR_WINDOWS_DEPOT_ID \
STEAM_DEPOT_MACOS=YOUR_MACOS_DEPOT_ID \
STEAM_DEPOT_LINUX=YOUR_LINUX_DEPOT_ID \
npm run steam:build
```

`steam:build` runs electron-builder with `--dir` for macOS (Apple Silicon), Windows x64 and Linux
x64, then `steam/prepare.mjs` stages the output into `steam/content/<platform>/` and renders
ready-to-use VDFs into `steam/generated/`. Run `npm run steam:prepare` alone to restage after a
per-OS build, or set `STEAM_WINDOWS_DIR`, `STEAM_MACOS_DIR` / `STEAM_LINUX_DIR` for a different
architecture. Without depot IDs it uses harmless local placeholders; the checked-in `480` AppID is
also only for local checks. The cross-platform `steam:build` intentionally excludes the AI model
and DLC environment because native `node-llama-cpp` binaries must be built on each target OS.

For the optional AI models, build the base depots per OS, then stage either or both model depots on
the upload machine with the real DLC AppIDs:

```bash
STEAM_APP_ID=YOUR_APP_ID \
STEAM_DEPOT_WINDOWS=... STEAM_DEPOT_MACOS=... STEAM_DEPOT_LINUX=... \
STEAM_DEPOT_MODEL_DEEPSEEK=YOUR_DEEPSEEK_DLC_APP_ID \
STEAM_DEPOT_MODEL_GEMMA=YOUR_GEMMA_DLC_APP_ID \
STEAM_MODEL_DIR=/path/to/models \
npm run steam:prepare
```

This adds `steam/content/model-deepseek/models/` and `steam/content/model-gemma/models/`, renders
`depot_model_deepseek.vdf` and `depot_model_gemma.vdf`, and includes the requested depots in
`app_build.vdf`. Each model depot installs into `<game install>/models/`; the game finds it on the
next launch. Omit one ID to stage only that model. If both are omitted, no model depot is staged.
`STEAM_DEPOT_MODEL` remains a legacy alias for the Gemma depot.

Use the **unpacked** output as depot content, not the NSIS/DMG/AppImage installers:

| Depot | Folder to upload |
|---|---|
| Windows | `release/win-unpacked/` |
| macOS | `release/mac-arm64/Neon City.app` (or `release/mac/` for Intel) |
| Linux | `release/linux-unpacked/` |

Copy the Steamworks redistributable binaries required by `steamworks.js` from the SDK's
`redistributable_bin` into the app layout (for example `steam_api64.dll` beside the Windows
executable, `libsteam_api.dylib` in the macOS app, `libsteam_api.so` beside the Linux executable),
as described in the SDK and `steamworks.js` docs.

### Upload

1. Use the generated `steam/generated/app_build.vdf` and `depot_*.vdf` from `npm run steam:build`
   (plus `npm run steam:prepare` with `STEAM_DEPOT_MODEL_DEEPSEEK` / `STEAM_DEPOT_MODEL_GEMMA` for
   the optional AI DLCs). They already contain your AppID, depot IDs and absolute content paths, and
   `setlive` is empty so the first upload is not public. Associate each model depot with its free
   DLC in Steamworks. If you prepare VDFs by hand instead, copy the `steam/*.example` templates and
   replace the placeholders.
2. From the SDK `tools/ContentBuilder` directory, run SteamCMD with a build account that has
   **Edit App Metadata** and **Publish App Changes To Steam** permissions. Examples:

   ```bash
   # Windows
   builder\\steamcmd.exe +login YOUR_BUILD_ACCOUNT +run_app_build C:\\path\\to\\steam\\generated\\app_build.vdf +quit

   # macOS
   ./builder_osx/steamcmd +login YOUR_BUILD_ACCOUNT +run_app_build /absolute/path/to/steam/generated/app_build.vdf +quit

   # Linux
   ./builder_linux/steamcmd +login YOUR_BUILD_ACCOUNT +run_app_build /absolute/path/to/steam/generated/app_build.vdf +quit
   ```

   Steam Guard will prompt on first login. Do not put the password in a committed script. The
   generated VDFs were checked with the SDK's ContentBuilder: SteamCMD parses them and starts the
   depot build, then stops at `Access Denied` for an anonymous account. That is expected; use the
   authorized build account for the real upload.
3. In Steamworks, open **Builds**, confirm the upload and its depot manifests, then set it live on a
   private or beta branch first. Install it through the Steam client and test launch, saves, input,
   achievements, overlay and offline mode.
4. When the build is good, set it live on the `default` branch. Complete the store page, graphical
   assets, content survey, pricing and review checklist, then use **Publish** and Valve's release
   process to make the store page and default branch public.

See Valve's official [Uploading to Steam](https://partner.steamgames.com/doc/sdk/uploading),
[Builds](https://partner.steamgames.com/doc/store/application/builds) and
[Release Process](https://partner.steamgames.com/doc/store/releasing) docs.

## Steamworks setup

1. Replace `steam_appid.txt` with the real AppID. **480 is Valve's Spacewar test app and must not
   be shipped.** `STEAM_APP_ID` can override it at runtime.
2. Put the Steamworks SDK redistributables where `steamworks.js` expects them and install the
   optional dependency from `desktop/package.json`. Do not commit SDK binaries or partner secrets.
3. Create these achievements in the Steamworks partner site (API name → in-game milestone):

   | Steam API name | Unlock |
   |---|---|
   | `NEON_EXPLORER` | Visit all seven districts |
   | `NEON_CLOCKED_IN` | Work a shift at Signal Works |
   | `NEON_HOMEOWNER` | Buy an additional home |
   | `NEON_CONTRACT_CLOSER` | Finish three story contracts |
   | `NEON_STREET_PROFESSIONAL` | Complete five street jobs |
   | `NEON_GOOD_COMPANY` | Make choices with three contacts |
   | `NEON_ARCADE_REGULAR` | Score 250 in Pixel Arena |
   | `NEON_PRACTICE_PAYS` | Unlock the first perk |

   The game syncs any earned-but-unreported achievement on save, on the five-second platform
   tick, and when the desktop bridge is available. It never grants gameplay rewards.
4. Configure depots for the `release/` artifacts and test the Steam overlay with
   `NEON_STEAM_OVERLAY=1` on Windows.
5. Rich presence uses the key `status`; no localized rich-presence tokens are required.

## Saves and Steam Cloud

The game's canonical save is `localStorage` key `neon-city-save-v1`; graphics and other settings
also use localStorage. Electron stores Chromium profile data under `app.getPath('userData')`,
which defaults to:

| OS | Directory |
|---|---|
| Windows | `%APPDATA%/neon-city-desktop/Local Storage/` |
| macOS | `~/Library/Application Support/neon-city-desktop/Local Storage/` |
| Linux | `~/.config/neon-city-desktop/Local Storage/` |

For Steam Cloud, configure Auto-Cloud on the `Local Storage` directory (root
`WinAppDataRoaming` / `MacAppSupport` / `LinuxHome` with the path above), or add an explicit export
through the desktop bridge before shipping. Verify a save on one machine and a conflict on a
second before enabling Cloud for players. Saves remain local-first and the game is playable
offline.

## Release checklist

- [ ] Real AppID in `steam_appid.txt`; no Spacewar ID in a shipped depot.
- [ ] Steamworks SDK binaries are present in CI but not committed; achievements and Cloud tested
      against the real app.
- [ ] Windows/macOS/Linux artifacts boot offline, save, reload and quit cleanly.
- [ ] Installer icons, capsule art, screenshots and store copy prepared; no default Electron icon.
- [ ] Code signing and macOS notarization complete; Steam Deck/controller behavior checked.
- [ ] Asset and audio redistribution rights reviewed (the browser version does not by itself grant
      Steam distribution rights), plus third-party notices and privacy/store disclosures.
- [ ] `npm run verify` passes, and the desktop package is smoke-tested separately.

See [README.md](../README.md) for browser controls and the normal test workflow.