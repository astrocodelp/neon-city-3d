# Next-generation expansion

## Current audit

The next-generation brief starts from the local working copy on `main` at `b8ecebc`, including the apartment, phone, casino, and TV work already present. The app serves native JavaScript, HTML, CSS, GLBs, and audio through Vercel. `index.html` and `js/game.js` compose the runtime. `js/game-session.js` owns modal input, `js/game-events.js` carries gameplay events, and the local v1 save owns durable player state. Seven district definitions and the existing assets are shared with the new systems.

The working city already includes contracts and procedural street jobs, traffic and pedestrian simulation, player driving, combat and wanted responses, NPC dialogue and a local AI fallback, phone GPS and property management, an upgrade garage, vehicle radio, venue services, a casino, four homes, and interactive TV furniture. The existing systems are the integration points for later phases. Source and local gameplay were audited here. Live deployment parity and release hardware performance are unverified.

## Delivered milestones

| Brief | Status | Working scope |
| --- | --- | --- |
| 2. Progression | TESTED | Activity XP, levels and skill points. Driving, Endurance, Communication and Technology provide five selectable perks. Perks affect brakes, sprinting, bed recovery, new-contact reputation and Pixel Arena shields. |
| 13. Achievements | TESTED | Eight achievements with live progress and a completion day. The phone displays exploration, housing, jobs, contracts, dialogue, arcade, studio work and perk milestones. |
| 26. Photo mode | TESTED | Free camera with keyboard and touch controls, adjustable field of view, HUD toggle, outdoor time-of-day preview, and PNG download. Closing restores the gameplay view and lighting. |
| 25. Architecture | IMPLEMENTED, partial | The progression rules are serializable JavaScript independent of rendering and input. Photo mode has its own camera and leaves gameplay state intact. Network authority, replication and multiplayer are future work. |

Compatibility: optional `progression` data defaults to zero XP for an older save. Homes, cash, reputation, contracts, jobs and existing high scores retain their old values. The new achievement ledger begins tracking when the feature is enabled. Completion dates describe gameplay recorded by the ledger. No new assets, services, packages or build commands were added.

## Storefront increment

Five working businesses, workers in all accessible venues, seven inventory slots, vehicle purchases and traffic stops connect the commerce and police modules to the existing v1 save. Salon and barber changes appear on the player portrait and in-shop mirror. The dealership sells cars at its own fixed delivery curb. Franchises, staffing management, and full avatar customization remain future milestones.

## Next milestones and dependencies

| Brief | Remaining scope and next concrete step |
| --- | --- |
| 1. Character creation | Add an optional persisted profile with a name, background and district choice at new-game start. Verify safe spawn points and asset licensing before adding appearance and outfit previews. |
| 2 and 13. Progression and achievements | Extend the four branches as the remaining Strength, Combat, Intelligence, Business, Negotiation and Leadership activities arrive. Add their achievement criteria only after the underlying outcomes are recorded. |
| 3, 4, 14, 22, 23 and 24. Organizations and campaigns | Define stable faction and contact IDs, a relationship and decisions ledger, and one district-specific contract with a concrete consequence. Follow with companion navigation and vehicle seating, assigned jobs, organization payroll, branching careers and endgame contracts. |
| 5 and 20. Combat and law enforcement | Grow the existing combat and wanted hooks with movement transitions and fictional police records. Add melee, defense, court and custody flows after those state transitions have regression tests. |
| 6, 18 and 19. Transport, races and radio | Prototype one ticketed shuttle route with stops and arrival validation. Reuse the road graph for a timed checkpoint event. Expand the current vehicle radio from one catalog to selectable stations after checking track rights. |
| 7, 16 and 17. Venues and exploration | Define a shared interaction/navigation contract for apartment doorbells, elevators and floor transitions. Add one hidden interior and a venue activity with actual rewards or service state before expanding this to gyms, cinemas, restaurants and hotels. |
| 8, 9 and 15. Phone ecosystem | Use real city and relationship events to populate a durable news and contact ledger first. Follow with calls, private messages, a social feed and transactional shops. GPS, properties and progress already have working apps. |
| 10, 11 and 27. Business and city simulation | Define a shared transaction and business-state ledger, then pilot a dealership. Run an efficient daily schedule for staff, prices, traffic and construction. Expand weather and environmental effects with a measured rendering budget. |
| 12. Mission creator | Specify a versioned objective schema with bounded rewards, time limits, and known locations. Implement validation before saving, importing or running user-authored missions. |
| 21. Cinematics | Extend the existing skippable briefings with a camera-track transition and guaranteed restoration after skip or interruption. |
| 25. Multiplayer preparation | Document authoritative action boundaries and stable entity IDs. Move more business, vehicle and world actions to serializable commands before considering synchronization. |
| 26. Photo mode | Evaluate depth of field and weather previews against current render budgets, then add a bounded replay buffer if frame costs permit. |
| 28. Tutorial | Turn the current contextual hints into an optional checklist with completion events for driving, interaction, jobs and phone use. Add inventory and business lessons when their systems exist. |

## Verification

