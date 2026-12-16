# Phase 1 · First interaction loop (unreleased)

Base `bc47f1a` (Street Drive), implementation `0597619`, tests `b0cef94`. This is a local static web build, not a production release. Compared with main, the package also includes the earlier Street Drive changes listed in STREET-DRIVE.md.

- At BEK, E enters or exits. T talks to the nearest eligible character instead. On touch choose the named door or Talk button. Previously the door took priority over Victor at the same coordinates. The two choices now work independently.
- Inside BEK press R or select Work. Earn $60 for four in-game hours and eight health, once per game day. Eight health or less blocks work. This is a studio-specific limit, not a change to the existing generic work action.
- In After Dark, R switches the lights. The light mode and studio shift day now survive reload in optional `venueState` fields on the existing v1 local save. Old saves default to rose and an unused shift. Failed room saves show a warning. No server or new dependency.

Modified since Street Drive: `index.html`, `js/game.js`, `js/game-session.js`, `js/interiors.js`. Added: `js/venue-state.js` (eligibility and state), `tests/venue-state.test.mjs`, `tests/world-loop.cjs`, `DEVELOPMENT_ROADMAP.md`, `BASE_INVENTORY.txt`, this log.

## Reproduce

Serve the extracted root with `python3 -m http.server 8193` and open http://localhost:8193/ . Use Node 24 with Playwright available and Chromium installed. Set BASE_URL=http://127.0.0.1:8193 and optionally CHROME_PATH to the installed browser executable.

- `node --test tests/*.test.mjs tests/game-session-check.mjs`: 81 passed. `node --check` passed for 43 JS/test files. No project lint, type-check or compilation script; native static modules loaded in Chromium.
- `node tests/world-loop.cjs`: keyboard 960×540 and touch emulation 320×740 passed. Confirmed new payout, repeat rejection, persisted light label and cooldown after navigation, dialogue launch. New button measured 44 px high, with a visible-focus CSS rule and white on #102741. Not a full accessibility audit.
- `node tests/interiors-browser.cjs`: all eight rooms on desktop and emulated 320×640 passed draw, center pixel, collision endpoint, return position, rotation, focus and cleanup assertions. Both suites place the camera at entrances and skip continuous street drawing. They do not establish normal street travel or physical phone performance.
- Rendered W walk: see DEVELOPMENT_ROADMAP.md §33. Software rendering was too slow for release validation. No performance improvement claimed.

Next: profile streaming and input on a real GPU using the matched §27 route. In `js/interiors.js` extract registration and proximity rules into a shared interaction registry, add radius and duplicate-ID tests, then repeat the above commands. Verify overlapping car/door choices, heist travel and restored look before extending room services. Phase 1 remains open.
