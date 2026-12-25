# Implementation Plan: Real police pressure and hidden phone cheats

## Overview
Make higher wanted levels genuinely dangerous: officers use ranged pulse fire with an aiming telegraph, and police helicopters join at 4–5 stars. Add a San Andreas-style, repeatable cheat catalog hidden inside the phone, with a checklist of hints and masked codes.

## Architecture Decisions
- Keep combat and helicopter simulation pure in separate modules so rules are unit-tested headlessly.
- Use procedural THREE meshes for helicopters; no new external model dependency.
- Gate the cheat panel behind repeated taps on a subtle phone build label; codes are entered in a form (works with keyboard and phone keyboard).
- Cheat effects map to existing game systems (wanted, health, money, gravity, time, vehicle speed) plus a helicopter showcase.

## Task List
- [x] Task 1: Ranged police combat rules (`js/police-combat.js`, unit tests) — delegated.
- [x] Task 2: Police helicopter simulation/views (`js/police-air.js`, unit tests) — delegated.
- [x] Task 3: Cheat catalog/matcher/discovery (`js/cheat-codes.js`, unit tests) — delegated.
- [x] Task 4: Integrate officer ranged fire, damage, tracers and death handling into `js/game.js`.
- [x] Task 5: Integrate helicopters and cheat helicopter showcase into `js/game.js`.
- [x] Task 6: Hidden phone Neon Input app, checklist UI and cheat effects in `index.html`, `phone.css`, `js/property-phone.js`, `js/game.js`.
- [x] Task 7: Browser E2E for cheat discovery/activation, ranged police damage and helicopter presence.
- [x] Task 8: Full verification, docs/changelog, deploy.

## Risks and Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Police become unfair | High | Telegraph aim, cooldown, LOS gating, dodging accuracy penalty, god-mode/cheat escape |
| Mobile frame cost | Medium | Procedural low-poly helicopters, pooled views max 2 |
| Existing wanted tests regress | Medium | Keep wanted/police APIs intact; additive systems |