Before editing, the local browser boot smoke passed with CSP in place. The new progression and photo harnesses exercise keyboard and touch. The photo harness downloads and reads a real PNG, checks that the gameplay camera and clock stay intact, and logs draw calls, triangle count, and capture time. One software-WebGL sample at the starter location recorded 250 draw calls and 224,118 triangles for an 800×560 desktop capture with 14 ms PNG encoding. The 320×640 touch sample recorded 162 draw calls, 187,860 triangles and 7 ms PNG encoding. These are capture observations, not FPS estimates.

`npm run verify` covers syntax, ESLint, and Node tests. Native modules are served directly, so there is no separate compilation, production build, or type-check script. The production-style local server applies the checked-in Vercel headers. This milestone does not deploy.

---

# Neon City | Architecture audit · Phase 1

Local branch `stellarfirm/coder/world-loop` starts at Street Drive `bc47f1a`, not main `1ea6f97`. Main is an ancestor; Street Drive adds vehicle simulation, street effects, controls and tests. Public URL https://neon-city-3d-khaki.vercel.app/ was identified as Neon City — 3D Playable; its commit and feature parity remain unverified. No deployment is implied.

- Inventory: `BASE_INVENTORY.txt` (tracked paths at bc47f1a). Static HTML/CSS and native JavaScript modules, no package manifest or build script. `vercel.json` serves the root with clean URLs and immutable vendor caching. Do not edit cached bundles in place. `js/three.module.js` r160 and loader/controls helpers are upstream boundaries; retain `vendor/LICENSE.three.txt`. Python tools prepare city tiles and pedestrian paths; do not hand-edit baked geometry.
- `index.html` → `js/game.js` initializes the Three WebGL renderer, camera and scene, loads the world, then runs input → movement → indoor or exterior simulation → HUD and draw. `world.js`, `render-budget.js`, `material-fix.js` manage city rendering and assets. 37 city GLBs plus manifest, colliders and textures; separate models: 23 characters, 7 vehicles, 8 interiors, 2 environments. Not 41 standalone models. Existing project assets only; separate redistribution permissions unverified.
- `game-session.js` owns keyboard, pointer lock and modal focus with `input.js`. `game.js` integrates camera movement, gravity and collision, touch controls, nearby targets, HUD, clock, and localStorage v1. `interiors.js` loads one room and releases on return. Door checks currently preempt other interactions: Victor and BEK both at (0,22). Cafe updates health and money; club light resets on exit. No shared object cooldown or durable switch record.
- `traffic-sim.js`, `street-life.js`, `ped-paths.js`, `player-vehicles.js` and `vehicle-system.js` supply outdoor activity and driving. `story.js`, `director.js`, `gemini.js` route dialogue, news and local model fallback; `heists.js`, `heist-ui.js`, `heist-view.js` coordinate contracts. Saves restore selected stats, heists and limited memory, not general world continuity. No evidence here of complete phone, business or persistent NPC lifecycle systems.
- Baseline: 78 Node checks passed including game-session-check. Chromium software WebGL at 960×540, clean context, /?debug, Enter then W for ≥5 s: debug ready 6.79 s (not first paint), 1.68 units displacement, 37 GLB requests. High render latency; do not infer hardware performance. Prioritize I1/I2 conflict resolution and one persistent O2 loop before more providers. Keep E exit and R service. A1 route and hardware matrix remains open.

# Neon City — expansion requirements and verification ledger

Source: CEO brief §§1–34. Extend the existing game so players can choose how to live and see the city remember their decisions. This is a requirements baseline, not evidence of current behavior. Keep one canonical row per ID; cross-references are dependencies, not additional deliverables.

**§31 order:** 1 Interactive World → 2 Connected City → 3 Living Economy → 4 City Simulation → 5 Intelligent Storytelling → 6 Production Quality. Each phase inherits the preceding §32 gate. Deliver a working increment before moving on; later hooks never justify dummy controls. P0 = prerequisite or release protection; P1 = required capability; P2 = conditional on stated compatibility or suitability, document evidence if BLOCKED. Priorities order work, not permission to cut scope.

**Tracking:** Every unchecked row starts NOT STARTED for this expansion review, including every named case in it. This does not assert absence from the code. Record implementation and verification separately in §33. Use only NOT STARTED, IN PROGRESS, IMPLEMENTED (code exists, not completion), TESTED (verified against current revision), BLOCKED (reason and next action). Split differing case outcomes by ID/case in the ledger; check a row only after every applicable case is TESTED. Proposed test counts are acceptance targets, never measured results. For every action verify success, cancellation or invalid state, feedback and no unintended mutation; reload persistent changes. Reuse the current input, save and UI paths from phase 1 onward.

## Phase 1 — Interactive World

