// The camera behind the car. Pure, so the view can be tested without a renderer.
import { specOf } from './vehicle-classes.js';

export const BASE_FOV = 72;

// The field of view is vertical: an upright phone at 72 sees only 37 degrees across.
// Above 86 the top and bottom edges stretch.
export function fovFor(aspect) {
  return aspect >= 1 || !(aspect > 0) ? BASE_FOV : Math.min(86, BASE_FOV + (1 - aspect) * 28);
}

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createChaseCamera({ reduced = () => false } = {}) {
  let yaw = null, ahead = 0, boom = null;
  return {
    reset() { yaw = null; },
    // car = { model, x, z, heading, speed, slip }; clear(x, z) says whether no wall is there.
    update(car, dt, { aspect = 1, clear = () => true } = {}) {
      const upright = aspect < 1, { cls, L, H } = specOf(car);
      // Further back and higher behind a long, tall vehicle, or it would fill the screen.
      const more = cls === 'motorcycle' ? -0.8 : Math.max(0, L - 4.8) * 0.75, lift = Math.max(0, H - 1.8) * 0.8;
      const want = car.heading - (car.slip || 0) * 0.5;
      // Look past the car, down the road. Reversing looks at the car itself.
      const aim = car.speed < -1 ? 0 : upright ? 6 : 4;
      if (yaw === null) { yaw = want; ahead = aim; boom = null; }
      yaw += wrap(want - yaw) * (reduced() ? 1 : 1 - Math.exp(-7 * dt));
      // Eased, or a bumper touch that flips the sign of the speed jumps the view.
      ahead += (aim - ahead) * (1 - Math.exp(-3 * dt));
      const full = 7 + 1.4 * Math.min(1, Math.abs(car.speed) / 25) + (upright ? 1.2 : 0) + more;
      let room = full;
      for (let d = 2; d <= full; d += 0.5) {
        if (!clear(car.x - Math.sin(yaw) * d, car.z - Math.cos(yaw) * d)) { room = d - 0.5; break; }
      }
      // Shorten at once before a facade, lengthen slowly so it does not pop.
      boom = boom === null ? room : Math.min(room, boom + 6 * dt);
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      return {
        x: car.x - sin * boom, y: (upright ? 5 : 4.2) + lift, z: car.z - cos * boom,
        lx: car.x + sin * ahead, ly: 1.4, lz: car.z + cos * ahead,
      };
    },
  };
}
