# Neon City — what was built and how to submit it to the hackathon

**Project:** Neon City (BEK Studios) — an open-world cyberpunk sandbox that runs in a browser
**Live URL:** https://neon-city-3d-khaki.vercel.app/
**Repository:** https://github.com/astrocodelp/neon-city-3d (private)
**Production revision:** `b5476b4` · deployment `dpl_HXuXsXrEYFjMFz3SSimDMnMwUKbg` (READY, PROMOTED)
**Document written:** 16 December 2026

---

## 1. The one-paragraph pitch

Neon City is a playable 3D cyberpunk city you open in a browser tab — no install, no download, no
launcher. You walk the streets with WASD, talk to pedestrians, walk into interiors, drive vehicles,
switch on neon, take on heists, and earn money in a studio shift before spending it. It is built as
plain HTML, CSS and native JavaScript modules on top of Three.js r160, served as static files from
Vercel. There is no bundler, no framework and no server-side code, which is why it loads instantly
and why every asset is inspectable.

---

## 2. What is actually implemented

Everything below was run and measured on revision `b5476b4`, which is the revision production serves.

### Movement and camera
- WASD movement with mouse-look under pointer lock, arrow keys as an alternative.
- Shift to sprint, Space to jump, Escape to release the pointer.
- A jump action and a gravity/collision integration in `game.js`; the player is kept out of geometry
  by the collider set generated alongside the city tiles.

### Interactions
| Key | Action |
|---|---|
| `E` | Enter or exit a door, interact with the object in reach |
| `T` | Talk to the nearest eligible character |
| `F` | Fire the current weapon |
| `R` | Reload, or use the venue service when one is offered (e.g. work a studio shift) |
| `Q` | Toggle weapon |
| `H` | Open the heists panel (also closes it) |
| `M` | Save the game |
| `Space` | Jump |
| `Shift` | Sprint |
| `Esc` | Close the open panel, release pointer lock |

On touch devices the same actions are exposed as named on-screen buttons — the door button names the
door, the Talk button appears only when someone eligible is in range. Buttons were measured at 44 px
high, with a visible focus rule and white-on-`#102741` text.

### The world
- **77 glTF 2.0 binary models**, all real mesh data, no LFS pointers:
  - 37 city tiles (`assets/city/`)
  - 23 characters, 7 vehicles, 8 interiors, 2 environment LODs (`assets/models/`)
- City tiles stream in on demand and are dropped when far away, so the full city is never resident.
- Colliders and pedestrian paths are baked ahead of time by Python tools; baked geometry is not
  hand-edited.
- 5 NPCs spawn in the starting area with names and positions; the traffic simulation runs
  independently.

### Venues and interiors
- Eight interiors are enterable, each with its own draw path, collision endpoint and return position.
- **BEK** (the studio): `E` enters, `R` or the Work button works a four-in-game-hour shift for **$60**
  and **+8 health**, once per game day. Working is blocked at 8 health or below.
- **After Dark** (the club): `R` switches the light mode; the chosen mode and the last worked shift day
  persist across reload.
- Persistence is an optional `venueState` field on the existing v1 local save, so old saves still
  load — they simply default to rose lighting and an unused shift.

### Combat, heists, vehicles
- Weapon equip/toggle, fire and reload.
- A heists panel with objectives and a travel flow.
- Vehicle simulation, player vehicle ownership and traffic simulation were merged in from the Street
  Drive branch.

---

## 3. How it is built (for judges and for whoever maintains it next)

- **No build step.** `index.html` loads `js/game.js` as an ES module. `vercel.json` sets
  `"buildCommand": null`, `"outputDirectory": "."` and clean URLs, with immutable caching on
  binary `/assets/` (GLB, textures, films) and `js/three.module.js`; asset JSON (manifest,
  colliders) always revalidates.
- **Native modules, clear seams.** `game-session.js` owns input, pointer lock and modal focus;
  `game.js` owns the renderer, camera, movement and the frame loop; `interiors.js` owns room
  registration and proximity; `venue-state.js` holds the pure eligibility and state rules so they can
  be unit-tested without a browser.
- **Three.js r160 is vendored** under `js/` with `vendor/LICENSE.three.txt` retained. The vendored
  bundles are an upstream boundary — they are not edited in place.
- **Static hosting.** No server, no database, no secrets in the client. Saving is `localStorage`.

