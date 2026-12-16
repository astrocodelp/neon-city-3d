# Neon City: Hackathon Win Plan (16 Dec 2026 to 31 Jan 2027)

## 0. Ground rules for this plan
- **Fix the user's two items first:** GPS sending players into buildings, and unmeasured real-GPU performance. Nothing in P1 starts until P0-1 (colliders) is merged.
- **One source of truth per system:** one collider set, one heat value, one feedback channel, one AI provider chain.
- **Every fix needs a test that checks it against ground truth, not against itself.** The current route test passes by construction (tests/heist-route.test.mjs:7,15-18).
- **AI claims must be true.** The README AI table lists only tools and models the team can show evidence for: commits, prompts, generation logs. Unverified model names stay out. A false AI claim is a bigger risk than a short list.
- **Code freeze is 24 Jan.** 25–31 Jan is for video, deck, README and buffer only.

---

## 1. Executive diagnosis

| Stat | Now (1-5) | Why | Target |
|---|---|---|---|
| Gameplay | **2** | Five one-shot linear contracts, about 20 minutes of content, each objective is "press E, stand in ring" (heists.js:29). "Lose the pursuit" has no pursuit (heists.js:30). Two separate heat values (HUD shows combat.heat, the gate uses heists.heat). Keys 1–4 hand out unlimited money and healing (game.js:672-681). Audio is four blips (game.js:299-317). The GPS points through buildings. There is no repeatable loop. | 4 |
| Use of AI | **1.5** | The only runtime AI is Chrome Gemini Nano (Chrome 148+, ~4 GB download), so almost every judge sees "SCRIPTED". The AI heist brief is generated and then thrown away (game.js:810). The onChoice callback is dead (game.js:668 vs story.js:5). Memory fills up with "ambient city update" (director.js:91). The source label reads a field that doesn't exist (story.js:13). The README has no AI list. | 4.5 |
| Technical execution | **2** | Critical: colliders.json has no boxes for the whole x≈-56 block column, x=+112 or z=+112, so the GPS and the player go through about 1/3 of buildings. About 1,000 draw calls and 8.7 ms CPU render submit. DoubleSide on everything (world.js:86). Pedestrians are not frustum-culled (agents.js:133). Two copies of three.js are loaded (PointerLockControls.js:1). 62 MB of uncompressed assets. The loading screen hides 12 MB early (game.js:842/901/911). No real-GPU numbers. | 4 |
| Architecture & code | **2.5** | Good pure-logic factories and about 90 passing node tests. But game.js is a god-module (945 lines, about 40 globals, a 100-line frame()). Minified-style story/conversation code. Dead code. No package.json, lint or CI. The README is 2 lines. The collider generator cited at game.js:162 is missing, so the data can't be rebuilt. | 4 |

The diagnosis: the engine is sound but the game is thin, and the AI is invisible to judges. The fastest gains, in order: fix the data (GPS, collision), make AI visible and audible to every judge, add a wanted/police loop, then add repeatable jobs.

---

## 2. P0: Must-fix (weeks 1–2)

### P0-1. GPS into buildings, part 1: rebuild collider data from geometry (CRITICAL)
- **Goal:** every visible building blocks the player and the router; no box covers a sidewalk.
- **Root cause:** assets/city/colliders.json has 0% coverage for blocks (-56,-56), (-56,0) and (-56,56), plus the x=+112 column and the z=+112 row. The z=-56 row is shifted about 4.4 m north (centre -60.42, hz 19.72). Block (0,0) has hx 21.62 against a facade at ±18. Only 10.7k of 19.4k building cells are covered. 226 of 718 PED_LOOPS points lie inside colliders. The router (heist-route.js:7-52) is correct for the data it gets.
- **Steps:**
  1. **Day-1 hotfix, in production by 18 Dec.** Replace the colliders for the 25 core and outer blocks with per-block facade boxes measured from geometry. These already exist and are verified in the audit scratch file walls2.json (to be committed as tools/data/block-facades.json), e.g. (-56,-56) x -74.5..-37.5, z -74..-36.75; (-56,0) x -74.25..-37.5, z -19.5..17.75; (-56,56) x -74.5..-38, z 36.5..73.5. Fix the z=-56 row offset and the (0,0) width. With the unchanged router this gave 0 of 360 sampled routes crossing a building, 0 empty routes, and all 30 stages ending within 2 m of the target.
  2. **Real generator.** Move `occupancy()` from tools/gen_ped_paths.py into tools/city_geom.py. Add **tools/gen_colliders.py**, the name game.js:162 already cites. It:
     - rasterises triangles between y 0.55 and 2.2 m on a 0.25 m grid;
     - labels connected components and keeps those at least 8 m across;
     - emits a filled box `{x,z,hx,hz,top}` per component (top = max y), merging boxes that are collinear;
     - drops anything outside the manifest bounds;
     - writes `{version:2, generator, sourceTiles, generatedAt}`.

     Also emit **assets/city/footprints-truth.json**, a downsampled occupancy bitmap used by the tests.
  3. Update the game.js:162 comment and the js/game.js:174 filter to read the v2 schema.
