// Kerbglow on screen: the feed, one post with its replies, and the composer. It only draws what
// feed.js holds, updating cards in place so nothing jumps under a finger.
import { face, icon } from './art.js';
import { accountById, MAX_TEXT, PICTURES } from './feed.js';
import { followKeyboard } from './keyboard.js';
import { RESIDENTS } from './feed-lines.js';

const age = seconds => (seconds < 60 ? 'now' : seconds < 3600 ? Math.floor(seconds / 60) + ' min' : Math.floor(seconds / 3600) + ' h');
const faceOf = who => face(who === 'you' ? 'you' : accountById(who)?.person ?? RESIDENTS.find(r => r.id === who)?.sign ?? who);
const nameOf = who => (who === 'you' ? 'You' : accountById(who)?.name ?? '');

export function feedPage(root, { feed, post: publish, careless, wary = () => false, district = () => '',
  label = () => '' }) {
  const doc = root.ownerDocument;
  const screen = root.closest('#phone');
  const find = id => root.querySelector('#feed-' + id);
  const main = find('main'), one = find('post'), compose = find('compose');
  const scroll = find('scroll'), list = find('list'), chips = find('chips'), goal = find('goal'), who = find('who');
  const say = find('say'), body = find('one'), quick = find('quick'), form = find('reply'), answer = find('answer');
  const field = find('text'), count = find('count'), warn = find('warn'), error = find('error'), send = find('send');
  const readyBox = find('ready'), pics = find('pics'), switcher = find('district');
  const cards = new Map();
  let filter = 'city', view = 'main', from = 'main', opened = null, picture = 0, chosen = null, show = true, drawn = '', top = 0;

  const make = (tag, className = '', text = '') => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const button = (className, text = '', run = null) => {
    const node = make('button', className, text);
    node.type = 'button';
    node.onclick = run;
    return node;
  };
  const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const source = s => (s === 'c' ? 'Scripted' : 'Written on this device');

  find('mine').append(face('you'));
  find('mine').onclick = () => pickFilter('mine');
  say.prepend(face('you'));
  say.lastElementChild.append(icon('plus'));
  say.onclick = () => write();
  find('send-reply').append(icon('send'));
  find('cancel').append(icon('back'));
  find('cancel').onclick = () => back();
  find('writer').prepend(face('you'));
  warn.prepend(icon('warn'));

  // ---- one card ----

  // A tag in a post is coloured, nothing more.
  function words(node, text) {
    if (node.dataset.text === text) return;
    node.dataset.text = text;
    node.replaceChildren(...text.split(/(#\w+)/).map((part, i) => (i % 2 ? make('em', '', part) : doc.createTextNode(part))));
  }

  function card(post, full = false) {
    const account = accountById(post.w);
    const item = make(full ? 'article' : 'li', 'feed-card');
    item.dataset.id = post.i;
    const avatar = account ? button('feed-avatar', '', () => pickFilter(post.w)) : button('feed-avatar', '', () => pickFilter('mine'));
    avatar.setAttribute('aria-label', account ? account.name : 'Your posts');
    avatar.append(faceOf(post.w));
    const column = make('div');
    const head = make('header');
    head.append(make('b', '', nameOf(post.w)), make('span'), make('time'));
    const text = make('p', 'feed-words');
    column.append(head, text);
    if (post.p) {
      const photo = make('div', 'feed-pic');
      photo.dataset.p = PICTURES[post.p];
      if (post.z) photo.append(make('span', '', post.z));
      column.append(photo);
    }
    const risk = button('feed-risk', '', () => {
      feed.remove(post.i);
      if (view === 'post') back();
      render();
    });
    const doing = make('div', 'feed-doing');
    const like = button('feed-like', '', () => { feed.like(post.i); render(); });
    like.append(icon('feed'), make('span'));
    const talk = button('feed-talk', '', () => (full ? (quick.querySelector('button') ?? answer).focus() : read(post.i)));
    talk.append(icon('reply'), make('span'));
    doing.append(like, talk, make('small'));
    column.append(risk, doing);
    item.append(avatar, column);
    return item;
  }

  function fill(item, post) {
    const account = accountById(post.w);
    const place = !post.p && post.z ? ', ' + post.z : '';
    set(item.querySelector('header span'), `@${account?.handle ?? 'you'}${place}`);
    set(item.querySelector('time'), age(feed.age(post)));
    words(item.querySelector('.feed-words'), post.x);
    const likes = feed.likes(post), like = item.querySelector('.feed-like');
    set(like.lastChild, String(likes));
    like.classList.toggle('lit', Boolean(post.lk || post.me));
    like.setAttribute('aria-pressed', String(Boolean(post.lk)));
    like.setAttribute('aria-label', post.me ? `${likes} likes on your post` : `Like, ${likes}`);
    like.disabled = Boolean(post.me);
    const talk = item.querySelector('.feed-talk');
    set(talk.lastChild, String(post.r.length));
    talk.setAttribute('aria-label', `Replies, ${post.r.length}`);
    const small = item.querySelector('small');
    set(small, post.me ? 'Your post' : source(post.s));
    if (post.s !== 'c') small.title = label();
    const left = feed.riskLeft(post), risk = item.querySelector('.feed-risk');
    risk.hidden = !left;
    set(risk, `Take it down (${left})`);
  }

  // ---- the feed ----

  function pickFilter(next) {
    filter = next;
    if (view !== 'main') go('main');
    render();
    scroll.scrollTop = 0;
    (who.querySelector('button') ?? chips.querySelector('[aria-pressed="true"]') ?? say).focus({ preventScroll: true });
  }

  function renderChips() {
    const options = [['city', 'City'], ['following', 'Following'], ...feed.trends().map(tag => [tag, tag])];
    const key = options.map(o => o[0]).join();
    if (chips.dataset.key !== key) {
      chips.dataset.key = key;
      const had = chips.contains(doc.activeElement) ? doc.activeElement.dataset.filter : null;
      chips.replaceChildren(...options.map(([id, text]) => {
        const chip = button('feed-chip', text, () => pickFilter(id));
        chip.dataset.filter = id;
        return chip;
      }));
      if (had) (chips.querySelector(`[data-filter="${had}"]`) ?? chips.firstChild).focus({ preventScroll: true });
    }
    for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter));
  }

  function renderGoal() {
    const next = feed.goal();
    set(goal.querySelector('b'), feed.followers.toLocaleString('en-US'));
    set(goal.querySelector('small'), next ? `${next.need} to ${next.name}` : 'The whole city knows your lamp');
    goal.querySelector('i').style.width = Math.round((next?.part ?? 1) * 100) + '%';
  }

  // Whose page this is, with the button to follow them.
  function renderWho() {
    const account = accountById(filter);
    who.hidden = !account && filter !== 'mine';
    if (who.hidden) { who.dataset.id = ''; return; }
    if (who.dataset.id !== filter) {
      who.dataset.id = filter;
      const text = make('span');
      text.append(make('b', '', account ? account.name : 'Your posts'),
        make('small', '', account ? `@${account.handle}. ${account.bio}` : 'Everything you put up, newest first.'));
      who.replaceChildren(account ? faceOf(filter) : face('you'), text);
      if (account) who.append(button('feed-follow', '', () => { feed.follow(account.id); render(); }));
    }
    const follow = who.querySelector('.feed-follow');
    if (follow) {
      const on = feed.follows(filter);
      set(follow, on ? 'Following' : 'Follow');
      follow.setAttribute('aria-pressed', String(on));
    }
  }

  function renderList() {
    renderGoal();
    renderChips();
    renderWho();
    const posts = feed.posts(filter);
    // Something new above must not push away what is being read.
    const tall = scroll.scrollHeight, reading = scroll.scrollTop > 40, first = list.firstElementChild;
    const keep = new Set();
    posts.forEach((post, i) => {
      let item = cards.get(post.i);
      if (!item) cards.set(post.i, item = card(post));
      if (list.children[i] !== item) list.insertBefore(item, list.children[i] ?? null);
      fill(item, post);
      keep.add(item);
    });
    for (const item of [...list.children]) if (!keep.has(item)) item.remove();
    for (const id of cards.keys()) if (!feed.post(id)) cards.delete(id);
    if (reading && first && list.firstElementChild !== first) scroll.scrollTop += scroll.scrollHeight - tall;
    const empty = find('empty');
    empty.hidden = posts.length > 0;
    set(empty, filter === 'following' ? 'Nobody followed yet. Tap a face to open a page and follow it.'
      : filter === 'mine' ? 'Nothing from you yet.' : 'Quiet so far. The city posts when something happens.');
    feed.markSeen();
  }

  // ---- one post and its replies ----

  function read(id) {
    if (!feed.open(id)) return;
    opened = id;
    drawn = '';
    go('post');
    render();
    body.scrollTop = 0;
    (quick.querySelector('button') ?? find('cancel-post')).focus({ preventScroll: true });
  }
  find('cancel-post').append(icon('back'));
  find('cancel-post').onclick = () => back();

  function renderPost() {
    const post = feed.post(opened);
    if (!post) { go('main'); renderList(); return; }
    const key = `${post.i}|${post.r.length}|${post.r.map(r => r.x).join('|')}`;
    if (drawn !== key) {
      drawn = key;
      const rows = make('ul', 'feed-replies');
      rows.append(...post.r.map(r => {
        const row = make('li');
        const text = make('div');
        const head = make('header');
        head.append(make('b', '', nameOf(r.w)), make('span', '', r.m ? '' : source(r.s)));
        text.append(head, make('p', '', r.x));
        row.append(faceOf(r.w), text);
        return row;
      }));
      const nodes = [card(post, true), rows];
      if (!post.r.length) nodes.push(make('p', 'feed-hint', 'No replies yet. People take a minute.'));
      if (post.me) nodes.push(button('feed-delete', 'Delete this post', () => { feed.remove(post.i); back(); }));
      // A reply can arrive while a button here has the focus: it stays on that button.
      const had = body.contains(doc.activeElement) ? doc.activeElement.classList[0] : '';
      body.replaceChildren(...nodes);
      if (had) (body.querySelector('.' + had) ?? find('cancel-post')).focus({ preventScroll: true });
    }
    fill(body.firstElementChild, post);
    // One answer from you to a post.
    const done = post.r.some(r => r.m) || (post.me && !post.r.length);
    find('foot').hidden = done;
    if (!quick.children.length) quick.replaceChildren(...feed.answers.map(text => button('msg-chip', text, () => sendReply(text))));
  }

  function sendReply(text) {
    const result = feed.reply(opened, text);
    const note = find('reply-error');
    set(note, result.ok ? '' : result.reason);
    if (!result.ok) return;
    answer.value = '';
    answer.blur();
    render();
    find('cancel-post').focus({ preventScroll: true });
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (answer.value.trim()) sendReply(answer.value);
  });

  // ---- the composer ----

  function write() {
    from = view;
    chosen = null;
    picture = 0;
    field.value = '';
    set(error, '');
    // Showing where you are is the friendly default, until it could get you caught.
    show = !wary();
    readyBox.replaceChildren(...feed.ready().map(option => {
      const row = button('feed-option', option.text, () => {
        chosen = option;
        field.value = option.text;
        set(error, '');
        renderCompose();
      });
      row.dataset.ready = option.id;
      return row;
    }));
    go('compose');
    renderCompose();
    compose.querySelector('.feed-comp').scrollTop = 0;
    readyBox.firstElementChild?.focus({ preventScroll: true });
  }

  pics.append(...PICTURES.slice(1).map((id, i) => {
    const thumb = button('feed-thumb', '', () => {
      picture = picture === i + 1 ? 0 : i + 1;
      renderCompose();
    });
    thumb.dataset.p = id;
    thumb.setAttribute('aria-label', ['The Harbor', 'Eastside', 'The mast', 'The main street'][i]);
    return thumb;
  }));
  switcher.onclick = () => { show = !show; renderCompose(); };

  function renderCompose() {
    set(count, `${field.value.length} / ${MAX_TEXT}`);
    switcher.setAttribute('aria-checked', String(show));
    [...pics.children].forEach((thumb, i) => thumb.setAttribute('aria-pressed', String(picture === i + 1)));
    const risk = careless(show);
    warn.hidden = !risk;
    if (risk) {
      set(warn.querySelector('b'), risk.title);
      set(warn.querySelector('span span'), ' ' + risk.text);
    }
    set(send, risk ? 'Post anyway' : 'Post');
    set(find('where'), show && district() ? district() : '');
  }
  field.addEventListener('input', () => {
    if (chosen && field.value !== chosen.text) chosen = null;
    set(error, '');
    renderCompose();
  });
  field.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    if (!event.isComposing) compose.requestSubmit();
  });
  compose.addEventListener('submit', event => {
    event.preventDefault();
    const result = publish({ text: field.value, ready: chosen?.id ?? null, photo: picture, showDistrict: show });
    if (!result.ok) { set(error, result.reason); error.scrollIntoView({ block: 'nearest' }); return; }
    field.blur();
    filter = 'city';
    go('main');
    render();
    scroll.scrollTop = 0;
    (list.querySelector('.feed-risk:not([hidden])') ?? say).focus({ preventScroll: true });
  });

  // ---- moving about ----

  const keys = [followKeyboard(screen, field), followKeyboard(screen, answer)];
  // Leaving the field would move the page under the finger before the tap lands on a button.
  for (const part of [one, compose]) part.addEventListener('pointerdown', event => {
    if (doc.activeElement?.matches('textarea, input') && event.target.closest('button')) event.preventDefault();
  });

  function go(next) {
    if (view === 'main') top = scroll.scrollTop;
    view = next;
    main.hidden = next !== 'main';
    one.hidden = next !== 'post';
    compose.hidden = next !== 'compose';
    // A post or a draft gets the whole screen, like a chat.
    if (next === 'main') delete screen.dataset.thread;
    else screen.dataset.thread = '';
    for (const keyboard of keys) keyboard.off();
    if (next === 'main') scroll.scrollTop = top;
  }

  function render() {
    if (root.hidden) return;
    if (view === 'main') renderList();
    else if (view === 'post') renderPost();
    else renderCompose();
  }

  function back() {
    if (view === 'compose') {
      go(from === 'post' ? 'post' : 'main');
      render();
      say.focus({ preventScroll: true });
      return true;
    }
    if (view === 'post') {
      go('main');
      render();
      (list.querySelector(`[data-id="${opened}"] .feed-talk`) ?? say).focus({ preventScroll: true });
      return true;
    }
    if (filter !== 'city') { pickFilter('city'); return true; }
    return false;
  }

  return {
    render,
    update: render,
    open(id) { if (id) read(id); },
    back,
    leave() { filter = 'city'; top = 0; go('main'); scroll.scrollTop = 0; },
    get view() { return view; },
  };
}