### Repository layout
```
index.html            entry point, loads js/game.js as a module
game.css              HUD, panels, touch controls
js/                   game code — game.js, game-session.js, interiors.js, venue-state.js,
                      world.js, render-budget.js, material-fix.js, vehicle-system.js,
                      traffic-sim.js, combat-system.js, player-vehicles.js, street-effects.js, …
assets/city/          37 city tile GLBs + manifest + colliders + textures
assets/models/        Characters/ 23 · Interiors/ 8 · Vehicles/ 7 · Environment/ 2
tests/                node test suites and Chromium browser harnesses
vercel.json           static config: no build, clean URLs, vendor caching
```

---

## 4. How to run it yourself

```bash
git clone https://github.com/astrocodelp/neon-city-3d.git
cd neon-city-3d
python3 -m http.server 8123
# open http://localhost:8123/
```

There is nothing to install for the game itself — it is static files. **You must serve it over HTTP**;
opening `index.html` from the filesystem will fail because ES modules and the GLB fetches need an
origin.

To run the test suites you need Node 24 and Playwright with Chromium available:

```bash
node --test tests/*.test.mjs tests/game-session-check.mjs
BASE_URL=http://127.0.0.1:8123 CHROMIUM_PATH=/path/to/chromium node tests/browser-keyboard-check.cjs
CHROME_PATH=/path/to/chromium BASE_URL=http://127.0.0.1:8123 node tests/world-loop.cjs
CHROME_PATH=/path/to/chromium BASE_URL=http://127.0.0.1:8123 node tests/interiors-browser.cjs
```

---

## 5. Test evidence (revision `b5476b4`)

| Check | Route | Result |
|---|---|---|
| Unit + integration | `node --test tests/*.test.mjs tests/game-session-check.mjs` | **81 pass, 0 fail** (41.7 s) |
| Syntax | `node --check` over all JS and test files | 43 checked, 0 failures |
| Keyboard + pointer lock | `tests/browser-keyboard-check.cjs` | **15/15 pass**, 0 uncaught exceptions |
| Venues, shifts, dialogue, save/reload | `tests/world-loop.cjs` | passed at **960×540** and **320×740 touch** |
| Eight interiors, entry and exit | `tests/interiors-browser.cjs` | **8/8 at 960** and **8/8 at 320**, no overflow |
| City tiles | tile `--check` | **37/37 ok** |
| Scene renders | headless Chromium + SwiftShader, `?debug` | **218,706 triangles**, 893 draw calls, 490 geometries, 5 NPCs, **0 page errors, 0 failed requests** |
| Frame is not black | PNG luma analysis of the capture | mean luma **82.6**, max 255, **92.2%** of pixels above luma 25, 569 distinct colour buckets; sky 75.3 / mid 81.1 / ground 91.5 |

### Honest limitations
- **No hardware-GPU performance number yet.** The only GPU path on the build machine is software
  WebGL (SwiftShader), which runs the scene at roughly **0.55 FPS** (1838 ms mean frame). Movement,
  heists and dialogue were therefore verified through the automated suites and the game's own input
  state, not by eye at speed. A real-GPU frame-time profile is the single most valuable next
  measurement, and it is outstanding.
- **The live page was not fetched from inside the build sandbox** (no DNS egress there). Production
  was confirmed through the Vercel API: deployment READY, PROMOTED, alias assigned. The site is not
  behind Vercel Authentication (`ssoProtection` is null), so it opens without a login.
- **The NPC AI is in this build, but it is browser-dependent and falls back to scripted text.**
  `js/gemini.js` drives Chrome's built-in Gemini Nano through the `LanguageModel` API (with the older
  `window.ai.languageModel` path as a second attempt), and `js/director.js` turns game state into
  news, dialogue, NPC replies and heist briefs, validating every generated field and rendering it as
  text, never HTML. When Nano is unavailable the director silently serves curated scripted content
  instead, so the game always plays. Claim "on-device AI with a scripted fallback", not "AI
  dialogue always on": it needs desktop Chrome with the model downloaded, and it is untested on
  hardware here (see the performance limitation above). No cloud API and no key are involved.
- **The accessibility work is partial.** Real buttons, 44 px targets, a visible focus rule, labelled
  controls and a 320 px layout are in place and tested. This is not a full WCAG 2.2 AA audit: contrast
  was checked on the new control only, and reduced-motion and screen-reader passes are not done.

