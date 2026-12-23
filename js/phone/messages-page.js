// The Messages app: the list of people, one thread at a time, quick replies and a field to type in.
// It only draws what messages.js holds, adding to the log rather than rebuilding it.
import { face, icon } from './art.js';
import { heistById } from '../heists.js';
import { followKeyboard } from './keyboard.js';
import { personById } from './people.js';

const NEAR_END = 80;
const clock = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');

export function messagesPage(root, { messages, today = () => 1, label = () => '', status = () => '', metres = () => 0,
  place = () => '', routed = () => false, wanted = () => false, onRoute, onOffer, onContacts }) {
  const doc = root.ownerDocument;
  const screen = root.closest('#phone');
  const find = id => root.querySelector('#msg-' + id);
  const listView = find('list-view'), list = find('list'), thread = find('thread'), log = find('log');
  const quick = find('quick'), form = find('form'), field = find('text'), sendButton = find('send'), more = find('more');
  const head = find('head'), routeButton = find('route');
  let open = null, shown = [], drawnQuick = '', drawnTail = '';
  // Sideways there is room for the people beside the thread.
  const duo = doc.defaultView.matchMedia('(max-height: 559px) and (orientation: landscape)');
  duo.addEventListener('change', () => { if (open) { listView.hidden = !duo.matches; renderList(); } });

  find('new').append(icon('M12 5v14M5 12h14'));
  find('new').onclick = () => onContacts();
  sendButton.append(icon('M12 19V5M5.5 11.5L12 5l6.5 6.5'));
  routeButton.append(icon('M20 4L10.5 20l-1.8-7.7L3 9.5z'));
  routeButton.onclick = () => onRoute(open);

  const make = (tag, className = '', text = '') => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const when = m => (m.d === today() ? clock(m.t) : 'Day ' + m.d);
  const automated = () => Boolean(personById(open)?.auto);
  const source = m => (automated() ? 'Automated' : m.s === 'c' ? 'Scripted' : 'Written on this device');

  // ---- the list ----

  function row(info) {
    const person = personById(info.to);
    const button = make('button', 'msg-row');
    button.type = 'button';
    button.dataset.to = info.to;
    const words = make('span');
    words.append(make('b', '', person.name), make('small'));
    const end = make('span', 'msg-end');
    end.append(make('time'), make('em'));
    button.append(face(info.to), words, end);
    button.onclick = () => show(info.to, true);
    const item = make('li');
    item.append(button);
    return item;
  }

  function renderList() {
    const rows = messages.threads();
    const had = list.contains(doc.activeElement) ? doc.activeElement.dataset.to : null;
    rows.forEach((info, i) => {
      let item = [...list.children].find(li => li.firstChild.dataset.to === info.to) ?? row(info);
      if (list.children[i] !== item) list.insertBefore(item, list.children[i] ?? null);
      const button = item.firstChild, last = info.last;
      button.classList.toggle('new', info.unread > 0);
      button.toggleAttribute('aria-current', info.to === open);
      button.querySelector('small').textContent = info.typing ? 'typing…' : last ? (last.m ? 'You: ' : '') + last.x : 'Say hello.';
      button.querySelector('time').textContent = last ? when(last) : '';
      const count = button.querySelector('em');
      count.hidden = !info.unread;
      count.textContent = info.unread > 9 ? '9+' : String(info.unread);
    });
    while (list.children.length > rows.length) list.lastElementChild.remove();
    find('empty').hidden = rows.length > 0;
    if (had) list.querySelector(`[data-to="${had}"]`)?.focus({ preventScroll: true });
  }

  // ---- one thread ----

  function chip(message) {
    const a = message.a;
    let title, detail, run;
    if (a.k === 'route') {
      if (wanted() || routed(a.to)) return null;
      const name = personById(a.to).name.split(' ')[0];
      title = 'Route to ' + name;
      detail = [place(a.to), metres(a.to) ? metres(a.to) + ' m' : ''].filter(Boolean).join(', ');
      run = () => onRoute(a.to);
    } else if (a.k === 'offer') {
      const heist = heistById(a.id);
      title = 'See the contract';
      detail = heist.title;
      run = () => onOffer(a.id);
    } else {
      return make('span', 'msg-tag', 'Contract');
    }
    const button = make('button', 'msg-act');
    button.type = 'button';
    const tile = make('i');
    tile.append(icon(a.k === 'route' ? 'M20 4L10.5 20l-1.8-7.7L3 9.5z' : 'journal'));
    const words = make('span', '', title);
    words.append(make('small', '', detail));
    button.append(tile, words);
    button.onclick = run;
    return button;
  }

  function bubble(message, previous) {
    const nodes = [];
    if (!previous || previous.d !== message.d || message.t - previous.t > 45) {
      nodes.push(make('p', 'msg-day', `Day ${message.d}, ${clock(message.t)}`));
    }
    if (message.s === 'g') {
      nodes.push(make('p', 'msg-note', message.x));
      return nodes;
    }
    const balloon = make('div', message.m ? 'msg-bubble mine' : 'msg-bubble');
    balloon.append(make('p', '', message.x));
    const action = message.a && chip(message);
    if (action) balloon.append(action);
    nodes.push(balloon);
    if (!message.m) {
      const meta = make('p', 'msg-meta', source(message));
      if (message.s !== 'c') meta.title = label();
      if (message.s !== 'c') meta.setAttribute('aria-label', 'Written on this device, ' + label());
      nodes.push(meta);
    }
    return nodes;
  }

  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight <= NEAR_END;
  function toEnd() { log.scrollTop = log.scrollHeight; more.hidden = true; }
  more.onclick = () => { toEnd(); (usable(field) ? sendButton : more).focus?.({ preventScroll: true }); };
  log.onscroll = () => { if (atEnd()) more.hidden = true; };
  const usable = node => !node.disabled;

  function renderThread() {
    const follow = atEnd();
    const all = messages.thread(open);
    // Old texts fall off the front; anything else is a fresh start.
    let added = false;
    if (shown.length && !all.includes(shown.at(-1))) { shown = []; log.replaceChildren(); }
    const fresh = all.slice(shown.length ? all.indexOf(shown.at(-1)) + 1 : 0);
    const last = all.at(-1), typing = messages.typing(open);
    // Drawn again only when it changes: this runs four times a second, and the dots must keep moving,
    // a screen reader must not hear "Read" again, and a finger scrolling up must not be pulled back.
    const tail = `${last?.m && last.r ? 'Read ' + clock(last.t) : ''}|${typing}`;
    const redraw = fresh.length > 0 || tail !== drawnTail || !shown.length;
    if (redraw) for (const old of log.querySelectorAll('.msg-read, .msg-typing')) old.remove();
    drawnTail = tail;
    for (const message of fresh) {
      log.append(...bubble(message, shown.at(-1)));
      shown.push(message);
      added = true;
    }
    if (redraw && last?.m && last.r) log.append(make('p', 'msg-read', 'Read ' + clock(last.t)));
    if (redraw && typing) {
      const dots = make('div', 'msg-typing');
      dots.setAttribute('role', 'img');
      dots.setAttribute('aria-label', personById(open).name + ' is typing');
      dots.append(make('i'), make('i'), make('i'));
      log.append(dots);
    }
    const moved = renderFoot();
    if (follow && (redraw || moved)) toEnd();
    else if (added && !follow) more.hidden = false;
  }

  function renderFoot() {
    const person = personById(open), can = messages.canReply(open);
    const first = person.name.split(' ')[0];
    form.hidden = find('foot').hidden = Boolean(person.auto);
    // A field that is switched off gets no blur, and the touch keyboard's layout would stay.
    if (!can && [field, sendButton].includes(doc.activeElement)) {
      field.blur();
      (routeButton.hidden ? log : routeButton).focus({ preventScroll: true });
    }
    field.disabled = sendButton.disabled = !can;
    field.placeholder = can ? 'Message ' + first : first + ' is busy. Try again in a while.';
    field.setAttribute('aria-label', 'Message ' + first);
    const chips = messages.typing(open) ? [] : messages.quick(open);
    const key = open + '|' + chips.map(c => c.say).join('|');
    if (key === drawnQuick) return false;
    // While they type the old chips stay in place, so nothing jumps.
    if (messages.typing(open) && drawnQuick.startsWith(open + '|')) return false;
    drawnQuick = key;
    const had = quick.contains(doc.activeElement);
    quick.replaceChildren(...chips.map(({ say, topic }) => {
      const button = make('button', 'msg-chip', say);
      button.type = 'button';
      button.onclick = () => post(say, topic);
      return button;
    }));
    quick.hidden = !chips.length;
    if (had) (quick.querySelector('button') ?? (usable(sendButton) && !form.hidden ? sendButton : routeButton)).focus({ preventScroll: true });
    return true;
  }

  function post(text, topic = null) {
    if (!text.trim() || !messages.canReply(open)) return;
    messages.send(open, text, { topic });
    toEnd();
    render();
  }

  function header() {
    const person = personById(open);
    const words = make('span');
    words.append(make('b', '', person.name), make('small', '', person.auto ? 'Automated sender' : status(open)));
    head.replaceChildren(face(open), words);
    routeButton.hidden = !place(open);
    routeButton.setAttribute('aria-label', 'Route to ' + person.name);
  }

  function show(to, focus = false) {
    const person = personById(to);
    if (!person) return;
    open = person.id;
    shown = [];
    drawnQuick = '';
    log.replaceChildren();
    quick.replaceChildren();
    field.value = '';
    messages.open(open);
    listView.hidden = !duo.matches;
    thread.hidden = false;
    screen.dataset.thread = '';
    header();
    renderThread();
    if (duo.matches) renderList();
    toEnd();
    if (focus) (quick.querySelector('button') ?? (routeButton.hidden ? log : routeButton)).focus({ preventScroll: true });
  }

  function showList() {
    const from = open;
    open = null;
    messages.open(null);
    thread.hidden = true;
    listView.hidden = false;
    delete screen.dataset.thread;
    keyboard.off();
    renderList();
    return from;
  }

  function render() {
    if (root.hidden) return;
    if (!open || duo.matches) renderList();
    if (open) { messages.open(open); renderThread(); }
  }

  // ---- the touch keyboard ----

  const keyboard = followKeyboard(screen, field, () => { if (more.hidden) log.scrollTop = log.scrollHeight; });
  // An input method ends a word with Enter; that is not "send".
  field.addEventListener('keydown', event => { if (event.key === 'Enter' && event.isComposing) event.preventDefault(); });
  // Losing the field would move the thread under the finger before the tap lands on a button.
  thread.addEventListener('pointerdown', event => {
    if (doc.activeElement === field && event.target.closest('button')) event.preventDefault();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = field.value;
    if (!text.trim()) return;
    field.value = '';
    post(text);
  });

  return {
    render() {
      if (open) { listView.hidden = !duo.matches; thread.hidden = false; screen.dataset.thread = ''; }
      render();
    },
    /** From a banner, a card or Contacts: straight into that thread. */
    open(to) { if (to) show(to, true); else showList(); },
    back() {
      if (!open) return false;
      const from = showList();
      (list.querySelector(`[data-to="${from}"]`) ?? find('new')).focus({ preventScroll: true });
      return true;
    },
    leave() { showList(); },
    update: render,
    get thread() { return open; },
  };
}