### §30 Before code and throughout delivery
- [ ] A0 · P0 · first — Record exact branch/revision and full repository inventory including source, tests, configs, dependency versions, assets and deployment routes. Trace entry → rendering engine/frame loop → input, gameplay, physics, simulation, UI, persistence and deployment; cite paths and explain generated/vendor boundaries. Compare working tree with intended deployment; do not assume parity.
- [ ] A1 · P0 · A0 — For each ID below record existing implementation paths, gaps, incomplete or broken behavior and reproducible observations. Establish fresh functional smoke fixtures and §27 performance baseline before edits. Include visible first playable frame, movement, reload and route refresh. Document priorities and dependencies before starting I1.
- [ ] A2 · P0 · A1, every change — Extend rather than replace. Compare all working behavior including seven districts, fixers, missions, heists, driving, progression and existing bindings against baseline. No silent disablement, hardcoded demos or inert buttons. Reuse models, textures, environments and animations; record source, license, usage rights and attribution per asset group before use. Zero dollars: no paid assets, APIs or dependencies. Keep sensitive configuration out of client, logs and commits. Exercise unavailable asset/service and recover without blank screen or data loss.
- [ ] A3 · P0 · A1, every change — Review for existing conventions, strong types where supported, single owner per rule and modular boundaries (§29). Preserve current Vercel behavior. Separate milestone commits where permitted; no production branch push without explicit authorization.

### §1 Reusable interaction contract
- [ ] I1 · P0 · A1 — Register a second object by data alone: unique stable ID, radius, prompt, action list, requirements, animation, effect sound hook, cooldown, state transition, persistence policy and success/failure feedback. Reject duplicate IDs. Test just inside/outside radius, overlap with stable target, loss of proximity, failed requirements and repeated input during cooldown; exactly one change per accepted action.
- [ ] I2 · P0 · I1 — E by default unless existing control conflicts; show actual binding. One action executes directly, several open a contextual keyboard/touch menu; cancel restores focus and movement, no simultaneous legacy action. Prompt fixtures: Open door, Talk to pedestrian, Enter vehicle, Purchase item, Sit down, Use computer, Enter building, Pick up item, Repair vehicle, Use elevator. Test each with its real provider as it lands; no exposed unconnected actions.

### §4 Objects · P1 · I2 unless noted
- [ ] O1 — Doors and garage doors change passage and collision; suitable windows change open state; elevators select a valid floor and place the player safely. Locked or invalid destinations leave position intact.
- [ ] O2 — Chairs, sofas and public benches seat and release at clear positions; beds start/end rest; televisions toggle viewing, computers open a usable function, light switches alter illumination. Verify two cycles without stuck controls; §13 adds stat effects.
- [ ] O3 — Storage containers and refrigerators open/close; wardrobes switch an available outfit; trash bins accept disposal with confirmation. §14 adds item transfers; cancel preserves contents.
- [ ] O4 — ATMs open account operations, vending machines dispense, shop counters trade, parking meters extend paid time, ticket machines issue admission, fuel pumps increase fuel. Register via I1; verify fuel/parking with V2 and paid transactions with E1/INV in phase 3, once per payment. No empty panels before providers exist.
- [ ] O5 · P2 — At suitable construction sites, equipment changes a worksite state or task step; unavailable equipment explains why.

### §2 Residents · P1 · I2
- [ ] N1 — For every important NPC validate stable identity, name, age, occupation, personality, mood, home, workplace, daily schedule, finances, player relationship, interaction history and personal objectives. Reuse character assets. Greet, converse, ask directions, request information, offer assistance, apologize and insult: each produces a contextual reply or consequence; compare a repeat encounter after reload with a first meeting.
- [ ] N2 — Persist walking and local interaction continuity across near/far boundaries; cap active population, simplify distant updates and compare update counts without duplicating identities. Later providers: exchange numbers → Contacts; ask for employment, trade items, recruit and negotiate → §11/14/10/9; invite to activities → §21; friendship, rivalry and reputation-sensitive replies → §18. For each, test agreement and refusal and check corresponding record only on agreement.

### §3 Access and venue matrix · P1 · I2
- [ ] B1 · P0 — Reuse existing interiors first. For **each venue below**, record entrance and safe return point, opening hours, employees, visitors, interactive objects, services, prices/free policy, lighting, ambient cue (§22) and purpose. Test open/closed boundary, entry, one meaningful action and exit; retain exit after closing. Stream on demand; inaccessible rooms issue no ongoing render work. Repeat visits must not multiply occupants or assets. Access starts now; verify each service at its provider phase.
- [ ] B2 — Restaurants → meal; coffee shops → drink; nightclubs → activity; bars → socialize; hotels → stay; gyms → training; cinemas → screening; casinos → fictional currency only. Providers §§13,21.
- [ ] B3 — Banks → account; car dealerships → purchase; repair shops → service; gas stations → fuel; garages → storage; clothing stores → outfit; barbershops → appearance; supermarkets → groceries; shopping centers → shop selection. Providers §§6,9,13,14.
- [ ] B4 — Offices → work; warehouses → storage; apartment buildings and luxury houses → residence; universities → skill; city hall → civic service; construction sites → task; recording studios → work session; airport → travel service. Providers §§11–14 or local action. Verify selected service changes location, access, task or player state.
- [ ] B5 — Hospitals → care; police stations → case interaction; fire stations → assistance; stadiums → event participation. Providers §§8,15,21.

### §23 Animation · P1 · I2, N1
- [ ] AN — Reuse compatible rigs/clips. Exercise idle, walking, running, sprinting, sitting, standing up, vehicle entry and exit, talking, smartphone use, object interaction, working, eating, exercising and sleeping. Bind later actions at their owning phases. Capture start, interrupt and finish per action; compare travel with stride, verify smooth blends, no foot sliding, frozen legs, repeated one-shots or movement mismatch.

