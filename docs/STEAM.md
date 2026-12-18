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

## Development

```bash
# From the repository root; the browser game needs neither command.
npm run desktop:install   # installs Electron and the optional Steamworks package in desktop/
npm run desktop           # opens the local game in Electron
NEON_NO_STEAM=1 npm run desktop
```

Useful environment switches:

- `NEON_FULLSCREEN=1` starts fullscreen.
- `NEON_NO_STEAM=1` skips Steamworks initialization.
- `NEON_STEAM_OVERLAY=1` calls `electronEnableSteamOverlay()` before the app is ready.
- `STEAM_APP_ID=480` overrides the app ID while testing.

## Build

```bash
npm run dist:desktop
```

`desktop/build.cjs` copies `index.html`, the root stylesheets, `js/`, `utils/`, `assets/`,
`data/` and `steam_appid.txt` into `desktop/game/`, then electron-builder writes to `release/`. The generated
`desktop/game/` and `release/` directories are git-ignored.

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
5. Download the [Steamworks SDK](https://partner.steamgames.com/doc/sdk) on the upload machine. Its
   `tools/ContentBuilder` directory contains SteamCMD and the upload scripts.

### Build the depot content

Run on each target OS (or a CI runner for that OS):

```bash
STEAM_APP_ID=YOUR_APP_ID npm run dist:desktop
```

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

1. Copy the templates in `steam/` to `app_build.vdf`, `depot_windows.vdf`, `depot_macos.vdf` and
   `depot_linux.vdf`. Replace the AppID, depot IDs and absolute content paths. Leave `setlive`
   empty for the first upload so the build is not public.
2. From the SDK `tools/ContentBuilder` directory, run SteamCMD with a build account that has
   **Edit App Metadata** and **Publish App Changes To Steam** permissions. Examples:

   ```bash
   # Windows
   builder\\steamcmd.exe +login YOUR_BUILD_ACCOUNT +run_app_build C:\\path\\to\\steam\\app_build.vdf +quit

   # macOS
   ./builder_osx/steamcmd +login YOUR_BUILD_ACCOUNT +run_app_build /absolute/path/to/steam/app_build.vdf +quit

   # Linux
   ./builder_linux/steamcmd +login YOUR_BUILD_ACCOUNT +run_app_build /absolute/path/to/steam/app_build.vdf +quit
   ```

   Steam Guard will prompt on first login. Do not put the password in a committed script.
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