# Neon City architecture

Neon City is a static web game: `index.html`, `game.css`, native ES modules in `js/` and glTF
binaries in `assets/`. There is no bundler and no framework. The browser loads
`index.html`, which loads `js/game.js` as a module, and the import graph below does the rest.
Vercel serves the same files with the headers in `vercel.json`.

This page describes the code as of December 2026. `js/game.js` is still the composition root
and the frame loop. The plan is to split it into `core/`, `player/`, `ui/` and `app/` modules,
and this page will be updated when that lands.

The optional Steam package is not part of the browser module graph. `desktop/main.cjs` loads the
same static files in Electron, `desktop/preload.cjs` exposes a narrow `window.neonDesktop` bridge,
and `js/platform.js` turns native Steam calls into no-ops when that bridge is absent. Gameplay,
saves and tests do not depend on Electron or Steamworks.

## Module layer map

Arrows point from the importing module to the module it imports. They come from the `import`
statements in `js/`. Modules in the **Rules** layer import no three.js, so they run unchanged
in Node and are covered by the `node --test` suites.

```mermaid
flowchart TB
  html["index.html"] --> game["js/game.js<br/>composition root + frame loop"]

  subgraph session["Session and UI"]
    gs["game-session.js<br/>input, focus, pointer lock"]
    input["input.js<br/>keyboard policy, camera look"]
    hui["heist-ui.js<br/>contract journal"]
    cf["case-file.js<br/>leads, briefs, prologue film"]
    casestate["story-state.js, story-content.js<br/>the case: plan talks, choices, findings"]
    plc["PointerLockControls.js<br/>safe wrapper"]
    padui["pad-ui.js<br/>controller focus in menus"]
    guard["boot-guard.js<br/>failed or stalled load"]
    saveui["save-ui.js<br/>Continue, New game, slots panel"]
    phoneui["property-phone.js + phone/*<br/>home screen, apps, banners,<br/>Messages, Kerbglow"]
    mapui["map-screen.js, map-view.js<br/>full-screen map"]
    touchui["touch.js, joystick.js,<br/>touch-options.js"]
  end

  subgraph ai["Story and AI"]
    story["story.js<br/>multi-turn dialogue"]
    conv["conversation-system.js<br/>NPC memory, dialogue graph"]
    director["director.js<br/>news, replies, heist hooks"]
    gemini["gemini.js<br/>Chrome Gemini Nano + scripted fallback"]
  end

  subgraph rules["Rules (no three.js, node-tested)"]
    heists["heists.js<br/>5 contracts, state machine"]
    route["heist-route.js<br/>grid router, guidance"]
    combat["combat-system.js"]
    witness["witness-system.js"]
    platform["platform.js<br/>optional desktop bridge"]
    pad["gamepad.js<br/>controller rules"]
    vsys["vehicle-classes.js, vehicle-system.js,<br/>vehicle-contact.js"]
    vacc["vehicle-access.js"]
    venue["venue-state.js"]
    slife["street-life.js"]
    tsim["traffic-sim.js<br/>IDM traffic, signals"]
    budget["render-budget.js<br/>tile ownership, pixel ratio"]
    mfix["material-fix.js"]
    saves["save-slots.js, save-store.js,<br/>save-world.js"]
    police["police-incident.js, police-senses.js,<br/>police-rules.js, police-officers.js"]
    layout["city-layout.js<br/>every street, edge and limit"]
    crowd["crowd-focus.js<br/>keeps the streets near you busy"]
    drive["chase-camera.js, wall-slide.js,<br/>drive-assist.js"]
  end

  subgraph render["Rendering and world"]
    world["world.js<br/>tile streaming, sky, fog"]
    agents["agents.js<br/>traffic + pedestrian views"]
    pveh["player-vehicles.js"]
    interiors["interiors.js<br/>8 enterable rooms"]
    hview["heist-view.js<br/>objective markers"]
    sfx["street-effects.js"]
    gear["arcade-gear.js"]
  end

  subgraph media["AI media (ElevenLabs / fal.ai assets, see AI_PIPELINE.md)"]
    gev["game-events.js<br/>event bus, isolates listeners"]
    aim["ai-media.js<br/>browser glue: subtitles, briefing,<br/>intro, mixer, dispatch, engine"]
    audio["audio.js<br/>Web Audio buses, voice queue"]
    radio["radio-dial.js, radio.js<br/>four stations, schedule + player"]
    vlines["voice-lines.js<br/>line index, barks, dispatch"]
    vscript["voice-script.js<br/>every spoken line"]
    aicontent["ai-content.js<br/>dispatch, radio, barks text"]
  end

  subgraph nav["GPS"]
    gps["gps.js<br/>route state, minimap layer"]
    chev["route-chevrons.js<br/>ground arrows"]
  end

  subgraph perf["Graphics and performance"]
    graphics["graphics.js<br/>quality presets, dynamic resolution"]
    settings["settings.js<br/>presets, saved settings"]
    perfhud["perf-hud.js<br/>HUD, ?bench"]
    perfstats["perf-stats.js<br/>percentiles, GPU timer"]
    cgrid["collider-grid.js<br/>collision buckets"]
    carbody["car-body.js<br/>one mesh per car"]
    fgov["frame-governor.js<br/>30 fps menu, pixel limit, late frames"]
    autoq["gpu-profile.js, auto-quality.js<br/>device name and test"]
    ctxg["context-guard.js<br/>lost graphics"]
  end

  subgraph vendor["Vendored (MIT, not edited)"]
    three["js/three.module.js<br/>three.js r160"]
    gltf["js/GLTFLoader.js"]
    skel["utils/SkeletonUtils.js"]
  end

  subgraph data["Baked data"]
    manifest["assets/city/city-manifest.json<br/>+ 37 tile GLBs"]
    colliders["assets/city/colliders.json<br/>tools/gen_colliders.py"]
    aiassets["assets/ai/manifest.json<br/>+ 232 clips, images, videos"]
    peds["js/ped-paths.js<br/>tools/gen_ped_paths.py"]
  end

  html --> guard
  game --> gs & hui & cf & plc & input & padui & pad
  game --> story & director & gemini
  game --> heists & route & combat & witness & platform & vsys & vacc & venue & slife & budget & mfix
  game --> world & agents & pveh & interiors & hview & sfx & gear
  game --> three & gltf
  game --> gev & aim
  game --> gps & chev
  game --> graphics & perfhud & cgrid
  game --> saves & saveui & phoneui & touchui & police & drive
  graphics --> fgov & autoq & ctxg
  game --> casestate & mapui & layout & crowd
  tsim & route & police --> layout
  game -. fetch .-> colliders

  gs --> input
  hui --> cf & heists & input
  cf --> heists
  story --> gemini & input & conv
  director --> gemini
  combat --> slife
  slife --> tsim
  interiors --> budget & three
  world --> budget & three & gltf
  world -. fetch .-> manifest
  agents --> tsim & peds & sfx & mfix & three & gltf & skel
  pveh --> mfix & agents & three
  sfx --> gear & slife & three
  gear --> three
  hview --> three
  gltf --> three
  plc --> three
```

