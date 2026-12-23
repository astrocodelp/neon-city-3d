// One notice at a time on the message row. The queue is pure (times in seconds are passed in);
// createBanner puts it on screen.
import { face } from './art.js';

export function createBannerQueue({ ttl = 6, gap = 2, stale = 20, max = 3 } = {}) {
  let waiting = [], current = null, shown = 0, last = null, idle = gap;
  const same = (a, b) => a && a.app === b.app && a.title === b.title;
  return {
    // false: too many are waiting, so this one is only a badge.
    push(notice, t) {
      if (same(current, notice)) { Object.assign(current, notice); return true; }
      const at = waiting.findIndex(w => same(w.notice, notice));
      if (at >= 0) { waiting[at].notice = notice; return true; }
      if (waiting.length >= max) return false;
      waiting.push({ notice, t });
      return true;
    },
    // The notice that should be on screen now. While not free its own clock stands still.
    tick(t, free) {
      const dt = last === null ? 0 : Math.max(0, t - last);
      last = t;
      waiting = waiting.filter(w => t - w.t <= stale);
      if (current && free) {
        shown += dt;
        if (shown >= ttl) { current = null; idle = 0; return null; }
      }
      if (!free) return null;
      if (!current) {
        idle += dt;
        if (idle < gap || !waiting.length) return null;
        current = waiting.shift().notice;
        shown = 0;
      }
      return current;
    },
    // Opened by the player: it is read, so it goes.
    take() { const notice = current; current = null; idle = 0; return notice; },
    clear() { waiting = []; current = null; },
    get current() { return current; },
    get size() { return waiting.length + (current ? 1 : 0); },
  };
}

// Anything here owns the message row or asks for attention first. Not the hint line: a newcomer has one
// for the whole first contract, so on touch the hint steps aside instead (phone.css).
const BUSY = ['narrative', 'story-call', 'notice', 'ai-subtitle', 'skip-voicemail'];

export function createBanner(element, { announce, onTap, sound = () => {}, openKey = () => 'P', doc = document } = {}) {
  const queue = createBannerQueue();
  let free = () => false, clock = 0, drawn = null, heard = null;
  const busy = () => doc.body.classList.contains('photo-clean') || Boolean(doc.querySelector('.ai-brief:not([hidden])'))
    || BUSY.some(id => { const other = doc.getElementById(id); return other && !other.hidden; });

  function paint(notice) {
    const title = doc.createElement('b'), text = doc.createElement('small'), words = doc.createElement('span');
    title.textContent = notice.title;
    text.textContent = notice.text;
    words.append(title, text);
    const key = doc.createElement('kbd');
    key.textContent = openKey();
    element.replaceChildren(face(notice.face), words, key);
  }

  function hide() { if (!element.hidden) element.hidden = true; }
  function tick(dt) {
    if (!queue.size) return;
    clock += dt;
    const notice = queue.tick(clock, free() && !busy());
    if (!notice) return hide();
    const key = notice.title + '\n' + notice.text;
    if (element.hidden || drawn !== key) {
      paint(notice);
      if (drawn !== key) { announce.textContent = notice.title + ': ' + notice.text; }
      if (heard !== notice) sound(); // new words in the same banner stay quiet
      heard = notice;
      drawn = key;
      element.hidden = false;
    }
  }

  element.onclick = () => {
    const notice = queue.take();
    hide();
    element.blur(); // it must not keep a game key
    if (notice) onTap(notice);
  };

  return {
    tick,
    push(notice) { drawn = drawn === notice.title + '\n' + notice.text ? null : drawn; queue.push(notice, clock); },
    // The phone is opening: a banner on screen decides which app it opens.
    take() { const notice = element.hidden ? null : queue.take(); hide(); return notice; },
    setFree(fn) { free = fn; },
    clear() { queue.clear(); hide(); drawn = null; },
  };
}
