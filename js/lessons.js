// The first contract teaches four things, one line at a time: walk to Mara, talk, drive, hide.
// Pure: the game says what is happening, this says which line belongs on screen.
export const DRIVE_CALL_M = 40; // a task further off than this, on foot, is worth a car
const TALK_M = 3.2, DRIVE_SPEED = 5;

const TEXT = {
  walk: ['[W][A][S][D] walk · mouse looks · follow the blue line to Mara',
    'Left stick moves · right stick looks · follow the blue line to Mara',
    'Left stick walks · right stick looks · follow the blue line to Mara'],
  talk: ['Press [E] to talk to Mara', 'Tap Use to talk to Mara', 'Press [A] to talk to Mara'],
  drive: ['Too far to walk · stand by a parked car and press [E]',
    'Too far to walk · stand by a parked car and tap Use',
    'Too far to walk · stand by a parked car and press [A]'],
  unlocked: 'Click the city to look around · [W][A][S][D] walk · follow the blue line to Mara',
  seen: 'They can see you · turn corners until they lose you',
  searching: 'They lost you · stay out of sight until the stars are gone',
};

// `state` is the story state (js/story-state.js): what is learned is saved with the run.
export function createLessons({ state }) {
  let current = null, hot = false;
  const known = id => state.data.lessons.includes(id);

  // ctx: { enabled, inRange, answered, driving, speed, stars, searching, targetDistance,
  //        metDistance, panelOpen, indoor, touch, pad, locked (the mouse looks) }
  function update(ctx) {
    current = null;
    if (!ctx.enabled) { hot = false; return null; }
    if (ctx.answered) { state.learn('walk'); state.learn('talk'); }
    else if (ctx.inRange || ctx.metDistance <= TALK_M) state.learn('walk');
    if (ctx.driving && Math.abs(ctx.speed) >= DRIVE_SPEED) state.learn('drive');
    if (ctx.stars > 0) hot = true;
    else if (hot) { hot = false; state.learn('hide'); }
    if (ctx.stars > 0 && !known('hide')) current = 'hide';
    else if (!known('walk')) current = 'walk';
    else if (!known('talk')) current = ctx.inRange ? 'talk' : 'walk';
    else if (!known('drive') && !ctx.driving && ctx.targetDistance > DRIVE_CALL_M) current = 'drive';
    return current;
  }

  // The line for the hint row, or null when the usual hints have the floor.
  function text(ctx) {
    if (!current || ctx.panelOpen || ctx.indoor) return null;
    if (current === 'hide') return ctx.searching ? TEXT.searching : TEXT.seen;
    if (current === 'walk' && !ctx.pad && !ctx.touch && ctx.locked === false) return TEXT.unlocked;
    return TEXT[current][ctx.pad ? 2 : ctx.touch ? 1 : 0];
  }

  // An arrest wipes the stars: that is not an escape, so nothing was learned.
  const caught = () => { hot = false; };

  return { update, text, caught, get current() { return current; } };
}