## Phase 2 — Connected City

### §5 Smartphone · P1 · I2, N1, B1
- [ ] PH · P0 — P or documented conflict-free binding opens/closes phone without moving player or stealing text input. Use real system records, not sample feeds. Test each app with empty, populated and unavailable data. Connect later features at named phases; don't count an app as TESTED before all its cases work.
- [ ] PH1 Contacts — Add and view saved NPCs, initiate calls and messages, receive calls, accept/decline. Exchange twice → one contact; reload keeps the same identity.
- [ ] PH2 Messages — Thread NPC conversations, mission offers (§16), business notices (§10), emergency alerts (§8) and relationship messages (§18). Each source event creates one correctly attributed entry; accepting an expired offer cannot start a mission.
- [ ] PH3 Maps — Interactive pan/zoom, district details, custom waypoint set/clear, GPS, mission destinations, property and business markers. Choose a reachable destination, deviate, reroute and arrive; changing target clears obsolete guidance. Synchronize mini-map and vehicle directions.
- [ ] PH4 Vehicles · V2 — List owned vehicles with condition and fuel, locate parked ones and request available ones; repeated requests never duplicate a vehicle, unavailable requests explain why.
- [ ] PH5 Camera — Capture actual game frame, store or export where supported; reopen and compare scene. Unsupported capture/storage leaves game usable with explanation.
- [ ] PH6 Settings — Change phone appearance, wallpaper, notifications and sound; verify visible/audible effect, persistence and master mute precedence.
- [ ] PH7 Bank · phase 3 E1 — Show bank balance, deposit, withdraw, transfer, review history and income/expense statistics. Compare all figures against ledger after reload; reject overdraft and invalid recipient.
- [ ] PH8 Jobs · phase 3 J1 — Browse vacancies, view salaries, apply, accept contracts and track real work progress; unavailable positions cannot be accepted twice.
- [ ] PH9 Properties · phase 3 RE — Browse, purchase apartment and house, manage holdings and collect rental income. Confirm ownership in world and no repeated collection for the same period.
- [ ] PH10 News · phase 4 EV, W, EMS — Report real city events: police activity, business developments, traffic incidents, upcoming events and weather. Match each story to source ID, time and district; suppress duplicates, stale forecasts and fabricated incidents.

### §6 Vehicles · P1 · I2, AN, B1
- [ ] V1 · P0 — Use existing models and placements. Enter/exit safely; start/stop engine, lock/unlock, switch headlights, brake lights, indicators, horn and reverse lights. Check each signal from outside; locked access, blocked exit and stopped engine cannot cause invalid movement. Switch at least two driving perspectives without losing control.
- [ ] V2 — Track ownership, parking position, garage storage, recovery, customization, damage, fuel use, refueling and repairs. Test park → store → recover → reload with one stable vehicle ID. Empty tank prevents powered travel; repairs and refills respect caps. Phase 3 E1: dealership buy/sell changes title and money together; garage and repair shop charge only for delivered services.
- [ ] V3 — Compare at least two vehicle profiles under identical conditions for acceleration, maximum speed, braking distance, handling, weight, fuel consumption, purchase price and durability. Record distinct values and observable simulation effects. HUD speed, fuel, engine condition, gear, damage and navigation (PH3) match state while driving and disappear on exit.

### §7 Traffic · P1 · V1, N2
- [ ] T1 — Seed road scenarios for lane following, signals, intersection stops, avoiding vehicles and pedestrians, appropriate lane changes and parking. Check each expected stop or passage and eventual resumption without overlap or permanent gridlock. With §8/15, verify accident and emergency reactions and yielding to emergency vehicles.
- [ ] T2 — Compare density at fixed locations varying time, district and event separately. Spawn/despawn within configured caps, simplify far simulation and record counts and frame times over repeated routes. Never despawn an occupied player vehicle.

### §22 Audio · P1 · I1, PH, V1, T1
- [ ] AU — Verify contextual non-musical cues for engines, horns, braking, footsteps, traffic, city ambience, doors, phone notifications, shops, nightclubs, interiors and, with §19/8, rain, thunder and emergency sirens. Test near/far attenuation, source cleanup after exit and no overlapping duplicate loops. Use only existing or legally available free assets with documented rights.
- [ ] AU2 — Persist independent master, music, dialogue, vehicles, environment, interface and sound effects controls. Test mute/restore and isolation per bus with permitted test signals; master overrides all. No new music content required.

## Phase 3 — Living Economy

### §9 Economic foundation · P0 · I1, existing progression/save
- [ ] E1 — One persistent ledger for cash, bank balance, deposits, withdrawals, transfers, transaction history, income/expense totals, assets, liabilities and net worth. Reconcile opening + inflows − outflows = closing across accounts; internal transfers are not income. Net worth = cash + bank + other assets − liabilities without double counting. Reject nonfinite, negative, duplicate and insufficient-fund transactions; interrupt, retry and reload without duplication.
- [ ] E2 · E1 — Test each earning source with one qualified completion and one abort: employment, taxi services, food delivery, package delivery, truck driving, construction, security, business management, property rentals, contracts, trading, mechanic work, photography, entertainment jobs and existing missions. Only earned amounts post, once. Integrate with providers below rather than separate reward buttons.
- [ ] E3 · E1 — Verify one correctly itemized expense each for food, fuel, rent, property maintenance, vehicle repairs, business expenses, employee salaries, utilities, fines, medical expenses and clothing. Reconcile timed costs over save/load; §8 owns fine and medical triggers. Compare district prices, opportunities and property values; run repeated buy/sell, clock advance and reward replay tests for unearned gains. Record representative earnings vs living costs per district for tuning.