Two things the map shows that are worth knowing:

- Every module, `PointerLockControls.js` included, imports the single `js/three.module.js`. (An
  older copy under `vendor/` used to be loaded as well; the render-performance lane removed it.)
- Guns: `arcade-weapons.js` is the table, `gun-models.js` the shapes, `arcade-gear.js` the one in the player's hands, `sidearm.js` the one in an officer's, `gun-pickups.js` those lying in the city (random pavement spots, restocked every three minutes, not saved), `gunshot.js` the sounds and `police-fx.js` every flash, streak, spark and bullet mark (two draw calls).
- `game.js` talks to the AI media layer through one call, `attachAiMedia({ events, sfx,
  getState })`, plus `emit()` calls on the `game-events.js` bus. `ai-media.js` observes
  everything else (dialogue DOM, a 4 Hz state poll), so a missing `assets/ai/` or a throwing
  listener cannot break gameplay. Every module in the media, GPS and graphics/performance groups
  except `ai-media.js`, `graphics.js`, `perf-hud.js` and `route-chevrons.js` is pure logic and is
  covered by the `node --test` suites.
- `game.js` imports almost every module. That is why it is the main merge point between work
  lanes, and why the split into smaller modules is planned.

## Street jobs and the economy

`js/jobs.js` generates repeatable street jobs from a seed (courier, car theft, hold the ring,
getaway, tail) and runs them in a pure state machine. Targets are drawn only from points the
game already validates: sidewalk loops (`ped-paths.js`), door approach points (`interiors.js`),
contract stage points (`heists.js`), the streets of `city-layout.js` and the parked-car
spawns (`car-spawns.js`). Score is time plus damage minus stars evaded; medal thresholds, reward
tiers and best times (`localStorage` key `neon-city-jobs-v1`) follow from it. Pitch text comes from
the pool in `jobs-content.js`; `refineJobText()` may replace title and pitch with Gemini Nano text
and falls back to the pool. `js/garage.js` holds the car upgrades (top speed, grip, armor, three
tiers each) and the $25,000 debt. Both modules are node-tested (`tests/jobs.test.mjs`,
`tests/garage.test.mjs`). `js/jobs-ui.js` connects them to the page: the debt HUD, the job HUD,
the "Street jobs" board and results screen inside the contracts panel (H), and the garage and bank
menus inside `#venue`. `game.js` only creates it (`setupJobs()`), ticks it (`jobTick()`) and saves
`jobs.serialize()` in the existing save. The wanted-star count is injected as `getStars` (0 until
`wanted-system.js` is wired in).

