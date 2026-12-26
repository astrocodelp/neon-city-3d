// Is the trigger held? Automatic guns go on firing until it is let go: mouse, F, the touch button or RT.
// game-session.js still turns the first press into a shot; this only watches.
export function createTrigger({ target = globalThis, pads = () => globalThis.navigator?.getGamepads?.() ?? [] } = {}) {
  const held = new Set();
  let locked = false; // a held trigger counts only once a shot was really fired with it
  const press = by => held.add(by), letGo = by => { held.delete(by); if (!held.size) locked = false; };
  const on = (type, run) => target.addEventListener?.(type, run, true);
  on('mousedown', e => { if (e.button === 0) press('mouse'); });
  on('mouseup', e => { if (e.button === 0) letGo('mouse'); });
  on('keydown', e => { if (e.code === 'KeyF') press('key'); });
  on('keyup', e => { if (e.code === 'KeyF') letGo('key'); });
  on('pointerdown', e => { if (e.target?.closest?.('#fireWeapon')) press('touch'); });
  for (const type of ['pointerup', 'pointercancel']) on(type, () => letGo('touch'));
  on('blur', () => { held.clear(); locked = false; });
  const pad = () => { if ([...pads()].some(p => (p?.buttons?.[7]?.value ?? 0) > .5)) press('pad'); else if (held.has('pad')) letGo('pad'); };
  return {
    /** After every shot that went off. */
    fired(auto) { pad(); locked = !!auto && held.size > 0; },
    /** Should this frame fire again? */
    again(combat) {
      if (!combat.equipped || !combat.weapons[combat.active].auto) { locked = false; return false; }
      pad();
      return locked && !combat.cooldown && !combat.remaining && combat.ammo > 0;
    },
  };
}