### §14 Inventory · P0 · E1, O3
- [ ] INV — Validate item IDs, descriptions, counts and applicable capacity for food, drinks, clothing, electronics, tools, keys, mission items, medical items, collectibles and existing equipment. For each category show an allowed use or meaningful restriction. Exercise stacking, use, purchase, sale, drop and pickup; transfer between player, containers, property and vehicle storage. Round-trip reload preserves counts; blocked or interrupted transfers lose nothing. Inventory UI reconciles shops, jobs, properties and missions; no duplicate quest item.

### §11 Careers · P1 · E1, INV, N1
- [ ] J1 — Apply → accept → perform task → earn salary and XP → level up/promote → unlock opportunity → resign/change career. Test below/at promotion threshold, abandoned shift and reload mid-task. Never pay solely for starting. Feed PH8.
- [ ] J2 · J1 — Test each role with distinct objective: taxi driver transports passenger; delivery driver delivers correct order; truck driver completes freight route; mechanic completes service; construction worker finishes site task; security employee completes assigned checks; restaurant employee fulfills order; office worker processes assignment; photographer frames subject; business manager meets operating target; entrepreneur establishes viable operation (BUS). P2 police officer where compatible with §8: complete a public assistance assignment or document conflict. Record objective evidence and payout per role.

### §12 Real estate · P1 · E1, INV, B1
- [ ] RE — Small apartments, luxury apartments, houses, luxury villas, garages, offices, warehouses and commercial properties each need individual price, location, functionality and ownership record. Test purchase, rent, sell and rent to NPCs where applicable; check access before/after transfer, lease income once per period, tenant conflicts and persisted ownership.
- [ ] RE2 · RE — Customize interiors, store belongings and vehicles, invite NPC friends (§18), manage business from home (BUS), sleep, watch TV, use computer, prepare food and change clothes. Verify each applicable action affects actual contents, access, activity or character state and survives re-entry as appropriate.

### §10 Businesses · P1 · E1, INV, RE, N1
- [ ] BUS — Establish, purchase and operate restaurants, coffee shops, nightclubs, hotels, garages, car dealerships, retail stores, delivery companies, transportation companies, offices, warehouses and entertainment businesses. For each type run an open and closed interval with an applicable product/service, customer demand and reconciled ledger.
- [ ] BUS2 · BUS — Interactive dashboard hires/fires employees, sets salaries, buys stock, sets product prices, upgrades equipment, changes operating hours, monitors customers, reviews revenue/expenses, collects profits, expands locations and sells businesses. Verify each command against simulation and balances, prevent repeated profit collection and revoke access after sale. Vary location, pricing, reputation (§18), staffing and demand independently; record corresponding performance changes.

### §13 Lifestyle · P1 · INV, B1, RE
- [ ] L — Bound health, hunger, energy, stamina, strength, mood and where appropriate hygiene. Test eating at restaurants, buying groceries, drinking beverages, sleeping at home, gym exercise, socializing, visiting entertainment, changing clothing, customizing appearance and improving personal skills. Record before/after stats, appearance or possessions for each. Play a representative shift plus commute; record compulsory interruptions and tune so basic needs do not repeatedly interrupt the same task or lock out recovery.

## Phase 4 — City Simulation

### §19 Time and weather · P0 · existing clock, T2, AU
- [ ] W — Advance through sunrise, sunset and night; exercise sunny, cloudy, rain, fog and where appropriate thunderstorms. Verify continuity over midnight and reload. Compare clear/day with changed time or weather for lighting, pedestrian activity, traffic, opening hours, NPC schedules, vehicle handling, event generation, mission availability and ambient audio. Test each consumer with controlled conditions when available. Scale particles and lighting on low presets without changing gameplay rules.

### §20 Districts · P1 · W, E3, T2
- [ ] D — Preserve existing environments in Downtown Core, The Harbor, Neon Strip, Old Town, The Heights, Eastside and The Void; reconcile labels with audit. Record one row per district comparing population density, economic activity, property prices, NPC behavior, business types, traffic levels, reputation requirements, available missions, environmental atmosphere and ambient sounds. Visit each and show at least one distinctive opportunity or activity. Verify gated access again with §18.

### §15 World events · P0 · W, N2, T1, E1
- [ ] EV — Central manager selects eligible time and place, tracks stable event IDs, cooldowns and lifetimes. Seed each case below and test at least one active choice versus ignoring it. Across choices cover helping, participating, investigating and other contextual responses. Define possible consequences per event for money, reputation, relationships, experience, future opportunities and city news; compare expected deltas including explicit unchanged values. Require a meaningful branch difference, no repeat payout or duplicate news on reload, no immediate repeat inside cooldown, and release all temporary actors, markers and restrictions at termination.
- [ ] EV1 · EV — Traffic accidents, vehicle breakdowns, power outages, medical emergencies, road construction and emergency road closures: verify disruption and restoration of affected routes or services.
- [ ] EV2 · EV — Street performances, NPC arguments, lost wallets, citizens requesting help and unexpected job opportunities: verify distinct participant responses and resolved or expired offers.
- [ ] EV3 · EV — Public celebrations, street markets, business openings, sporting events and parties: verify attendance, applicable temporary services and cleanup. Bind PH10 now and §18 social consequences when available.