## Boot sequence

`boot()` in `js/game.js` runs once:

0. At module load, before `boot()`, `game.js` creates the `gameEvents` bus and calls
   `attachAiMedia()`. It fetches `assets/ai/manifest.json`, decorates the start screen (key art,
   intro cinematic, audio mixer) and waits for the first user gesture to unlock Web Audio.
1. `setupScene()` creates the renderer through `createGraphics()` (quality preset, pixel ratio,
   dynamic resolution) and the perf HUD (`createPerf`), then the camera, sky and fog, and the `World`, `Traffic` and
   `Pedestrians` objects. `PointerLockControls` is then attached to the camera.
2. It creates the heist markers, the heist journal (`createHeistUI`), the input session
   (`createGameSession`) and the `StoryDirector`. `nano.init()` checks whether Chrome's
   Gemini Nano is available and never blocks the boot.
3. It loads the city manifest, builds colliders from `assets/city/colliders.json`, buckets them
   in a `createColliderGrid()` for collision queries, and creates the walking and driving
   routers (`heist-route.js`), the GPS (`createGps`) and the ground chevrons (`RouteChevrons`).
4. It streams the first city tiles (`World.update`), loads the story characters, starts
   traffic and pedestrians, and places the player vehicles.
5. It wires the gameplay systems (vehicles, combat, gear) and the interiors.
6. It puts the live save (`neon-city-save-v1`) through `applySave()`, enables the start button and
   starts `frame()`.

## Frame sequence

One `requestAnimationFrame` tick, in the order `frame()` runs it:

```mermaid
sequenceDiagram
  autonumber
  participant RAF as requestAnimationFrame
  participant F as frame() in game.js
  participant S as game-session / input
  participant H as heists
  participant V as vehicle + combat systems
  participant T as traffic-sim / agents
  participant W as world (tiles)
  participant D as director
  participant R as WebGLRenderer

  RAF->>F: tick (dt capped at 0.1 s)
  F->>S: syncPlayerInput(dt)
  F->>F: updatePlayer(dt): move, collide, gravity
  alt inside an interior
    F->>H: tick(dt, door position) if a heist room task is active
    F->>R: render(interior room)
    Note over F: frame ends here
  else in the city
    F->>H: heistMarkers.update()
    F->>V: updateVehicle(dt), updateCombat(dt)
    F->>H: tick(dt, player) then handleHeistResult()
    F->>T: traffic.update(dt) every frame
    F->>T: peds.update() at 20 Hz
    F->>F: nearest speaker, NPC facing, interact prompt
    F->>W: venues.refresh(), world.update() every 0.5 s
    F->>F: advanceTime() every 1 s, updateHUD(), drawMinimap()
    F->>F: autosaveTick(): saveGame() every 8 s, also indoors and in conversations
    F-)D: pushNews('ambient city update') at random, about every 35 s
    F->>R: render(scene, camera), skipped with ?nogl
  end
```

