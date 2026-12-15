// Reactions temporarily own the actor's position, then guide them back to their route.
export function react(actor, random = Math.random) {
  actor.intent = actor.police || random() < .35 ? 'fight' : 'run';
  actor.remaining = 5 + random()*4;
}
export function moveActor(actor, home, player, heat, dt, collide) {
  const pos = (actor.holder || actor.obj).position;
  const dx = player.x-pos.x, dz = player.z-pos.z;
  const distance = Math.hypot(dx,dz);
  if (actor.police && heat >= 10 && distance < 68) {
    actor.intent = 'fight'; actor.remaining = 2;
  }
  if (!actor.intent) return false;
  if ((actor.remaining -= dt) <= 0) actor.intent = 'return';
  const back = actor.intent === 'return', flee = actor.intent === 'run';
  const x = back ? home.x-pos.x : flee ? -dx : dx;
  const z = back ? home.z-pos.z : flee ? -dz : dz;
  const len = Math.hypot(x,z);
  if (back && len < .3) {
    actor.intent = null; pos.x=home.x; pos.z=home.z;
    if (actor.obj) { actor.obj.rotation.y=Math.PI; actor.walk?.setEffectiveWeight(0); actor.idle?.setEffectiveWeight(1); }
    return false;
  }
  const reach = actor.police ? 7 : 1.6;
  const moving = back || (flee ? distance < 30 : distance > reach);
  if (moving && len) {
    const step = Math.min(len, dt*(back ? 2.7 : flee ? 4.6 : 3.6));
    [pos.x,pos.z] = collide(pos.x+x/len*step,pos.z+z/len*step);
  }
  (actor.holder || actor.obj).rotation.y = Math.atan2(x,z);
  actor.walk?.setEffectiveWeight(moving ? 1 : 0).setEffectiveTimeScale(2);
  actor.idle?.setEffectiveWeight(moving ? 0 : 1);
  return !back && !flee && distance <= reach;
}