- **Acceptance (new tests/colliders.test.mjs):**
  - Colliders cover at least 99% of truth cells.
  - All 25 block centres (-112..112 step 56) are covered.
  - No PED_LOOPS point lies inside a collider grown by 0.35 m.
  - Every interiors.js door and every heists.js stage point is outside all colliders and within 2 m of a collider face.
  - Replace `walls.length > 100` in tests/player-movement.test.mjs:35 with the coverage assertion.
- **Effort:** S for the hotfix, M for the generator. **Stat:** Technical, Gameplay.

### P0-2. GPS into buildings, part 2: router and guidance redesign
- **Goal:** GTA-style routes that follow streets and sidewalks, never come back empty, are drawn in the world, and report distance along the route.
- **Exact design, in js/heist-route.js (keep `router(walls, driving)` signature for compatibility):**
  1. **Bounds.** Derive the grid from the collider extents plus a 4 m pad, at least ±152 m (N≈305). Remove the hard-coded N=221/mid=110/±107 (lines 3, 16-17, 23, 35, 38).
  2. **Precompute once per walls set:** a blocked mask (margin 0.96 m walking, 2.9 m driving), a connected-component label per cell, and a cost layer: sidewalk 1, road 3, crosswalk band 1. The crosswalk band covers road cells within 7 m of a junction and is derived from `LINES`/`ROAD_HALF` in traffic-sim.js:14-16.
  3. **Snapping.** Replace `nearest()` (the O(N²) full scan at :15-27) with a ring BFS outward from the rounded cell, capped at 30 m, with no 4 m cut-off. The end snap must land in the start's component. If none exists, return the best partial path plus `{partial:true}`.
  4. **Search.** A* with octile 8-neighbours, no corner cutting, and an octile heuristic.
  5. **`smooth(path, blocked)`.** String-pull with grid line-of-sight (Bresenham over the blocked mask), giving 3–8 clean vertices.
  6. **Approach points.** Each heist stage and each door gets `approach:{x,z}` on the street side, produced by a one-off script and stored in heists.js / interiors.js. The router targets the approach point, and the HUD draws the final segment from approach to door.
  7. **Driving: new export `roadRoute(start, end)`.**
     - Project start and end onto the nearest road segment (closest `LINES` value on x or z, clamped to ±84).
     - Run Dijkstra over the 16 junctions (traffic-sim `nodeAt/step`) with Manhattan costs.
     - Return `[start, snapStart, ...junctions, snapEnd, end]`.
     - game.js:247 uses `roadRoute` while driving, and `router` for the last on-foot leg from the parking point to the door.
  8. **New exports.** `routeLength(path)` and a per-goal cache keyed by `goalId + startCell`.
- **game.js changes:**
  - updateRoute (game.js:238-248): reroute only when the player moves more than 3 m off the polyline, or every 0.5 s, not on every rounded-metre change.
  - When `guide.inside`, set `path=[]` and `routeKey=null`.
  - If the router returns `[]`, keep the previous path for the same target and show "Return to the street". Never fall back to the straight-line `guide.target` (game.js:420).
  - Distance (game.js:422) uses `routeLength`.
- **Visuals:**
  - Minimap: an offscreen canvas of collider footprints (dark fill, neon edge), built once after `buildColliders()` and blitted each frame. Route drawn from path[1] with a glow and an arrowhead at the next turn.
  - World: **js/route-chevrons.js**, an InstancedMesh of about 40 gold arrow quads every 4 m along the smoothed path within 40 m of the player, re-laid when routeKey changes.
  - A reroute "blip" sound.