The director call is fire-and-forget. A headline arrives later through the `onNews` callback,
so a slow or missing language model never stalls the frame.

## Feedback, game feel and onboarding (core-feel)

All logic is in small modules; `game.js` only wires them (look for `// core-feel`).

| Module | Role |
|---|---|
| `js/ui/toasts.js` | Pure priority queue (objective > money > dialogue > news) with a minimum display time, dedupe and stale-drop, plus a DOM renderer. News has its own `#news-ticker`; the other kinds use `#narrative`. `story.showNarrative(text, kind)` routes through it. |
| `js/fx/camera-shake.js`, `driving-feel.js`, `count-up.js` | Pure maths: trauma decay, FOV kick and speed lines above 18 m/s, the "+$X" count-up. |
| `js/fx/juice.js` | Subscribes to `weapon:fire` and `vehicle:collision`, polls health, money and driving speed, owns the overlays (`fx.css`). Everything that moves is off under `prefers-reduced-motion`. |
| `js/onboarding.js` | `autoAcceptTarget` (PLAY accepts Mara's contract for a new player only) and `hintFor` (the contextual hint line that replaces the long key list; F1 stays complete). |

Story contacts are registered with `nonLethal`: damage floors health at 1, makes them flee, then hostile for 180 s
(`combat-system.js`, `street-life.js`), and each hit reports an `assault` crime instead of a death.

## Saves, slots and new games

`js/save-slots.js` holds the rules (live autosave, three slots, two older autosaves), `save-store.js` is
the only module that touches storage, and `save-world.js` captures and restores the place, car and heat.
`save-ui.js` draws the start screen buttons and the "Your games" panel.

- A system that has data in the save calls `slots.register(name, { serialize, restore })`. It never edits
  `saveGame()` or the payload. The phone (wallpaper, banner switch) is the first user, under `phone`.
- `slots.run` names the current game. A loaded record goes through `slots.fork()` first, so playing on from
  an earlier save is its own branch. `keepCheck()` compares branches before a game is left.
- A city in play cannot be reset. New game and Load from the pause screen write the new live save and reload;
  on the title screen `applySave()` does it in place.
- `detain()` and the flatline block end with `saveGame()`, so a reload brings no stars or fine back.

## Police attention

`wanted-system.js` still owns the one heat value. What leads to it is in `police-incident.js`: an officer
notices a drawn weapon, warns, and adds a star only when he is ignored; a crime seen by an officer waits for
his reaction time; a crime seen by a civilian waits for a phone call, which `hush()` can stop.
`police-senses.js` says how well one officer sees the player, `police-rules.js` holds the numbers (`CAR_SIGHT`
keeps officers on foot from recognising a passing car far away), and `police-ui.js` writes the `#notice` line.
`wanted-game.js` joins them to the game and emits `police:warn` and `police:call`.
`police-officers.js` moves the people: patrols and crews that get out of a cruiser, walk the same paths as the
walking route, order a stop and fill the arrest bar (`fined()` at one star, `detain()` above). `officer-views.js`
draws them from a small pool. An officer who has not come out yet is not `used` and must stay out of every
hit test. The radio dispatch in
`ai-media.js` plays for a crime an officer saw, or on `police:call`, never for one nobody reported.

## The phone in the game

`property-phone.js` owns the panel and `js/phone/shell.js` its frame: home screen, icon strip, Back, lock
glimpse. An app is added with `phoneUI.addPage({ id, label, order, render })` and markup `#phone-<id>-app`.
`phoneUI.notify({ app, title, text })` queues a banner (`phone/banner.js`), which waits until no message,
hint, prompt or police notice needs the row. `setWaypoint({ name, x, z })` in `game.js` routes to any spot;
the map, Contacts and Messages all call it, so there is one route at a time.

`js/phone/comms.js` joins Messages (`messages.js`) and Kerbglow (`feed.js`) to the game: it hears every game
event, keeps its own clock while the phone is open and the city stands still, and is the save part `phone`
(16,000 characters at most, the oldest texts go first). Words come from `lines.js` and `feed-lines.js`;
`js/ai/rewrite.js` may reword one, and refuses text that adds a sum or a promise. `gemini.js` runs one request
at a time by priority: talk 5, text answer 4, story 3, feed 2. Nothing typed or generated can change money,
stars or a contract. A part of a page that scrolls carries `data-scrolls`; the shell gives the controller's
right stick to the innermost one on show.

## Streets and maps

`js/city-layout.js` is the only place that knows where streets are and where the city ends. `setPhase()` is
called once in `boot()` before anything asks: phase 0 is the old core, 1 the outer ring (the default). Use
`clampToRoad`, `roadSpots`, `edgePenalty` and `outsideCity`; never write a coordinate as a limit. The ring's
wall, lamps and skyline are planned in `ring-edge-plan.js` and drawn by `ring-edge.js`. `tools/open-ring.mjs`
cut the towers out of the ring road, `tools/gen_outer_loops.mjs` made its pavements. `crowd-focus.js` moves
cars and people that are far away and out of sight to the streets around the player, never one that is on
duty, hurt or part of a scene.

`js/map-layers.js` draws the small map and the city map from the same layers. To put a mark on the full map
add a layer with `where: 'city'`; to make it pickable, and kept clear of the others, add it to `mapMarks()`
in `game.js` too. Indoors use `cityGoal()`, not `guide.target`, which is then a spot in the room.

## The case

`story-content.js` holds the unvoiced words of the case and `story-state.js` works out, from the contracts
and the player's answers, what is known, the goal line and what a contract proved. It is the save part
`story`. An old save without that part still has a case, because finished contracts count as known.

## Picking the quality

`gpu-profile.js` guesses from the name of the graphics chip, `auto-quality.js` measures behind the menu and
keeps the result on the device (a new `ASSET_VERSION` measures again), `settings.js` holds the five presets and
`frame-governor.js` lowers the picture in play when frames come late. A quality chosen by hand is never changed.
`context-guard.js` saves and recovers when the browser takes the graphics away. See
[PERFORMANCE.md](PERFORMANCE.md).

## Touch layout

`touch.css` is linked last and decides the rows for everything that floats over the city on a phone:
contract card 78 px, route line 184, police notice 216, message slot 248 (message, hint, banner or story call,
one at a time), prompt 136 from the bottom. Held sideways the notice and the slot share the row at 72.
`tests/touch-layout-browser.cjs` measures it at five sizes. `touch-options.js` keeps the player's choices on
the device and words every touch line for the controls in use.

## Drawing rules

- A car is one mesh named `car_body` after the city has drawn it (`car-body.js`). Do not look for its parts
  by material name.
- City tiles never update their matrices, so anything that moves is a child of the scene, not of a tile.
- Code that shows a pedestrian outside `Pedestrians.draw` sets `holder.matrixWorldAutoUpdate = true` as well
  as `holder.visible = true`.
- The city is not drawn behind the start and pause menu, so `#start` stays opaque.
- Ask `isLowEnd(id)` from `settings.js` for a weak device, never compare with `'low'`.

## AI in the game: the story director chain

```mermaid
flowchart LR
  state["Game state<br/>day, money, heat, contracts, memory"] --> director["StoryDirector<br/>director.js"]
  director -->|prompt + JSON schema| nano{"Gemini Nano<br/>ready in this Chrome?"}
  nano -->|yes| gen["generateJSON()<br/>gemini.js"]
  gen --> validate["extractJSON + shortText<br/>field validation, length caps"]
  validate -->|valid| out["Headline / line<br/>source: nano"]
  validate -->|invalid or timeout| fallback
  nano -->|no| fallback["Scripted content<br/>source: scripted"]
  fallback --> out2["Headline / line<br/>source: scripted"]
  out & out2 --> ui["Rendered as textContent<br/>never HTML"]
```

The rules for this chain:

- The model may only write words: headlines, news bodies, dialogue lines and replies. It never
  chooses a dialogue node, a reward, a heist transition or a price. `conversation-system.js`
  and `heists.js` own those decisions.
- Every generated field is parsed, checked and length-capped before use. Anything invalid falls
  back to the scripted line for the same moment.
- Output goes into the DOM with `textContent`, so generated text can't inject markup.
- No API key and no network call: Gemini Nano runs in Chrome, or an optional DeepSeek R1 7B or
  Gemma 4 E2B model runs in the desktop utility process. Without any of them, the game plays the
  same with scripted content.

The ElevenLabs voices, sound and music and the fal.ai art and cinematics that sit on top of this
chain (the AI media group in the layer map) are described, with their
generation evidence, in [AI_PIPELINE.md](AI_PIPELINE.md).

## Data and tools

| Data | Made by | Read by |
|---|---|---|
| `assets/city/tile_*.glb`, `city-manifest.json` | The neon-split V2.1 tile exporter (outside this repo). Repaired by `tools/fix_city_tiles.py` | `world.js` |
| `assets/city/colliders.json`, `footprints-truth.json` | `tools/gen_colliders.py` (with `tools/city_geom.py`) from the tile GLBs | `game.js` (`buildColliders`), `heist-route.js`, `tests/colliders.test.mjs` |
| `assets/ai/**`, `manifest.json`, `provenance.json` | `tools/gen-ai-assets.mjs` (ElevenLabs, fal.ai; see [AI_PIPELINE.md](AI_PIPELINE.md)) | `audio.js`, `ai-media.js` |
| `js/ped-paths.js` | `tools/gen_ped_paths.py` | `agents.js` |
| `assets/models/**` | Characters, vehicles, interiors and environment GLBs. See [CREDITS.md](../CREDITS.md) | `agents.js`, `player-vehicles.js`, `interiors.js`, `game.js` |
| `assets/models/Environment/Street_Trees.glb` | `tools/extract-trees.mjs` from the full city model (not in this repo) | `street-trees.js` (via `city-look.js`) |

## Testing

| Layer | Command | What it covers |
|---|---|---|
| Syntax | `npm run check` | `node --check` on every first-party JS file |
| Lint | `npm run lint` | ESLint recommended rules on `js/`, unit tests and tools (vendored code excluded) |
| Unit | `npm test` | `node --test` on the Rules layer: traffic, heists, router, vehicles, combat, venues, render budget, Gemini parsing, session input, headers |
| Browser | `npm run test:e2e [-- name ...]` | Serves the repo with the `vercel.json` headers and runs the Playwright harnesses in `tests/*.cjs` with `BASE_URL` set. The default is the boot smoke test, which fails on any page error, CSP violation or failed request |

CI (`.github/workflows/ci.yml`) runs check, lint, unit tests, the boot smoke test and a gitleaks
scan on every push and pull request.

## Hosting and security headers

`vercel.json` deploys the repository root as static files with no install or build step. It sends
these headers:

- `Content-Security-Policy`: scripts and styles only from the same origin (no inline script, no
  `eval`). `blob:` and `data:` are allowed only for images, media and `fetch`, which GLTFLoader
  needs for embedded textures. `object-src 'none'`.
- `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- `Cache-Control: immutable` on binary assets under `assets/` (GLB, textures, video) and on
  `js/three.module.js`; asset JSON (manifest, colliders) is revalidated on every load.

`npm start` (`tools/serve.mjs`) serves the same headers locally. If you add a WebAssembly decoder
(for example meshopt or Draco), add `'wasm-unsafe-eval'` to `script-src`. If you add a cross-origin
API, add its origin to `connect-src`. Then run `npm run test:e2e` to confirm there are no
violations.
