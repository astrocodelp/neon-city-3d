// The host's police as the other games see them. It has the parts of police-system.js that maps,
// witnesses and aiming read (cruisers, officers.list), and moves the ordinary views.
import { setGait } from '../street-life.js';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** officers: createOfficerViews; car(row), heli(row) -> a view with sync() and dispose(). */
export function createPoliceMirror({ officers, car, heli }) {
  const cruisers = [], list = [], helicopters = [];
  let time = 0, target = null;
  function match(have, rows, make, drop) {
    for (const o of [...have]) if (!rows.some(r => r[0] === o.key)) { drop(o); have.splice(have.indexOf(o), 1); }
    for (const r of rows) {
      let o = have.find(q => q.key === r[0]);
      if (!o) { o = make(r); if (!o) continue; have.push(o); }
      o.to = r;
    }
  }
  function officer([key, x, z, yaw]) {
    const free = officers.list.find(v => !v.used);
    if (!free) return null;
    const o = { key, id: free.id, kind: 'crew', state: 'chase', x, z, yaw, sign: null, view: null };
    o.view = officers.spawn(o);
    return o.view && o;
  }
  return {
    cruisers, helicopters, officers: { list }, lastKnown: null, unseenFor: 0,
    get count() { return cruisers.length; },
    read(m, hunted) {
      if (hunted && m.unseen < 1.5) target = { x: hunted.x, z: hunted.z }; // the light stays where the crew last saw them
      match(cruisers, m.cars, ([key, x, z, heading]) => { const c = { key, id: key, x, z, heading, speed: 0, mode: 'chase' }; c.view = car(c); return c; }, c => c.view?.dispose());
      match(list, m.cops, officer, o => officers.free(o.view));
      match(helicopters, m.helis, ([key, x, y, z, heading]) => { const h = { key, id: key, x, y, z, heading, rotor: 0, mode: 'orbit' }; h.view = heli(h); return h; }, h => h.view?.dispose());
    },
    update(dt) {
      time += dt;
      const k = 1 - Math.exp(-9 * dt);
      const ease = (o, x, z) => { if (Math.hypot(x - o.x, z - o.z) > 20) { o.x = x; o.z = z; } else { o.x += (x - o.x) * k; o.z += (z - o.z) * k; } };
      for (const c of cruisers) { ease(c, c.to[1], c.to[2]); c.heading += wrap(c.to[3] - c.heading) * k; c.view?.sync(c, time); }
      for (const h of helicopters) {
        ease(h, h.to[1], h.to[3]); h.y += (h.to[2] - h.y) * k; h.heading += wrap(h.to[4] - h.heading) * k;
        h.rotor += dt * 28; h.searchlight = target ? { x: target.x, y: 0, z: target.z } : null;
        h.view?.sync(h, time);
      }
      for (const o of list) {
        ease(o, o.to[1], o.to[2]); o.yaw += wrap(o.to[3] - o.yaw) * k;
        const v = o.view, down = !!o.to[5];
        o.state = down ? 'down' : 'chase';
        if (down !== !!v.incapacitated) {
          // A hit of our own shows at once; the host has half a second to agree.
          o.odd = (o.odd || 0) + dt;
          if (down || o.odd > 0.5) { v.incapacitated = v.dead = down; if (!down) { v.health = 100; v.fall = 0; v.holder.rotation.x = v.holder.rotation.z = 0; } o.odd = 0; }
        } else o.odd = 0;
        if (v.incapacitated) continue;
        v.holder.position.x = o.x; v.holder.position.z = o.z; v.holder.rotation.y = v.yaw = o.yaw;
        setGait(v, o.to[4], o.to[4] > 0.3, dt);
        v.mixer?.update(dt);
      }
      officers.draw(list, dt);
    },
    /** The host's name for the officer behind one of our views. */
    hostId: viewId => list.find(o => o.id === viewId)?.key ?? null,
    clear() {
      for (const c of cruisers) c.view?.dispose();
      for (const h of helicopters) h.view?.dispose();
      for (const o of list) officers.free(o.view);
      cruisers.length = helicopters.length = list.length = 0;
      officers.draw(list, 0);
    },
  };
}