- **Acceptance (rewrite tests/heist-route.test.mjs):**
  - About 200 deterministic PED_LOOPS starts × 30 stage approaches: the walking route is non-empty, ends within 2 m, and every segment (including i=1), sampled every 0.25 m, stays clear of colliders grown by 0.4 m **and** of footprints-truth.json.
  - 100 driving starts on LINES corridors: every sample is within ROAD_HALF of a road line, except the last 8 m.
  - The router never returns [] for any sidewalk or road start.
  - Route computation takes under 5 ms (node timing).
- **Effort:** M. **Stat:** Technical, Gameplay.

### P0-3. Real GPU performance: measure first, then cut
- **Goal:** published real-GPU numbers; 60 fps (p95 under 20 ms) on Intel Iris Xe or Apple M1 at the Medium preset; under 300 draw calls.
- **Measure (week 1):**
  - **js/perf-hud.js**, toggled with `?stats` or F3: FPS, frame ms p50/p95, CPU ms around `renderer.render`, GPU ms via `EXT_disjoint_timer_query_webgl2`, `renderer.info` calls/triangles/textures/programs, JS heap, and the unmasked renderer string.
  - **`?bench`:** fixed seeds (Traffic and Pedestrians already accept a seed) and a scripted 60 s camera spline: spawn → downtown → west blocks → a drive across tile borders. Outputs p50/p95/p99/1%-low and max draws as JSON, copied to the clipboard.
  - Run it on at least 3 real machines (Iris Xe laptop, M1/M2, mid dGPU) before **and** after the fixes. Record the results in README and the deck.
- **Quick wins (week 1, each S):**
  1. js/PointerLockControls.js:1 → `./three.module.js`. Delete vendor/three.module.js, vendor/three.min.js and the unused vendor addon. Add a test that greps for `../vendor/three`.
  2. Remove `m.side = DoubleSide` (world.js:86). Use FrontSide by default with an allowlist (signs, glass, foliage), and FrontSide for cars and characters in prepareCharacter.
  3. Pedestrians: remove `frustumCulled=false` (agents.js:133, material-fix.js:45) and set a fixed boundingSphere (centre 0,0.9,0, r 1.2). Hide them beyond 45–60 m. Update mixers at 10–15 Hz beyond 25 m.
  4. Signals: 360 meshes → 5 InstancedMeshes. Lenses use `setColorAt`, updated only when the phase changes (agents.js:58-85).
  5. Main loop:
     - Diff HUD text writes; cache DOM references, matchMedia and URL flags at boot (game.js:703, 240, 746, 330-339).
     - Redraw the minimap at 15 Hz.
     - Bucket colliders in a 16 m grid for `collide()`.
     - Use scratch objects in TrafficSim (traffic-sim.js:158-200).
     - Gate `window.__nc*` behind `?debug`.
- **Asset pipeline (week 2, M): tools/optimize-assets.mjs** using `npx @gltf-transform/cli`:
  - Steps: dedup, flatten, join, weld, then meshopt plus WebP textures, with content-hash texture names (13 byte-identical images are duplicated across tiles).
  - Register MeshoptDecoder in GLTFLoader.
  - Strip the 7 duplicated animations into a shared NC7_anims.glb.
  - Targets: about 62 MB → 12 MB or less; about 1,000 draws → under 300; 275 textures → about 40.
  - Keep the originals in git history; commit the optimised outputs.
- **Quality and streaming (week 2, M):**
  - Settings panel: Low/Medium/High/Ultra, as specified in the tech audit (DPR, MSAA, envMap, fog/far, ped and car counts).
  - Auto-pick a preset from a 2 s warm-up plus WEBGL_debug_renderer_info.
  - Dynamic resolution: an EMA of frame time above 18 ms steps DPR down by 0.1 (floor 0.6); below 12 ms steps it back up.
  - world.js: load-in at 1.0 tile, unload beyond 1.6 tiles, warm cache of 6, fetch concurrency 4, prefetch along the velocity vector, pre-upload with `renderer.initTexture`.
  - Loading screen: await the spawn ring through a `world.ready()` promise with byte progress (game.js:842-911).
  - vercel.json: `Cache-Control: immutable` for /assets.
