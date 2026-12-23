// The phone itself: home screen, app icons, the back stack, the lock glimpse, badges and the
// banner outdoors. Apps are pages: a pane in #phone-main and an icon that opens it. The frame
// does not know what an app is for.
import { face, icon } from './art.js';
import { createBanner } from './banner.js';

const LOCK_MS = 450, SKIP_LOCK_MS = 20000, NOTICES = 4;
const TYPING = 'input, textarea, select';
const clock = minutes => String(Math.floor(minutes / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(minutes % 60)).padStart(2, '0');

export function createShell(root, { now = () => performance.now(), reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  info = () => ({}), prefs = { wall: 'keyart', banners: true }, paintMap = null, dismiss = () => {}, openPhone = () => {}, sound, openKey } = {}) {
  const doc = root.ownerDocument;
  const find = id => root.querySelector('#phone-' + id);
  const nav = root.querySelector('.phone-apps'), main = find('main'), wall = root.querySelector('.phone-wall');
  const homePane = find('home-app'), glance = find('glance'), mini = find('mini'), lock = find('lock'), status = find('status');
  const pages = new Map();
  let notices = [], page = 'home', last = null, closedAt = -Infinity, lockTimer = 0;

  const banner = createBanner(doc.getElementById('phone-banner'), {
    announce: doc.getElementById('phone-news'), sound, doc, openKey,
    // Tap or click: the phone opens on that app.
    onTap(notice) { openPhone(); if (!root.hidden) openAt(notice.app, notice.detail); },
  });

  find('back').append(icon('back'));
  find('home').append(icon('home'));
  find('close').append(icon('close'));
  find('back').onclick = () => { if (!back()) dismiss(); };
  find('home').onclick = () => { if (page !== 'home') home(); };
  glance.onclick = () => { const notice = newest(); if (notice) openAt(notice.app, notice.detail); };
  find('where').querySelector('span').prepend(icon('gps'));
  find('where').onclick = () => openAt('gps');

  // The strip of apps scrolls when they do not fit (the rail on a sideways phone never does sideways).
  const more = () => nav.classList.toggle('more', page !== 'home' && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1);
  nav.onscroll = more;

  const newest = () => notices.find(n => !n.seen && pages.has(n.app));
  const usable = element => element && !element.closest('[hidden]') && element.getClientRects().length && !element.disabled;
  // One control at a time carries the mark the controller starts from.
  function focus(element) {
    if (!element) return;
    root.querySelector('[data-autofocus]')?.removeAttribute('data-autofocus');
    element.setAttribute('data-autofocus', '');
    element.focus({ preventScroll: true });
    element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  // Never a text field, or the touch keyboard pops up. A select would also swallow P.
  function focusPage(entry) {
    const first = [...entry.pane.querySelectorAll('[data-first], button')].find(usable);
    focus(first ?? entry.button);
  }

  // The controller's right stick turns the part marked data-scroll: the innermost one on show that has
  // more to read, else the page itself.
  let scroller = main;
  const scrollers = [...root.querySelectorAll('[data-scrolls]')];
  function markScroller() {
    const box = scrollers.filter(b => b.getClientRects().length && b.scrollHeight > b.clientHeight).at(-1) ?? main;
    if (box === scroller) return;
    scroller.removeAttribute('data-scroll');
    scroller = box;
    box.setAttribute('data-scroll', '');
  }

  function unreadOf(entry) {
    return entry.unread ? entry.unread() : notices.filter(n => n.app === entry.id && !n.seen).length;
  }
  function refresh() {
    markScroller();
    let total = 0;
    for (const entry of pages.values()) {
      const count = unreadOf(entry) || 0;
      total += count;
      entry.badge.hidden = !count;
      entry.badge.textContent = count > 9 ? '9+' : String(count);
      if (count) entry.button.setAttribute('aria-label', `${entry.label}, ${count} unread`);
      else entry.button.removeAttribute('aria-label');
    }
    for (const id of ['phone-open', 'venue-phone']) {
      const opener = doc.getElementById(id);
      if (!opener) continue;
      opener.toggleAttribute('data-unread', total > 0);
      if (total) opener.setAttribute('aria-label', `Phone, ${total} unread`);
      else opener.removeAttribute('aria-label');
    }
  }

  function card(notice) {
    const words = doc.createElement('span'), title = doc.createElement('b'), text = doc.createElement('small'), time = doc.createElement('time');
    title.textContent = notice.title;
    text.textContent = notice.text;
    time.textContent = notice.time;
    words.append(title, text);
    return [face(notice.face), words, time];
  }

  function paintStatus() {
    const at = info();
    find('clock-small').textContent = page === 'home' ? at.district || 'Neon City' : clock(at.minutes ?? 0);
  }
  function paintHome() {
    const at = info();
    find('clock').textContent = clock(at.minutes ?? 0);
    find('day').textContent = `Day ${at.day ?? 1}` + (at.weather ? ', ' + at.weather : '');
    find('sum').textContent = ['$' + (at.cash ?? 0).toLocaleString('en-US'),
      at.followers === undefined ? '' : at.followers + ' followers'].filter(Boolean).join(' · ');
    const notice = newest();
    glance.hidden = !notice;
    if (notice) glance.replaceChildren(...card(notice));
    paintMap?.(mini);
  }

  // Moves between home and apps. closing is true when the phone goes away with it.
  function leave(closing = false) { pages.get(page)?.leave?.(closing); }
  function show(id) {
    const entry = pages.get(id);
    if (id !== 'home' && !entry) return false;
    if (page !== id) leave();
    page = id;
    if (entry) {
      last = id;
      for (const notice of notices) if (notice.app === id) notice.seen = true;
    }
    root.dataset.page = id;
    homePane.hidden = id !== 'home';
    for (const other of pages.values()) {
      if (other.pane) other.pane.hidden = other.id !== id;
      if (other.pane) other.button.setAttribute('aria-pressed', String(other.id === id));
    }
    status.textContent = '';
    main.scrollTop = 0;
    paintStatus();
    if (entry) entry.render?.();
    else paintHome();
    refresh();
    more();
    return true;
  }

  function home() {
    const from = last;
    show('home');
    focus(pages.get(from)?.button ?? nav.querySelector('button'));
  }
  function openAt(id, detail) {
    const entry = pages.get(id);
    if (!entry) return false;
    unlock();
    if (entry.run) { entry.run(); return true; }
    show(id);
    entry.open?.(detail);
    // A page that opened on one thing has put the focus there itself.
    if (detail && entry.pane?.contains(doc.activeElement) && usable(doc.activeElement)) focus(doc.activeElement);
    else focusPage(entry);
    markScroller();
    return true;
  }

  // Added apps get their own button; the four in index.html keep theirs.
  function addPage({ id, label, icon: picture = id, order = 50, pane, ...rest }) {
    let button = find(id);
    if (!button) {
      button = doc.createElement('button');
      button.type = 'button';
      button.id = 'phone-' + id;
    }
    button.className = 'phone-app';
    button.dataset.app = id;
    button.dataset.order = order;
    const tile = doc.createElement('i'), name = doc.createElement('span'), badge = doc.createElement('b');
    tile.append(icon(picture));
    name.textContent = label;
    badge.className = 'phone-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.hidden = true;
    button.replaceChildren(tile, name, badge);
    const entry = { id, label, order, button, badge, ...rest, pane: rest.run ? null : pane ?? find(id + '-app') };
    if (entry.pane) button.setAttribute('aria-pressed', 'false');
    else button.removeAttribute('aria-pressed');
    button.onclick = () => openAt(id);
    const after = [...nav.children].find(other => other !== button && Number(other.dataset.order) > order);
    nav.insertBefore(button, after ?? null);
    pages.set(id, entry);
  }

  function back() {
    const active = doc.activeElement;
    if (root.contains(active) && active.matches(TYPING)) {
      active.blur();
      focus(active.closest('form')?.querySelector('[type="submit"]') ?? pages.get(page)?.pane.querySelector('[data-first]') ?? find('back'));
      return true;
    }
    if (page === 'home') return false;
    if (pages.get(page)?.back?.()) return true;
    home();
    return true;
  }

  function unlock() {
    if (lock.hidden) return;
    clearTimeout(lockTimer);
    lock.hidden = true;
    doc.removeEventListener('keydown', unlock, true);
    doc.removeEventListener('pointerdown', unlock, true);
  }
  // A glimpse, never a gate: it takes no input and no focus.
  function glimpse() {
    if (reduced() || now() - closedAt < SKIP_LOCK_MS) return;
    const at = info();
    const time = doc.createElement('strong'), day = doc.createElement('p');
    time.textContent = clock(at.minutes ?? 0);
    day.textContent = `Day ${at.day ?? 1}` + (at.weather ? ', ' + at.weather : '') + (at.district ? ' over ' + at.district.replace(/^The /, 'the ') : '');
    const head = doc.createElement('div');
    head.append(time, day);
    lock.replaceChildren(head, ...notices.filter(n => !n.seen).slice(0, 2).map(notice => {
      const row = doc.createElement('div');
      row.className = 'phone-card';
      row.append(...card(notice));
      return row;
    }));
    lock.dataset.wall = prefs.wall;
    lock.hidden = false;
    doc.addEventListener('keydown', unlock, true);
    doc.addEventListener('pointerdown', unlock, true);
    lockTimer = setTimeout(unlock, LOCK_MS);
  }

  return {
    addPage, back, home, openAt, refresh,
    open() {
      const tapped = banner.take();
      // close() already left the app; the phone always starts at home.
      page = 'home';
      wall.dataset.wall = prefs.wall;
      show('home');
      if (tapped && openAt(tapped.app, tapped.detail)) return;
      focus(!glance.hidden ? glance : pages.get(last)?.button ?? nav.querySelector('button'));
      glimpse();
    },
    close() {
      leave(true);
      unlock();
      closedAt = now();
    },
    // Says something happened: a badge at once, and a banner when the player is free to read it.
    notify({ app, title, text, face: who, detail }) {
      const at = info();
      const notice = { app, title, text, face: who, detail, time: clock(at.minutes ?? 0), seen: false };
      notices = [notice, ...notices.filter(n => n.app !== app || n.title !== title)].slice(0, NOTICES);
      if (prefs.banners) banner.push(notice);
      refresh();
    },
    setWall() { wall.dataset.wall = prefs.wall; },
    setFree(fn) { banner.setFree(() => prefs.banners && fn()); },
    tickBanner: banner.tick,
    get page() { return page; },
  };
}