### §8 Fictional city services · P1 · EV, T1, E1, PH10
- [ ] EMS — Extend existing HEAT state across five distinct escalating wanted levels. Test all transitions upward and downward, bounded values and playable recovery. Cover patrols, witnesses, investigations, vehicle pursuits, arrests, fines, jail gameplay, reputation consequences (§18), wanted-level reduction and police station interactions as game states. Record response and recovery time per level for balance; ensure one fine per resolution and no permanent loss of controls.
- [ ] EMS2 — Trigger accident, medical and fire events. Verify ambulance, firefighters, emergency vehicles, medical assistance, accident and fire response, NPC reactions, traffic yielding, one matching phone alert/news entry and incident closure via EV.

### §2 Routine integration · P1 · W, D, EV, EMS, PH1
- [ ] N3 — Trace one full simulated day for each important NPC: walk, cross roads, travel to work, visit businesses, return home, communicate with peers, attend events and contact player through phone. Inject traffic, emergency, weather and police activity separately; observe reaction and return to routine. Compare near/far/reloaded schedules for consistent identity, place and time.

### §21 Recreation · P1 · L, V3, E1, D
- [ ] FUN — Gym training, racing, taxi challenges, delivery challenges, basketball, original arcade games, fictional casino minigames, photography challenges, street competitions, car customization competitions, collectible hunting, nightclub activities and P2 fishing if suitable locations exist. For each record input, goal, score/progression or reward, exit and retry. Test finish versus abandon; no repeated rewards. Only fictional in-game currency, no paid mechanics, real-money stakes or cash-out.

## Phase 5 — Intelligent Storytelling

### §18 Relationships and reputation · P0 · N1, N3, E1, D, EV
- [ ] R — Exercise stranger, acquaintance, friend, close friend, business partner, rival and enemy states. Record state and value before/after conversations, completed favors, gifts, broken promises, player actions, business decisions and previous encounters. Test boundary crossings both ways and persistence; the same event cannot count twice.
- [ ] R2 — Track reputation separately by district and social group. Compare identical situations at different standings for employment opportunities, business opportunities, NPC dialogue, mission availability, applicable prices and location access. Verify unrelated groups do not change without a defined reason. Recheck N2, RE2, BUS2, EV and EMS consumers.

### §16 Missions · P0 · existing mission runtime, R, EV, PH3
- [ ] M — Extend, do not replace, existing missions. Exercise main story, side, random encounter, employment, business, delivery, investigation, character-specific, district-specific and relationship missions. Include multi-stage progression and optional objectives. Record distinct non-fetch objectives as well as delivery tasks; compare objective variety across catalog.
- [ ] M2 · M — Exercise at least two completion paths, choices, dialogue, checkpoint reload, reward, failure condition and persistent consequence. Skipping an optional goal must not block required progress. Journal shows available, active, completed and failed missions matching runtime; acceptance updates navigation, terminal states clear stale directions and cannot pay twice.

### §17 Gemini Nano story director · P1 · M2, R2, structured saves
- [ ] AI1 — Build bounded structured narrative memory from player decisions, relationships, occupation, reputation, financial status, business ownership, current district, prior missions, personal achievements, fictional criminal history and previous NPC conversations. Change each input independently and inspect context. Reload and confirm important events and interactions remain associated with the right NPC.
- [ ] AI2 · AI1 — Test branching narratives, recurring characters, friendships, rivalries, betrayals, unexpected consequences, business opportunities, career opportunities, personal conflicts and multi-stage storylines. For each fixture verify a supported downstream change, continuity on next encounter and no replay of concluded choices.
- [ ] AI3 · P0 · before accepting any generated output — Strict gameplay schemas and allowlisted domain actions only. Reject malformed payloads, unknown IDs, unsupported mechanics, out-of-range values, executable content and unrestricted state edits without mutation. Validate valid output through normal rules. With Gemini Nano missing, denied, timed out or invalid, identical state/seed yields identical playable scripted fallback. No paid AI APIs; test without network. A fallback-only run does not verify the generated path.

## Phase 6 — Production Quality

These are integration gates. Apply persistence, accessible controls, performance measurement, portability and regression checks incrementally from A0, not only at the end.

### §25 Saves · P0 · existing save adapter plus every state owner
- [ ] S1 — Give each field a distinct non-default fixture, save, restart, compare by value and stable ID, then perform a dependent action. Cover player position, player statistics, money, bank account, inventory, vehicle ownership, vehicle condition, properties, businesses, employees, relationships, reputation, mission progress, career progress, phone contacts, important conversations, AI narrative memory, settings, world time and important world states. Check no duplicate vehicles, payouts or dialogue milestones. Exclude transient simulation objects; compare serialized size before/after repeated travel.
- [ ] S2 — Exercise automatic and manual saves across at least two independent slots, version detection, backward-compatible migration where possible, export and import into a clean profile. Verify older fixtures, unsupported future versions, truncated/corrupt input, storage exhaustion and interrupted writes. Recover last valid save without overwriting it; show an actionable error, never silently reset. Record unsupported versions and recovery steps.

