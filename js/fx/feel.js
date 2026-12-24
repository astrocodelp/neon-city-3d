// Ties the driving feel together: chains (flow.js), tyre marks and sparks (ground-marks.js), the
// small line that names them, and the one lesson about sliding.
import { createFlow } from './flow.js';
import { createGroundMarks } from './ground-marks.js';
import { SLIDE } from '../vehicle-system.js';
import { specOf } from '../vehicle-classes.js';

const HARD = { steer: 0.7, speed: 12, seconds: 0.45, corners: 3 }; // what counts as a hard corner

export function createFeel({ events, scene, getCar, getCars = () => [], getCruisers = () => [], low = () => false,
  reduced = () => false, teach = null, doc = document }) {
  const flow = createFlow({ emit: (name, detail) => events.emit(name, detail) });
  // Made at the first skid, so walking costs nothing; made again when the quality changes sides.
  let marks = null, marksLow = null;
  const ground = () => {
    if (marks && marksLow === low()) return marks;
    marks?.dispose();
    marksLow = low();
    return (marks = createGroundMarks(scene, marksLow ? { marks: 64, sparks: 0 } : {}));
  };
  const line = Object.assign(doc.createElement('div'), { id: 'fx-flow', hidden: true });
  line.setAttribute('aria-hidden', 'true'); // an extra: the balance in the HUD says it too
  doc.body.append(line);
  let text = '', kind = '', left = 0, corners = 0, turning = 0, drip = 0;

  function show(words, look = '', seconds = 1.3) {
    left = seconds;
    if (words === text && look === kind) return;
    text = words; kind = look;
    line.textContent = words; line.className = look; line.hidden = !words;
    if (words && !reduced()) { line.classList.remove('pop'); void line.offsetWidth; line.classList.add('pop'); }
  }
  const times = word => (flow.state.mult > 1 ? `${word} · x${flow.state.mult}` : word);

  events.on('flow:near', () => show(times('Close call')));
  events.on('flow:bank', ({ pay }) => show('+$' + pay, 'cash', 1.8));
  events.on('flow:lost', () => show('Chain lost', 'lost'));
  events.on('police:pit', () => flow.touch());
  events.on('vehicle:person', () => flow.crash()); // no chain pays for driving into people
  events.on('vehicle:collision', info => {
    if (info.impact >= 6) flow.crash(); else flow.touch();
    const car = getCar();
    if (!car || reduced() || info.impact < 4) return;
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
    // Where the bodywork of this class meets the wall.
    const { cls, W, L, half } = specOf(car), wide = cls ? W / 2 + 0.13 : 1.05, ahead = cls ? half : 1.3, nose = cls ? L / 2 - 0.3 : 2.1;
    if (info.side) ground().spark(car.x + cos * info.side * wide + sin * ahead, 0.7, car.z - sin * info.side * wide + cos * ahead, -cos * info.side, sin * info.side, info.impact);
    else { // zone: which end was hit; without it, the car already bounces back, so it was going the other way
      const way = info.zone ? (info.zone === 'rear' ? -1 : 1) : car.speed > 0 ? -1 : 1;
      ground().spark(car.x + sin * way * nose, 0.7, car.z + cos * way * nose, -sin * way, -cos * way, info.impact);
    }
  });

  function lesson(car, dt) {
    if (!teach?.due()) return;
    if (car.slide > SLIDE.held) { teach.done(); return; } // found it alone
    if (Math.abs(car.steering || 0) > HARD.steer && car.speed > HARD.speed) {
      const before = turning;
      turning += dt;
      if (before < HARD.seconds && turning >= HARD.seconds && ++corners >= HARD.corners) { teach.show(); teach.done(); }
    } else turning = 0;
  }

  return {
    flow,
    get marks() { return marks; },
    update(dt, braking = false) {
      const car = getCar();
      if (car && (car.health ?? 100) <= 0 && !reduced() && !low() && (drip -= dt) <= 0) {
        drip = 0.12 + Math.random() * 0.5;
        const nose = specOf(car).L / 2 - 0.7;
        ground().drip(car.x + Math.sin(car.heading) * nose, 0.3, car.z + Math.cos(car.heading) * nose);
      }
      flow.update(dt, { car, cars: car ? getCars() : [], police: car ? getCruisers() : [] });
      if (car) {
        const bite = car.slide > 0.35 ? car.slide : braking && car.speed > 12 ? 0.4 : 0;
        if (bite) ground().skid(car, bite); else marks?.lift();
        if (flow.sliding > 0.25) {
          const ready = car.charge >= SLIDE.enough;
          show(ready ? 'Boost ready' : times('Slide'), ready ? 'ready' : '', 0.4);
        } else if (car.boost > 0 && !left) show('Boost', 'ready', 0.4);
        lesson(car, dt);
      } else marks?.lift();
      marks?.update(dt);
      if (left && (left = Math.max(0, left - dt)) === 0) show('', '', 0);
    },
  };
}
