# Neon City

[![CI](https://github.com/astrocodelp/neon-city-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/astrocodelp/neon-city-3d/actions/workflows/ci.yml)

**An open-world neon city in a browser tab, with an AI story director.**

Someone bought your debt, and five people know where the money went. Neon City is a 3D
open-world crime story that runs in a browser with nothing to install. You walk and drive
through seven districts, talk to the people who run them, take on five heist contracts, and
decide who you rob and who you protect. The streets stream in around you as you move. Cars
follow an intelligent-driver traffic model through signalled junctions, and pedestrians walk
the sidewalks. Seventeen interiors open onto the street. A story director writes the city's
headlines, replies and heist briefs from what you have done. It uses Chrome's on-device
Gemini Nano when the browser has it and pre-written story content when it doesn't, so the game
always plays. Everything is plain JavaScript modules on three.js, with no build step.

### ▶ Play: **https://neon-city-3d-khaki.vercel.app/**

Best in desktop Chrome or Edge with hardware acceleration on. Phones and tablets get touch
controls.

---

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Walk | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Left stick |
| Sprint / jump | <kbd>Shift</kbd> / <kbd>Space</kbd> | **Jump** button |
| Look around | Mouse (pointer lock) or <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Right stick |
| Talk, enter or exit a door or car, do the objective | <kbd>E</kbd> | **Use / Car** |
| Talk to someone near a doorway | <kbd>T</kbd> | **Talk** |
| Drive | <kbd>W</kbd> / <kbd>S</kbd> accelerate and reverse, <kbd>A</kbd> / <kbd>D</kbd> steer, <kbd>Space</kbd> brake | Left stick drives, right stick steers, **Jump** brakes |
| Sidearm | <kbd>Q</kbd> equip or holster, <kbd>F</kbd> or left click fire, <kbd>R</kbd> reload | **Equip**, **Fire**, **Reload** |
| Use a room's service (work a shift, heal at the cafe, change the club lights) | <kbd>R</kbd> inside a venue | **Use** |
| Heist contracts | <kbd>H</kbd> open or close | **Heists** |
| Phone | <kbd>P</kbd> | **Phone** |
| Photo mode | <kbd>F2</kbd> | **Photo** |
| Save | <kbd>M</kbd> (also saves automatically) | **Save** |
| Menus | <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>1</kbd>–<kbd>9</kbd> pick (dialogue and contracts), <kbd>Enter</kbd> select | Tap |
| Help | <kbd>F1</kbd> or <kbd>?</kbd> | **Help** |
| Pause, close a panel, release the mouse | <kbd>Esc</kbd> (again to resume) | **Pause**, or a panel's Close button |
| Start or resume | <kbd>Enter</kbd> | **PLAY** (accepts the first contract and marks the route for a new player) |

If the browser declines mouse capture, the game keeps working with the keyboard alone: WASD to
move and the arrow keys to look.

### Controller

A standard-layout gamepad is picked up when you press a button. Left stick walks or steers, right stick looks, A interacts and confirms, B closes, X reloads or does the room task, Y equips, RT fires or accelerates, LT brakes and reverses, LB jumps or handbrakes, RB or L3 sprints, Start pauses, View opens the phone, R3 opens photo mode, D-pad up opens contracts and D-pad down skips a voicemail. In menus the D-pad moves and the right stick scrolls. Typing your own line in a conversation needs a keyboard.

## Features

- **A streamed 3D city.** 37 glTF city tiles across seven districts load and unload around the
  player, so the whole city is never in memory at once.
- **Five story heists.** Each contract has a fixer, a brief, objectives in the street and inside
  buildings, a getaway and a handover. The last task trips an alarm: take a car, lose every star and
  stop in the gold ring, then hand over unseen. An arrest during the getaway or handover resumes at
  the getaway; earlier, the contract starts over. A results screen rates the run Ghost (in time, no
  failures, no more stars than the alarm gave) or Clean (no failures, three stars at most), with a
  20% or 10% bonus on the first payout, or Loud. Contracts move your Trust, Prestige, Notoriety,
  Influence and Community.
- **A pause that holds the city.** Esc or the Pause button, an open panel or a conversation stops
  the clock, police, contracts and jobs. The pause screen also holds the graphics and sound
  settings.
- **Route guidance.** The minimap and markers lead you to the next objective, door, car or
  handover on the street grid.
- **Living streets.** Cars run on an intelligent-driver model with traffic signals and stop lines.
  Pedestrians follow baked sidewalk paths and react to what happens around them. A car you leave
  in a lane is cleared away once you are far off and not looking.
- **Driving.** Enter parked cars or take one from traffic. Driving has chassis collision, braking,
  safe-exit checks and a chase camera. Overlapping a car or wall no longer locks the controls:
  the chassis can drive back out of the contact.
- **Escalating police response.** From 2 stars, officers aim and fire pulse bursts with visible tracers; police helicopters with searchlights join at 4 stars and a second joins at 5. A hidden **Neon Input** app in the phone holds 12 repeatable cheat codes and a masked hint checklist — find it inside Progress.
- **Witness-based police response.** Patrol officers and cruisers need line of sight, only a few
  officers respond at once, and cruiser pursuits follow the road grid instead of cutting through
  buildings. Vehicle theft and gunfire can be missed or called in by a civilian, so a crime does
  not always mean stars.
- **Seventeen interiors** with their own services: work a shift at Signal Works, heal at the Nexus
  Cafe, rest at your apartment, change the lights at Violet Hour. Venue state is saved.
- **Phone.** It opens on a home screen of apps. Open Map for walking and driving directions to all four homes, and Contacts to see who has work for you and get a route to them. Open Homes to view and buy homes and change the sofa upholstery, rug, or wood finish. Finishes are free. Choose Furnish to preview and buy pieces, including beds, sofas, and TVs. Drag in the rotatable 3D room preview or use the floor plan. Choose Save placement to apply the draft. You can also rotate pieces in 90-degree steps or store them. Purchases and layouts save per home. Use E or R next to a purchased bed to sleep, a sofa to sit or stand, or a TV to toggle power. Use the remote next to a TV or from a sofa. Bracket keys change channels, and V faces the TV. Each channel has its own soundtrack or ambience. Adjust volume with the remote slider or minus and plus keys, and use M indoors near a TV or from the sofa to mute it. Each TV remembers its power, channel, volume and mute setting. On Pixel Arena, sit on a sofa and press G to play. Steer with A/D or the left and right arrows, and hold Space to pulse. You can also use the touch controls. Collect green cores, evade or clear drones, and try to beat your saved high score.
- **Shopping and inventory.** Find Daybreak Market, Prism Strand Salon, Ironcomb Barbershop, Meridian Motors, and the gear shop (letter A) from the phone Map. Press E at a door to enter or leave, E or R at a counter to shop, and T near workers for help. The Profile app has seven reorderable item slots, a hairstyle and beard portrait, owned cars, and traffic ticket history.
- **Traffic stops.** Officers can cite witnessed speeding, red-light running, and serious collisions. Pull over near the officer to pay a fine. Leaving the stop leads to a police pursuit.
- **Progress.** The phone tracks XP and achievements from exploration, conversations, contracts, street jobs, studio shifts, home purchases and Pixel Arena. Earn one skill point every 60 XP to unlock gameplay perks.
- **Photo mode.** F2 opens a separate free camera. Set the field of view, preview the city at another time of day outdoors, hide the HUD, and save a PNG. Closing photo mode restores the gameplay camera and lighting.
- **Changing city light.** Dawn, daylight, sunset and night blend through the in-game clock, including when you sleep.
- **Apartments.** Find your starter home (H) and Glassline Loft (L) on the minimap. Use the bed to recover, cook at the kitchen, switch the lighting, or save at the terminal. Tour any home for free. Juniper Flat ($425), Glassline Loft ($850), and Apex Suite ($1,400) can be bought from the phone or at their terminals.
- **Prism Casino.** Look for C on the minimap near Violet Hour. Enter the casino and press E at a table, or R anywhere inside, to play slots, blackjack or European roulette. The camera moves to the machine or table and the reels, cards, ball and chips play out there. Games use in-game cash, results are saved before anything moves, and open blackjack hands resume from your save.
- **Arcade sidearm and heat.** Non-graphic combat with range, cooldown and police attention. Walls
  stop shots.
- **An AI story director.** News, replies and heist briefs come from the current game state. See
  [How we used AI](#how-we-used-ai).
- **Saves and accessibility.** Progress saves in the browser. The game can be played with the
  keyboard only, has 44 px touch targets, labelled controls, focus management in every dialog,
  and a 320 px layout.

## System requirements

| | Minimum | Recommended |
|---|---|---|
| OS | Windows 10 64-bit, macOS 12+, Android 10+ | Windows 11, macOS 13+, Android 12+ |
| CPU | 4-core Intel i5 / Ryzen 3 / Apple A12 | 6-core Intel i5/i7 / Ryzen 5 / Apple M1 |
| RAM | 8 GB | 16 GB |
| GPU | WebGL 2-capable GPU, 2 GB VRAM | Dedicated GPU with 4–8 GB VRAM |
| Graphics | Low preset, 720p, 30 FPS target | High/Ultra preset, 1080p, 60 FPS target |
| Storage | 1 GB available | SSD with 1 GB available |
| Android GPU | Adreno 530, Mali-G71 or equivalent | Adreno 640+, Mali-G76+ or equivalent |

Optional AI packs (desktop app only) need 16 GB of RAM and more storage: 3.4 GB for Gemma 4 E2B or 4.7 GB for DeepSeek R1 7B.

## Run locally

There is nothing to build. The game is static files, but it must be served over HTTP because
ES modules and GLB fetches need an origin.

```bash
git clone https://github.com/astrocodelp/neon-city-3d.git
cd neon-city-3d
npm start                    # node tools/serve.mjs, http://127.0.0.1:8123/
# or, without Node:
python3 -m http.server 8123  # http://localhost:8123/
```

`npm start` needs only Node 22. It serves the same security headers as production
(`vercel.json`). The Python server works too but sends no headers.

Useful URL flags: `?debug` exposes `window.__nc` for inspection, and `?nogl` runs the full
simulation without drawing, which is useful on software-only WebGL.

## Desktop and Steam

The same static game can be packaged as a desktop app with the optional Electron shell in
`desktop/`. The browser build has no runtime dependencies and is unchanged.

```bash
npm run desktop:install  # once: Electron, electron-builder, optional steamworks.js/node-llama-cpp
npm run desktop         # play in the desktop shell
npm run ai:model        # optional: download DeepSeek R1 7B for offline desktop AI (4.68 GB)
npm run ai:model:gemma  # optional: download Gemma 4 E2B instead (3.35 GB)
npm run ai:models       # optional: download both models
npm run dist:desktop    # base Windows/macOS/Linux artifacts into release/
npm run dist:desktop:ai # standalone test package with the model bundled
npm run steam:build     # stage base depot folders + VDFs for SteamCMD
```

`js/platform.js` maps the eight in-game achievements to Steam and provides rich presence; it is a
no-op when the Steam bridge is absent. The package includes a secure preload bridge, optional
Steamworks initialization, fullscreen handling, Steam Cloud path guidance and SteamPipe depot
templates. See [docs/STEAM.md](docs/STEAM.md) for AppID replacement, achievement API names, depots,
SteamPipe upload, signing and the release checklist. The checked-in `steam_appid.txt` is the
Spacewar test ID and must not be shipped. The desktop build can run **DeepSeek R1 7B** or
**Gemma 4 E2B** locally through `node-llama-cpp`; Steam players get each model as its own optional
free DLC/model depot so the base download stays small. The browser build keeps Chrome's Prompt API.
The implementation and packaging plan is in [docs/STEAM_LOCAL_AI.md](docs/STEAM_LOCAL_AI.md).

## Mobile: PWA and Android

The browser build is also an installable **PWA** (manifest, service worker offline cache, maskable
icons, screenshots and mobile meta tags) and can be wrapped as an **Android app** with Capacitor.
Steam Link works with the desktop Steam build without a port; see [docs/MOBILE.md](docs/MOBILE.md)
for the PWABuilder checklist, Steam Link notes and release/signing guidance.

```bash
npm run mobile:build      # copy the static game into git-ignored www/
npm run android:sync      # mobile:build + Capacitor sync
npm run android:build     # debug APK (needs JDK 21 and the Android SDK)
npm run android:release   # release AAB (configure signing first)
npm run android:open      # open the project in Android Studio
```

Android uses the same static game and scripted story fallback; the desktop local-AI model DLCs are
not bundled in the mobile app. A thin Expo/EAS cloud-build shell lives in `mobile-expo/` and is
linked to both `stellarfirm.ai` and `stellarfirm-ai` Expo accounts; see
[docs/MOBILE.md](docs/MOBILE.md#expo--eas-cloud-build).

## Tests

```bash
npm ci                 # dev tools only (ESLint); the game has no runtime dependencies
npm run check          # node --check on every first-party JS file
npm run lint           # ESLint (vendored three.js code is excluded)
npm test               # node --test unit and integration suites
npm run test:e2e       # serves the repo and runs the Playwright boot smoke test
npm run test:e2e -- all                       # every browser harness in tests/*.cjs
npm run test:e2e -- pwa-browser               # PWA manifest, service worker and offline boot
npm run test:e2e -- browser-mobile            # phone touch controls and interiors
npm run test:e2e -- browser-keyboard-check    # one harness
```

The browser tests need Playwright and Chromium: `npm i --no-save playwright && npx playwright
install chromium`. Set `CHROME_PATH` to use another Chromium binary. CI runs check, lint, the
unit tests, the boot smoke test and a gitleaks secret scan on every push
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Architecture

Native ES modules, no bundler. `index.html` loads `js/game.js`, which wires together:

- **Session and UI**: input, focus, pointer lock and the contract journal.
- **Rules**: heists, routing, traffic, vehicles, combat and venues. These modules don't import
  three.js, so they run and are tested in Node.
- **Story and AI**: the director, Gemini Nano access and dialogue memory.
- **Rendering and world**: tile streaming, traffic and pedestrian views, interiors and markers.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the module layer map, the boot and frame
sequence diagrams, the AI fallback chain and the hosting headers.

## How we used AI

### AI in the pipeline (how the game was built)

| Stage | Tool / model | What it produced | Evidence |
|---|---|---|---|
| Coding agents | [StellarFirm.ai](https://stellarfirm.ai) coding agents running open models: Amazon Ergo 1.0, Qwen 4, Kimi | Most of the game code and tests, delivered as pull requests | Commit authors in `git shortlog -sn` (for example "Gamer Coder" and "StellarFirm Coder"), and the `stellarfirm/coder/*` pull request branches |
| Coding assistance | Astra 6.3 | Code changes reviewed and merged by the team | [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) |
| Planning, audits and implementation | Claude Opus 5.5 via Claude Code | The audit of gameplay, AI, performance, architecture and compliance; the win plan; implementation lanes (navigation data, routing, performance, tooling, docs) | Commits with the Claude Code trailer; [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) |
| Voices, sound effects and music | ElevenLabs | Character voices, dispatch and radio lines, sound effects and music, generated offline by scripts in `tools/` | [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) |
| Key art and cinematics | fal.ai | Title key art and story cinematics | [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) |

Every AI result is reviewed by a person and has to pass the automated tests before it is merged.
API keys for the generators are used only on the developer's machine. They are never committed or
shipped to the browser.

### AI in the game (what players see and hear)

| Feature | Model / tool | How it works | Fallback |
|---|---|---|---|
| Story director: city news, NPC replies, heist briefs | Chrome built-in **Gemini Nano** (Prompt API) in the browser; optional **DeepSeek R1 7B** or **Gemma 4 E2B** local model in the desktop build (two free DLCs on Steam) | `js/director.js` sends the current game state with a JSON schema. `js/gemini.js` validates every field and caps its length, and the text is rendered as text, never HTML. The source label says **GEMINI NANO**, **LOCAL AI** or **SCRIPTED** | Pre-written story content for every moment, so the game plays the same without the model |
| Voiced characters, police dispatch and Neon Radio | **ElevenLabs** voices, pre-generated as static audio | Lines are generated offline and shipped as audio files, so every player hears them without a key ([docs/AI_PIPELINE.md](docs/AI_PIPELINE.md)) | Text on screen |

The model only writes words. Rewards, prices, dialogue choices and heist steps are decided by
deterministic game rules (`js/heists.js`, `js/conversation-system.js`), so AI output can't break
progress or hand out money.

**Built with ElevenLabs.** Neon City's character voices, dispatch calls, radio, sound effects and
music are made with ElevenLabs. See [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md) for the voices,
prompts and generation logs.

## Performance

Measured frame times by GPU, draw calls and the quality presets are in
[docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Reuse declaration

The hackathon window opened on 30 Nov 2026. The first commit in this repository is from
5 Dec 2026. These parts were brought in rather than written in the window, and are declared here:

- **three.js r160**, with its GLTFLoader, PointerLockControls, SkeletonUtils and
  BufferGeometryUtils addons (MIT). They are vendored unchanged, except for a small
  `js/PointerLockControls.js` wrapper. See [THIRD_PARTY.md](THIRD_PARTY.md).
- **A starting `index.html`** taken from an earlier `stellarfirm/coder/game-files` branch (commit
  `3e5cd49`, 5 Dec 2026).
- **The "neon-city-gl" 3D city**: 41 GLB models merged in commit `76b86a5` on 7 Dec 2026. The city
  tiles were exported by the team's "neon-split" V2.1 tile exporter.
- **Character models**, generated with Higgsfield (Seedream, Meshy) and finished by `tools/people`, and **vehicle GLB models**,
  which may come from a third-party CC0 pack and are still being checked; see [CREDITS.md](CREDITS.md).

Everything else was built in the window: the traffic simulation, street life, heists and
routing, the story director, interiors, vehicles, combat, tests, tooling and docs. The full
history is in `git log`.

## Credits

Made by **Signal Works / Astrocode**. Asset sources and their status are in
[CREDITS.md](CREDITS.md), and third-party code is in [THIRD_PARTY.md](THIRD_PARTY.md). Older
process notes (handover guide, roadmap, changelog) are in [docs/](docs/).

## License

The code is under the [MIT License](LICENSE). Third-party code keeps its own license
([THIRD_PARTY.md](THIRD_PARTY.md)). Asset licenses are listed in [CREDITS.md](CREDITS.md).