### §24 UI and HUD · P1 · I2 and each gameplay provider
- [ ] UI — Verify live health, energy, money, mini-map, current objective, location, prompts, notifications, wanted level, vehicle HUD, inventory, mission journal, smartphone, business dashboards, property management and settings against underlying records. Exercise all buttons including return, cancel and invalid contexts; hide irrelevant panels, resolve overlapping overlays and restore focus. Compare on foot, driving, indoors and in menus at smallest/largest supported resolutions and phone viewport. No clipping, obstructed primary action or expensive transitions.

### §26 Settings and accessibility · P0 · UI, AU2, baseline bindings
- [ ] SET1 — Change each graphics quality preset, resolution scale, render distance, shadow quality, texture quality, NPC density, traffic density and audio setting independently. Verify actual runtime effect, save/reload and restore defaults. Test fullscreen enter, exit and denial without losing input.
- [ ] SET2 — Verify independent mouse and camera sensitivity, conflict-aware key rebinding including prompt updates, subtitles, reduced motion, interface scaling and P2 controller support where practical including disconnect. Preserve existing working controls. Test keyboard-only menu operation, visible unobscured focus, escape and focus return, real labelled controls, meaningful alternatives for images and non-text cues, touch targets, screen-reader announcements, text contrast ≥4.5:1 and non-color indicators. Check WCAG 2.2 AA, 320 CSS px menu reflow, 200% zoom and reduced-motion behavior. Record specific gaps; do not infer compliance from automation alone.

### §27 Performance · P0 · A1 baseline; profile each phase
- [ ] PERF1 — Compare before/after for each applicable technique: level of detail, frustum and distance culling, object pooling, instanced rendering, static mesh batching, shared materials, texture optimization, lazy asset loading, interior streaming, spatial partitioning, efficient collision detection, distance-based NPC simulation, slower distant entity updates, efficient traffic simulation, memory cleanup and optimized physics. Document evidence or applicability decision per technique. Recheck visible content, collisions, population continuity and feature parity; no benchmark-only removals.
- [ ] PERF2 — Test low, medium, high and ultra where supported. Pin revision, mainstream desktop CPU/GPU/RAM, browser, resolution, preset, seed, population, cache state and route. Measure cold start to first controllable frame, warm reload, dense walk, drive, interior round trip and event load. Suggested protocol: three matched runs, 60 seconds per active route; record median FPS, p95 frame time in ms, peak draw calls/frame, peak and retained memory with units and source, loading times in seconds. Repeat entry/exit ten times and compare retained counts after cleanup. If unavailable, record measurement gap and reason, never zero. Agree numeric budgets against A1 before tuning; flag regressions and require measured resolution or explicit disposition. No smoothness claim without representative hardware data.

### §28 Development tooling · P1 · instrumentation from A1
- [ ] DBG1 — Development-only monitors for FPS, frame time, entity count, NPC count, vehicle count, draw calls, memory where supported and position coordinates. Compare with known scene counts, position and independent profiler sample; unsupported memory readings clearly identified.
- [ ] DBG2 — In isolated test state verify teleportation, time adjustment, weather adjustment, event triggering, mission triggering, NPC spawning, vehicle spawning, economy testing and save inspection. Check each tool changes or displays exactly the intended fixture, rejects invalid inputs and resets cleanly. P0 release check: production build exposes no usable debug commands through menus, shortcuts, URL parameters or globals.

### §29 Portable architecture · P0 · A0, A3
- [ ] PORT — Document module owners and interfaces for rendering, physics, input, gameplay logic, world simulation, AI, audio, save management, UI and platform integrations. Replace browser storage/input/AI with test adapters; advance gameplay and round-trip state without DOM calls in domain logic. Verify current Vercel-compatible build paths and refresh locally. No Steam release, new paid distribution dependency or platform rewrite required.

## Cross-phase verification and reporting

### §32 Repeat after **each** phase · P0 · phase changes, A1
- [ ] QA — Run existing automated tests, lint, type checks and production build using audited project commands. Record commands, revision, environment, counts, failures and logs. Missing tooling → BLOCKED for that check with reason and exact next action, never a pass. Add critical automated cases where practical: interaction arbitration, state round trips, duplicate transactions/rewards, transitions, traffic lifecycle, AI schema and fallback.
- [ ] QA2 — In the built game verify first visible controllable frame, desktop and phone-sized interaction paths, new success/error cases, save/reload, old functionality per A2 and matched PERF2 routes. Compare against baseline; reproduce, fix and retest regressions, document known limitations. Require fresh evidence before completion. If execution ends early preserve the last coherent working build, record exact resumption point and finish its checks before advancing.

|Phase|Tests|Lint|Types|Build|Gameplay|Saves|Regression|Performance|Evidence / remaining work|
|---|---|---|---|---|---|---|---|---|---|
|1|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|A0 first|
|2|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|After 1|
|3|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|After 2|
|4|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|After 3|
|5|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|After 4|
|6|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|NOT STARTED|After 5|