---

## 6. How to submit to the hackathon

The repo contains no hackathon-specific metadata, and I have no confirmed record of which hackathon
or which submission form you are entering. So this section is the checklist to complete, with the
blanks marked, rather than invented facts.

### 6.1 Fill these in before you submit
| Field | Value |
|---|---|
| Hackathon name | [CEO to confirm] |
| Submission deadline | [CEO to confirm] |
| Submission form / portal URL | [CEO to confirm] |
| Track or category | [CEO to confirm] — the obvious fit is a games / interactive-3D / creative-web track |
| Team members and roles | [CEO to confirm] |
| Contact email | [CEO to confirm] |

### 6.2 What every hackathon form will ask for, and where it is
| Usually asked | What to give them |
|---|---|
| Project name | Neon City (BEK Studios) |
| One-line description | A playable open-world cyberpunk city that runs in a browser tab — walk, talk, enter venues, drive, take heists. |
| Live demo URL | https://neon-city-3d-khaki.vercel.app/ |
| Source repository | https://github.com/astrocodelp/neon-city-3d — **currently private; make it public or invite the judges before submitting** |
| Tech stack | Three.js r160, native ES modules, plain HTML/CSS, static hosting on Vercel |
| Video demo | Not recorded yet — see 6.3 |
| Screenshots | Capture from the live URL; a frame is 1280×720 at default viewport |
| What is new / why it is hard | A real streaming 3D city in a browser with no bundler and no engine: 77 hand-integrated GLB models, tile streaming, collision, interiors with persistent state, vehicles, heists and combat — plus an on-device story director that runs Gemini Nano in the browser to generate news, dialogue and heist briefs from live game state, with a scripted fallback when no model is present. |
| What was learned | [CEO to confirm in your own words] |

### 6.3 Two things worth doing before the deadline
1. **Record a 60–90 second demo clip** from the live URL on a machine with a real GPU. Walk out of the
   spawn, talk to a pedestrian, enter BEK, work a shift, buy something, drive a vehicle. This is the
   single highest-value item, because the frame rate on real hardware is the one thing the test record
   cannot yet speak to.
2. **Decide the repository visibility.** Judges generally need to read the code. If it stays private,
   invite the judging accounts as collaborators instead of flipping the repo public wholesale.

### 6.4 Rules that commonly trip people up
- Many hackathons require work created **within the event window**. This project's git history is
  fully intact and inspectable (`git log`), and old `main` is still an ancestor — no history was
  rewritten and nothing was force-pushed. Check the event's rules on pre-existing code and state
  plainly which parts predate the event.
- Asset licensing must be declared. The repo note says these are existing project assets and their
  separate redistribution permissions are unverified — **confirm the GLB licences before submitting**
  if the event requires it. Three.js is MIT and its licence file is retained at
  `vendor/LICENSE.three.txt`.
- If the event requires an open licence on the submission, add one before the deadline.

---

## 7. What to do next, in order

1. **Profile on a real GPU.** Load the live URL on hardware, open the browser profiler, and record
   frame times for street travel, an interior, and a heist. This closes the biggest gap in section 5.
2. **Record the demo clip** (section 6.3) while profiling, so one session produces both artifacts.
3. **Confirm the hackathon details** and fill in section 6.1.
4. **Settle repository visibility and asset licensing** (section 6.4).
5. Then, and only then, pick up what is genuinely still deferred: the open-source voice pipeline,
   which was explicitly postponed. The NPC AI is **not** deferred — it already ships (section 5);
   what it needs is one run on hardware where Gemini Nano is actually available, so its live
   output can be captured for the demo clip alongside the frame-time profile.

---

## 8. Revision and provenance

| Fact | Value |
|---|---|
| Production revision | `b5476b4` — "Merge pull request #8 from astrocodelp/stellarfirm/coder/world-loop" |
| Vercel deployment | `dpl_HXuXsXrEYFjMFz3SSimDMnMwUKbg`, READY, PROMOTED, target production |
| Aliases | `neon-city-3d-khaki.vercel.app`, `neon-city-3d-git-main-astro-code.vercel.app` |
| Build step | none (`buildCommand: null`) |
| Dependencies at runtime | none — Three.js is vendored |
| Repository size | ~75 MB including all 77 GLB assets |

_This document describes only what was measured. Anything not verified is marked as outstanding
rather than assumed._
