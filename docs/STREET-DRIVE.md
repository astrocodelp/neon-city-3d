# Neon City — Street Drive
Run `python3 -m http.server 8000` in the extracted folder and open http://localhost:8000 in a WebGL2 browser. Do not double click index.html: GLB modules require HTTP.

Walk a few steps right (D) until the car prompt. E gets in. W/S accelerate or reverse, A/D steer, Space brakes. Stop and use E to exit. Q toggles an arcade prop, F triggers the effect and R reloads. On touch screens use the buttons above the actions strip. The four parked cars are interactive; ambient traffic is not.

1. Entry: js/player-vehicles.js, js/vehicle-system.js, js/game.js and index.html — curbside placement, heading, repeat ownership, prompts and camera.
2. Driving: js/vehicle-system.js and js/game.js — 1/60 second maximum driving step, smoothed steering, brake priority, three-disc collision checks and shortening chase camera.
3. Arcade animation: js/arcade-gear.js, js/combat-system.js, js/game-session.js and js/game.js — timed reload and burst, recoil, charge display and reduced motion.
4. Actors: js/street-effects.js, js/traffic-sim.js, js/game.js — ambient pauses, smoke, phones, patrol props, flinch, red particles and fall. index.html and game.css add touch actions.
5. Tests: tests/gameplay-systems.test.mjs adds ownership, chassis, braking and reload checks. Run `node --test tests/*.test.mjs` on Node 22+ in the source checkout.

No engine migration, model edits, external services or extra downloads. All effects are procedural. The prototype uses simple collision volumes and whole-character falls, not a rigid body or skeletal ragdoll simulation.