### §33 Tracking · P0 · A0 onward
- [ ] LOG — Maintain DEVELOPMENT_ROADMAP.md with the IDs above, phases, priorities, dependencies and acceptance cases. Replace the template lines below with current evidence; add one line per divergent case. Record bugs with reproduction, expected vs actual, affected build and retest. Maintain CHANGELOG.md with meaningful player-facing, technical and migration changes per milestone, not planned work presented as delivered.

|ID / case|Implementation|Verification|Revision / evidence|Known bugs / limitations|Remaining work / blocker resolution|
|---|---|---|---|---|---|
|A0 / A1|IMPLEMENTED|TESTED|b5476b4 · 81 node tests, 15 keyboard browser checks, world-loop desktop+touch, 8 interiors desktop+touch, live URL verified by Vercel API|Software WebGL is ~0.55 FPS; no hardware GPU sample yet. Live page render not sampled from inside the sandbox (no DNS egress)|Capture a hardware-GPU FPS sample; map remaining providers|
|I1 nearest speaker|IMPLEMENTED|TESTED|0597619 · venue-state.test.mjs|Only eligible speakers|General object registration remains open|
|I2 Victor / BEK|IMPLEMENTED|TESTED|0597619 · world-loop.cjs|Direct buttons, no general menu|Cover vehicles and cancel|
|B4 BEK shift payout / duplicate / reload|IMPLEMENTED|TESTED|0597619 · world-loop.cjs|Separate from generic work|Test midnight crossing|
|O2 club light on + reload|IMPLEMENTED|TESTED|0597619 · world-loop.cjs|State text verified, not pixel color|Verify off and two complete cycles|
|B1 eight room entry / draw / exit|IMPLEMENTED|TESTED|0597619 · interiors-browser.cjs|Camera placed at doors|Walk street routes, check closing hours|

|Phase / revision / hardware / route / preset|FPS|p95 ms|Draw calls|Memory|Cold / warm seconds|Delta vs baseline / limitation|
|---|---|---|---|---|---|---|
|A1 bc47f1a / software WebGL / W / default|0.55|unmeasured|815|94 MB JS|6.79 debug ready / —|Single sample, 37 GLB requests|
|A1 0597619 / same setup|0.54|unmeasured|944|83.4 MB JS|9.09 debug ready / —|+2.30 s, +129 calls, 38 GLB requests. Mean 1838 ms vs 1835; both 1.68 units. Different streamed workload; no causal conclusion.|

### §34 Milestone report · P0 · QA, QA2, LOG
- [ ] REPORT — For each milestone record phase, revision and scope; implemented features by ID; modified files and added files separately; new controls and available interactions; architecture changes; test, lint, type, build and performance results with evidence; known limitations; remaining tasks in execution order, exact next file/action and verification command. Distinguish local build from deployment. Never claim untested functionality works.

**Coverage index (brief section → owning phase):** 1: 1–4, 23, 30; 2: 5–7, 22; 3: 9–14; 4: 8, 15, 19–21 plus §2 routine integration; 5: 16–18; 6: 24–29; all phases: 31–34. Where a later provider is named, test its integration at that phase, not as an assumed result of the earlier registration.

### §35 Verification log · b5476b4 · local + production
- [x] VERIFY — Measured on `main` at `b5476b4`, which is also the production revision on Vercel (`dpl_HXuXsXrEYFjMFz3SSimDMnMwUKbg`, READY/PROMOTED, aliased to `neon-city-3d-khaki.vercel.app`; `ssoProtection` is null, so it opens without a Vercel login).

|Check|Route|Result|
|---|---|---|
|Unit + integration|`node --test tests/*.test.mjs tests/game-session-check.mjs`|81 pass, 0 fail (41.7 s)|
|Keyboard + pointer-lock|`tests/browser-keyboard-check.cjs`|15/15 pass, 0 uncaught exceptions|
|Venues, shifts, dialogue, save/reload|`tests/world-loop.cjs`|passed at 960×540 and 320×740 touch|
|Eight interiors entry/draw/exit|`tests/interiors-browser.cjs`|8/8 at 960 and 8/8 at 320, no overflow|
|Scene renders|headless Chromium + SwiftShader, `?debug`|218,706 triangles, 893 calls, 490 geometries, 5 NPCs, 0 page errors, 0 failed requests|
|Frame not black|PNG luma analysis|mean 82.6, max 255, 92.2% above luma 25, 569 colour buckets; sky 75.3 / mid 81.1 / ground 91.5|

**Limitations recorded, not resolved**
- Only software WebGL is available here (SwiftShader, about 0.55 FPS, 1838 ms mean frame), so movement and heists were verified through the suites and the game's own input state rather than by eye at speed. A hardware-GPU FPS sample is outstanding.
- The sandbox has no DNS egress, so the live page could not be fetched from inside it. Production was confirmed through the Vercel API (READY, PROMOTED, alias assigned).
- NPC AI on the web (WebLLM / Gemini Nano) is still not on `main`; `window.__nc.nano` exists but no backend is wired. Separate task.