- **Acceptance:**
  - `?bench` on Iris Xe at Medium: p95 under 20 ms. On M1 at High: p95 under 16.7 ms.
  - Draws under 300 at spawn. First-play download under 12 MB. No "Multiple instances of Three.js" warning.
  - The loading screen never reveals missing tiles.
  - A CI headless check asserts `renderer.info.render.calls < 350` at spawn.
- **Effort:** L in total. **Stat:** Technical.

### P0-4. Stability bugs (S each)
- Story fixers: make them non-lethal. Damage makes them flee, turns them hostile for 3 minutes and adds a wanted star. Add a unit test (game.js:532-535, combat-system.js:61-63).
- Feedback collisions: news never goes to `showNarrative` (game.js:826).
- Dead news memory: stop `remember('news', reason)` (director.js:91).
- Wire `onChoice` (story.js:5 and choose).
- Fix the `status.mode` label (story.js:12-13,24).
- Fix the dead `heistHook` result (game.js:810).
- Remove the 1–4 free money and heal actions (game.js:672-681, game-session.js:193-196, index.html:91-94).

---

## 3. P1: Big wins (weeks 2–5)

### P1-1. Wanted stars and police pursuit (Gameplay, largest fun gain; L)
- **Goal:** the GTA loop. Commit a crime, get stars, a chase with sirens follows, you lose the cops, you get paid.
- **Steps:**
  - **js/wanted-system.js** (pure, unit-tested): one `heat` value mapped to 0–5 stars. Inputs are crimes (combat-system onCrime, vehicle theft game.js:517, ped hit, NPC death) and heist stages. Decay applies only while out of police line of sight. Replace combat.heat and heists.heat. The handover gate (heists.js:56) becomes "0 stars", and the getaway stage becomes "Reach the drop with 0 stars".
  - **js/police-system.js:** at 2+ stars, spawn 1–4 Cop.glb cruisers outside the view frustum. Each pursues every 0.5 s via `roadRoute(cop, player)` with seek and arrive steering, does PIT contact (push the player's speed and HP down), and drops into a SEARCH state after 6 s without line of sight. Search shows a minimap vision cone; 15 s unseen clears the stars. On-foot officers remain for 1 star.
  - **Busted:** stopped near cruisers at 3+ stars or at low HP → DETAINED screen, fine, respawn at the Police Station door.
  - HUD star row, siren audio (P1-3), blue/red light strobe on cruisers.
- **Acceptance:** unit tests for star thresholds, decay only when unseen, and busted rules. A scripted e2e (`?nogl`) steals a car, then asserts 2 stars → cruisers > 0 → stars clear after evasion.

### P1-2. AI that every judge sees and hears (Use of AI; L)
- **Goal:** zero-setup AI on every browser, visibly labelled, plus the ElevenLabs side prize.
- **Steps:**
  1. **js/ai-provider.js:** the chain Gemini Nano (on-device) → `/api/ai` (cloud) → AI content pack (pre-generated) → scripted. director.js depends only on `aiProvider.generateJSON(kind, ctx)`. Add an HUD **AI chip** showing the live tier and model, and an F9 debug overlay with the last 5 requests, latency and validation result.
  2. **api/ai.js** (Vercel function, same origin):
     - Request: `{kind, ctx(whitelisted), say<=160}`. The server owns the prompt templates.
     - Model call: JSON mode, max_tokens 180, 6 s timeout.
     - Validation: per-kind schema checks, enum intents, string clamps.
     - Limits: per-IP token bucket, a global daily cap, an Origin allowlist, a 2 KB body limit.
     - Keys live only in Vercel env vars; add `.env*` to .gitignore and a gitleaks action.
     - Choose a fast, cheap provider and confirm its current quotas before choosing. The team must create and own the keys, which needs the user's approval and spend decision.
  3. **Free-text NPC talk** (the headline demo): a "Say something…" box in the dialogue panel (story.js renderTurn). The model returns `{line, intent∈allowed node ids, mood}`. The client maps the intent to `conversation.choose(i)`, so rewards and rep stay deterministic. Unknown intents become small_talk. Prompt-injection text must map to small_talk with no state change (test it).
  4. **Content pack, build-time:** tools/gen_content_pack.mjs writes about 150 news items, about 120 dispatch lines tagged (district, crime, heat band), 5 heists × 3 moral-variant fixer voicemails, and NPC barks. ElevenLabs then renders them to assets/voice/*.mp3 (64 kbps) plus index.json. Commit the prompts and logs in docs/AI_PIPELINE.md. This guarantees every judge hears AI with no keys at runtime.
  5. **AI police dispatcher and Neon Radio:** star thresholds and crimes trigger kind:'dispatch' (live) or a tag-matched pack line, played through a Web Audio bandpass-plus-static radio chain. Between dispatches the radio plays AI news that reacts to the event log ("…the After Dark ledger vanished without a single civilian hurt…"). Optional live TTS goes through api/tts.js with a sha1-keyed cache and a daily character budget; the fallback is speechSynthesis.
  6. **Director memory:** a typed, prioritised event log (crime, heist, dialogue choice, death) with district. The prompt uses the top N events, district, stars and active stage, under 600 tokens. Fix `context.npc.personality` being undefined (director.js:76).
  7. **Render and voice the heist brief** as the fixer's phone call when a contract is accepted.
  8. **Case File recap:** when a heist completes, kind:'recap' writes a 90-word noir front page, read by the anchor voice, with a Copy/Share button.
  9. **Optional fal.ai visuals:** title key art, billboard textures (through the material-fix.js path) and 5 short heist intro cards. Log the model IDs and prompts. Keep this scoped to 2 days; don't let it slip the schedule.
- **Acceptance:**
  - tests/ai-provider.test.mjs: fallback order, schema rejection (bad intent, HTML, out-of-range reward, injection text), 20 ambient calls don't evict a heist memory, label mapping.
  - tests/api-ai.test.mjs: mocked provider, rate limit, timeout falls back.
  - In Firefox with no keys, the chip reads "OFFLINE PACK" and voiced dispatch plays.

### P1-3. Audio mixer (Gameplay/Technical; M)
- **js/audio.js:** master, sfx, music, ambience and voice gain buses, with persisted volumes. It absorbs game.js:299-317.
- **Procedural sounds:** pulse shot, hit tick, engine (2 detuned saws pitched by `v.speed`, lowpass), tyre screech on hard steer, crash thump scaled by impact, two-tone siren tied to stars, city drone plus traffic bed.
- **ElevenLabs:** SFX (radio static stingers, UI) and a music stem if licence terms allow. Credit everything in CREDITS.md.
- **Acceptance:** every gameplay event in the event table makes a sound. Gain buses are unit-tested with an OfflineAudioContext stub.

### P1-4. Game-feel and juice pass (Gameplay; M)
- **Camera:** shake on fire, hit and crash, respecting prefers-reduced-motion.
- **Combat feedback:** tracer plus impact spark, hitmarker X, damage numbers, red vignette when hurt, aim with pitch (combat-system.js:46-48).
- **Driving feel:** FOV kick and speed lines above 18 m/s, speedometer, handbrake drift (Space at speed lowers grip), vehicle HP with smoke.
- **Pedestrians and cars:** peds within 2 m of a car dive away or are knocked down and add a star (vehicle-system.js:60-77).
- **Rewards and death:** "+$X" count-up, heist-complete banner with stats, a 2 s FLATLINED/DETAINED desaturate and slow-mo screen, respawn at the nearest clinic or station (game.js:646-651, 686-688).
- **Feedback channels:** **js/ui/toasts.js**, a priority queue (objective > money > dialogue > news) with a minimum display time; a news ticker separate from #narrative.
- **Acceptance:** a promptFor/toast-priority unit test. Video capture shows each effect.

### P1-5. Repeatable street jobs and economy ("one more run at 2am"; M)
- **js/jobs.js:** templates × districts × modifiers, with targets drawn **only** from validated approach points.
  - Templates: courier vs timer, steal-a-specific-car, hold-the-hack-ring under guard fire, tail a target car (traffic-sim), getaway.
  - Score = time + stars evaded + damage. Bronze/silver/gold medals and a best-time leaderboard in localStorage. A results screen with a "Next job" button (one keypress to replay).
  - Job titles and pitches come from AI (kind:'job', allowlisted fields) or the pack.
- **Economy:**
  - Neon_Motors_Garage (interiors.js:10) sells and upgrades cars (maxSpeed, grip, armor).
  - Ammo and weapon upgrades.
  - A visible "Debt: $X / $25,000" story goal.
- **Story contracts:** become replayable for score after payment.
- **Acceptance:** generator unit test (1,000 seeds produce valid targets and reward tiers). A full job loop runs in the `?nogl` e2e.

### P1-6. Onboarding: first 90 seconds (Gameplay; S)
- **PLAY:** one PLAY button that auto-accepts Mara's contract and shows the chevron route immediately.
- **Contextual prompts** replace the 20-key list (extend interact-prompt). Move the Gemini Nano flags help into a collapsed "Advanced AI" section; the AI chip shows the live tier.
- **Script the opening** so a car theft happens by 45 s and the first chase by 90 s.
- **Acceptance:** a scripted e2e reaches "first stars" within 90 s of simulated play. Two people who haven't played it test it cold.

---

## 4. P2: Polish, architecture, CI (weeks 1, 4, 5)

| ID | Item | Steps | Acceptance | Effort |
|---|---|---|---|---|
| P2-1 | Tooling and CI | package.json (type:module, scripts start/test/test:e2e/lint/format/check), .prettierrc (printWidth 100) plus .prettierignore (vendor, three, GLTFLoader, ped-paths, utils), ESLint with unused-imports, jsconfig checkJs, .github/workflows/ci.yml (node 22: lint, unit, `?nogl` e2e smoke, gitleaks), CI badge | Green CI on main | S |
| P2-2 | Prettier commit | One whitespace-only commit; add it to .git-blame-ignore-revs | Tests unchanged and passing | S |
| P2-3 | Split game.js | One commit per step, tests after each: core/state.js (save/load 346-386), core/scene.js, player/player-controller.js (updatePlayer, collide, buildColliders), ui/hud.js (updateHUD, drawMinimap, pure `promptFor(ctx)`), ui/minimap.js, audio/ (P1-3), data/districts.js, data/npcs.js, app/loop.js (systems array, `update(dt)`/`render()`), main.js. game.js becomes an under-80-line composition root with one `game` context. | game.js under 100 lines; promptFor unit-tested | M |
| P2-4 | Dead code | Delete DIALOGUE (game.js:54-82), input.js shortcut, heist-view objectiveDistance, the render-budget aliases, and the CUR hack (game.js:671) | knip/eslint clean | S |
| P2-5 | Content as data | data/heists.json (named fields, with approach points), data/dialogue/*.json, data/doors.json, data/districts.json, plus a schema test | Schema test passes | M |
| P2-6 | Naming and JSDoc | Renames: brief→currentLeadText, film→mountCutsceneVideo, bearing→relativeBearingLabel, dress/pose, router→createGridRouter, guidance→objectiveGuidance. Add typedefs for GameState, HeistStage, Vehicle, Guide. | `tsc --noEmit` clean | M |
| P2-7 | Test layout | tests/unit, tests/e2e (with a _server.cjs free-port fixture and BASE_URL), tests/perf. Remove the absolute `/vercel/sandbox/...` requires (browser-session.cjs:1, main-verify.cjs:3). Rename game-session-check.mjs. | `npm test` and `npm run test:e2e` work from a clean clone | S |
| P2-8 | Docs hygiene | Move the guide, roadmap, changelog and STREET-DRIVE into docs/. Delete BASE_INVENTORY.txt. Remove "[CEO to confirm]" and "private" text. Write docs/ARCHITECTURE.md with Mermaid layer and frame-sequence diagrams. | Clean repo root | S |
| P2-9 | CSP and headers | vercel.json: CSP with `connect-src 'self'`, immutable /assets cache, `functions` maxDuration 10 | Headers verified with curl | S |

---

## 5. Submission package (week 7)

**README.md sections:**
- Hero GIF and play link
- 30-second pitch
- Controls
- Run locally (`npm start` or `python3 -m http.server 8123`) and tests (`npm test`)
- Feature list
- Architecture diagram
- **AI in the pipeline** table
- **AI in the game** section
- Performance table (bench results by GPU)
- Safety and fallback design
- Credits and licences
- **Reuse declaration**
- License

**AI table columns:** Stage | Tool/Model | What it produced | Evidence (commits, prompt log) | Human review.

Rows:
- Coding agents: list exactly the agents and models the team can document, with commit counts per author (StellarFirm Coder: 36, Gamer Coder: 50).
- Planning models: only if real and evidenced.
- Collider and ped-path generators (AI-assisted scripts).
- Content-pack LLM.
- ElevenLabs voices, SFX and music.
- fal.ai art (if used).
- Gemini Nano runtime.
- Cloud LLM runtime.
- Moderation.

**Every row needs evidence in docs/AI_PIPELINE.md.** Unverifiable entries come out.

**Compliance:**
- Declare the pre-window imports: 3e5cd49 game-files index.html, the 76b86a5 neon-city-gl merge, the neon-split V2.1 tile exporter.
- Write CREDITS.md. Confirm the Quaternius CC0 origin of the NC7 characters and 7 cars against the original downloads; replace anything unconfirmed.
- Add LICENSE (MIT for code) and THIRD_PARTY.md (three.js MIT).
- Add an in-game Credits button. Note Astrocode HQ as the studio easter egg.
- No GTA names (avoid Los Santos, Vice, Vinewood).

**Video (4:45, 1080p60, real GPU, perf HUD visible in one segment):**
- 0:00–0:15: cold open, night drive with an AI radio voice, then the title.
- 0:15–0:40: hook, "an open-world neon city in a browser tab, AI-directed, voiced by ElevenLabs", plus the URL.
- 0:40–2:00: gameplay. Accept a voiced fixer brief, follow the chevron GPS, steal a car, 3 stars, cruisers and siren, dispatcher radio calls your car, lose them, payout count-up, street-job medal, "next job".
- 2:00–3:00: AI. Type a free-text line to Mara and she answers and remembers it. The radio news reacts to your heist. Show the AI chip and F9 overlay, the provider fallback chain, and the content-pack pipeline.
- 3:00–3:45: technical. Bench overlay with p95 numbers, draw calls before and after, GPS before/after split screen (route through a building vs route along the street), CI green with the test count.
- 3:45–4:30: architecture. Mermaid diagram, the deterministic rule that AI never grants rewards, the schema validation.
- 4:30–4:45: credits, reuse declaration, links.

**Deck (12 slides):**
1. Title, key art, QR code
2. One-line pitch and core loop
3. Gameplay
4. Replayability (jobs, medals, stars)
5. AI in the pipeline (numbers)
6. AI in the game (chain, safety)
7. ElevenLabs integration (side prize)
8. Performance (real-GPU table, before/after)
9. GPS case study (bug → ground-truth test → fix)
10. Architecture
11. Credits, reuse, no-GTA statement
12. Team and links

Submit for the ElevenLabs side prize explicitly.

---

## 6. Milestone schedule

| Dates | Milestone | Exit criteria |
|---|---|---|
| **16–18 Dec** | M0 hotfix | Measured block boxes in colliders.json deployed; PointerLock import fixed; DoubleSide removed; ped culling on; perf HUD and `?bench` live; first real-GPU numbers from 3 machines |
| **19–31 Dec** | M1 foundations | gen_colliders.py with truth tests; router v2 (A*, snapping, smoothing, roadRoute, approach points) and chevrons and minimap footprints; P0-4 bug fixes; package.json, CI, Prettier; signals instanced; HUD diffing; wanted-system.js core; ai-provider.js plus content-pack generator started |
| **1–10 Jan** | M2 the loop | Police cruisers, pursuit and busted; audio mixer plus siren and engine; /api/ai live with rate limiting; free-text NPC talk; voiced brief; asset optimisation pipeline merged (under 300 draws, under 12 MB); quality presets and dynamic resolution |
| **11–20 Jan** | M3 content and juice | Street jobs, medals, leaderboard; garage economy and debt goal; juice pass; dispatcher and Neon Radio voiced; recap card; onboarding PLAY flow; game.js split done; content to JSON |
| **21–24 Jan** | M4 freeze | Bug bash; cross-browser check (Chrome, Edge, Firefox, Safari); bench rerun on 3 GPUs with targets met; e2e green; **code freeze 24 Jan** |
| **25–29 Jan** | M5 package | README, AI_PIPELINE, CREDITS, LICENSE, ARCHITECTURE; video captured and edited; deck PDF; final deploy |
| **30 Jan** | Submit | One day of buffer before the 31 Jan deadline |

---

## 7. Parallel agent lanes (grouped to avoid file conflicts)

game.js is the main collision point. **Lane F (core) owns game.js edits.** Other lanes ship new modules plus a small, documented hook-in patch that Lane F merges. Do the game.js split (P2-3) **after** M2. Before then, keep game.js edits to thin wiring.

| Lane | Items | Files touched |
|---|---|---|
| **A: Nav data** | P0-1 | tools/city_geom.py, tools/gen_colliders.py, tools/gen_ped_paths.py (import only), assets/city/colliders.json, assets/city/footprints-truth.json, tests/colliders.test.mjs, tests/player-movement.test.mjs |
| **B: Router** | P0-2 (logic), approach points | js/heist-route.js, js/heists.js (approach fields), js/interiors.js (approach fields), tests/heist-route.test.mjs, js/route-chevrons.js (new). Starts after A's hotfix. |
| **C: Render perf** | P0-3 quick wins, presets, streaming | js/PointerLockControls.js, vendor/, js/world.js, js/agents.js, js/material-fix.js, js/render-budget.js, js/perf-hud.js (new), js/settings.js (new), vercel.json (headers), tests/perf/* |
| **D: Asset pipeline** | P0-3 compression | tools/optimize-assets.mjs, assets/** (binary outputs), js/GLTFLoader.js (meshopt registration only). Coordinate the merge with C. |
| **E: AI layer** | P1-2 | js/ai-provider.js, js/director.js, js/gemini.js, js/story.js, js/conversation-system.js, api/ai.js, api/tts.js, tools/gen_content_pack.mjs, assets/voice/**, docs/AI_PIPELINE.md, tests/ai-*.test.mjs |
| **F: Core and HUD (owner of game.js)** | P0-2 wiring, P0-4, P1-4 UI parts, P1-6, P2-3 | js/game.js, js/game-session.js, index.html, game.css, js/ui/* (toasts, hud, minimap), js/combat-system.js, js/vehicle-system.js |
| **G: Wanted and police** | P1-1 | js/wanted-system.js, js/police-system.js (new), js/traffic-sim.js (read-only import of LINES), tests/wanted.test.mjs, tests/police.test.mjs. Hook-in goes through F. |
| **H: Audio** | P1-3 | js/audio.js (new), assets/audio/** (new). Hook-in goes through F. |
| **I: Jobs and economy** | P1-5 | js/jobs.js (new), js/garage.js (new), data/jobs.json, tests/jobs.test.mjs. Depends on B's approach points. Hook-in goes through F. |
| **J: Repo hygiene** | P2-1, P2-4 (non-game.js parts), P2-7, P2-8, P2-9, submission docs | package.json, .github/, .prettierrc, .eslintrc, jsconfig.json, tests/ layout, docs/, README.md, CREDITS.md, LICENSE, THIRD_PARTY.md |

**Sequencing:**
- Run in parallel from day 1: A, C, E, J.
- B starts after A's hotfix.
- G, H and I start after F lands the toast and event-bus hook (by 31 Dec).
- D merges after C's culling and DoubleSide changes.
- Run the Prettier reformat (P2-2) only on a quiet day between milestones, because it touches every lane's files.

**Decision points the user must own:** creating and paying for the cloud LLM, ElevenLabs and fal keys and quotas; confirming the asset licence sources; confirming the exact list of AI tools used in the build for the README. These are not delegated to agents.

## 8. Confirmed inputs from the team (16 Dec)
- **AI used to build the game (team statement):** StellarFirm.ai coding agents running open models (Amazon Ergo 1.0, Qwen 4, Kimi), Astra 6.3, and Claude Opus 5.5 (Claude Code) for planning, audits and implementation. Each row in the README table links to evidence: commit authors and the prompt/plan logs.
- **AI inside the game:** Chrome built-in Gemini Nano when the user accepts the model download; otherwise the pre-built story content. This plan adds ElevenLabs voice and audio, and fal.ai cinematics/art, as pre-generated static assets so every judge sees and hears AI for free.
- **Keys available for asset generation:** ElevenLabs (verified, ~32M characters of quota) and fal.ai (verified with a test image). They are used only by offline generator scripts in tools/. No keys are ever committed to the repo or shipped to the client.
- **ElevenLabs side prize:** entered. The README and video will state "Built with ElevenLabs".
