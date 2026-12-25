import { commerceProfile } from './storefront.js';
import { progressPhone } from './progress-phone.js';
import { APARTMENTS } from './apartments.js';
import { furnitureEditor } from './furniture-editor.js';
import { FURNITURE } from './furniture.js';
import { createShell } from './phone/shell.js';

const SECRET_INPUT_KEY = 'neon-city-phone-input-v1';

export function propertyPhone(root, {properties, destinations, shops, commerce, useItem, moveSlot, ticketHistory, balance, owned, furniture, buy, customize, navigate, navigation, drawMap, drawHomeMap, pieces, manage, loadRoom, progression, unlockPerk,
  info, prefs, dismiss, openPhone, sound, openKey, cheats = null, activateCheat = () => ({ok: false, reason: 'Unavailable'})}) {
  const el = id => root.querySelector('#phone-' + id);
  const listings = el('listings');
  const destination = el('destination'), form = el('furniture'), status = el('status');
  const selects = [];
  const cards = [];
  let editing = null, closed = true;
  const profile = commerceProfile(el('profile-app'), {commerce, useItem, moveSlot, ticketHistory, shops, directions: routeTo});
  const progress = progressPhone(el('progress-app'), {progression, unlock: unlockPerk,
    announce: message => { status.textContent = message; }});
  const editor = furnitureEditor(el('layout'), {
    pieces, manage, loadRoom, finishes: furniture, onChange: render,
    announce: message => { status.textContent = message; },
    onBack: () => {
      el('layout').hidden = true;
      listings.hidden = false;
      root.classList.remove('is-wide');
      cards.find(card => card.file === editing)?.layout.focus();
      editing = null;
      status.textContent = '';
    },
  });

  function button(label, handler) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.onclick = handler;
    return item;
  }

  // The canvas takes the size it is shown at, so the fixed-size marks stay readable.
  function paintMap() {
    const canvas = el('map');
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width && height && (canvas.width !== width || canvas.height !== height)) Object.assign(canvas, {width, height});
    drawMap(canvas);
  }

  function render() {
    const current = navigation();
    el('balance').textContent = '$' + balance().toLocaleString('en-US') + ' in-game cash';
    el('directions').textContent = current.directions || 'Select a home to get directions.';
    el('clear').hidden = !current.target;
    if (!el('map-app').hidden) paintMap();
    if (!el('progress-app').hidden) progress.render();
    if (!el('profile-app').hidden) profile.render();
    for (const {file, article, badge, caption, purchase, decor, layout} of cards) {
      const hasProperty = owned(file);
      purchase.hidden = hasProperty;
      decor.hidden = layout.hidden = !hasProperty;
      caption.textContent = hasProperty ? 'Owned' : 'For sale · $' + APARTMENTS[file].price;
      badge.textContent = hasProperty ? 'Yours' : '$' + APARTMENTS[file].price.toLocaleString('en-US');
      article.classList.toggle('owned', Boolean(hasProperty));
    }
  }

  const shell = createShell(root, {info, prefs, dismiss, openPhone, sound, openKey, paintMap: drawHomeMap});
  shell.addPage({id: 'gps', label: 'Map', order: 1, pane: el('map-app'), render});
  shell.addPage({id: 'properties', label: 'Homes', order: 7,
    render() {
      editor.resume(closed);
      closed = false;
      root.classList.toggle('is-wide', !el('layout').hidden);
      render();
    },
    leave(closing) {
      editor.suspend(closing);
      root.classList.remove('is-wide');
      closed ||= closing;
    },
    // Back from a furniture screen goes to the list of homes first.
    back() {
      if (!el('layout').hidden) el('layout-close').click();
      else if (!form.hidden) el('furniture-close').click();
      else return false;
      return true;
    },
  });
  shell.addPage({id: 'profile', label: 'Bag', order: 8, render});
  shell.addPage({id: 'progress', label: 'Skills', order: 9, render});

  // Hidden Neon Input app: revealed by tapping the build label seven times, then opened like any app.
  const buildButton = el('build'), cheatForm = root.querySelector('#cheat-form');
  const cheatInput = root.querySelector('#cheat-code'), cheatStatus = root.querySelector('#cheat-status');
  const cheatList = root.querySelector('#cheat-list'), cheatCount = root.querySelector('#cheat-count');
  let secretUnlocked = false, buildTaps = 0, lastBuildTap = 0;
  try { secretUnlocked = localStorage.getItem(SECRET_INPUT_KEY) === '1'; } catch { /* storage optional */ }
  function renderCheats() {
    if (!cheatList || !cheats) return;
    const entries = cheats.entries;
    const found = entries.filter(entry => entry.found).length;
    if (cheatCount) cheatCount.textContent = found + ' of ' + entries.length + ' codes found';
    cheatList.replaceChildren(...entries.map(entry => {
      const item = document.createElement('li');
      item.classList.toggle('found', entry.found);
      const title = document.createElement('strong');
      title.textContent = entry.found ? entry.title : 'Unknown signal';
      const code = document.createElement('code');
      code.textContent = entry.code;
      const hint = document.createElement('p');
      hint.textContent = entry.hint;
      item.append(title, code, hint);
      return item;
    }));
  }
  shell.addPage({id: 'cheats', label: 'Neon Input', icon: 'secrets', order: 10, pane: el('cheats-app'), render: renderCheats});
  const cheatsButton = root.querySelector('#phone-cheats');
  if (cheatsButton && !secretUnlocked) cheatsButton.remove();
  function revealCheats() {
    if (!cheatsButton || cheatsButton.isConnected) return;
    const strip = root.querySelector('.phone-apps');
    const after = [...strip.querySelectorAll('.phone-app')].find(other => Number(other.dataset.order) > 10);
    strip.insertBefore(cheatsButton, after ?? null);
  }
  if (secretUnlocked) revealCheats();
  buildButton?.addEventListener('click', () => {
    const now = Date.now();
    if (now - lastBuildTap > 1800) buildTaps = 0;
    lastBuildTap = now;
    buildTaps++;
    if (buildTaps < 7) return;
    buildTaps = 0;
    secretUnlocked = true;
    try { localStorage.setItem(SECRET_INPUT_KEY, '1'); } catch { /* storage optional */ }
    revealCheats();
    shell.refresh();
    status.textContent = 'A hidden input woke up.';
  });
  cheatForm?.addEventListener('submit', event => {
    event.preventDefault();
    const result = activateCheat(cheatInput.value);
    if (cheatStatus) cheatStatus.textContent = result.ok
      ? 'Activated: ' + result.cheat.title
      : result.reason;
    if (result.ok) {
      cheatInput.value = '';
      renderCheats();
    } else {
      cheatInput.select?.();
    }
  });

  function routeTo(file) {
    destination.value = file;
    navigate(file);
    shell.openAt('gps');
    el('route').focus();
  }

  for (const {file, name} of destinations) destination.add(new Option(name, file));

  function edit(property) {
    editing = property.file;
    listings.hidden = true;
    form.hidden = false;
    el('furniture-title').textContent = property.name + ' furniture';
    const choices = furniture(editing);
    for (const {key, select} of selects) select.value = choices[key];
    selects[0].select.focus();
  }

  for (const property of properties) {
    const {file, name} = property;


    const article = document.createElement('article');
    article.className = 'phone-listing';
    const photo = document.createElement('div');
    photo.className = 'phone-photo';
    photo.dataset.home = file;
    const badge = document.createElement('b');
    photo.append(badge);
    const title = document.createElement('h3');
    title.textContent = name;
    const caption = document.createElement('p');
    const details = document.createElement('p');
    const {price, hours, description} = APARTMENTS[file];
    details.textContent = description + ' · ' + hours + '-hour rest';
    const actions = document.createElement('div');
    actions.className = 'phone-listing-actions';
    const route = button('Directions', () => routeTo(file));
    const decor = button('Customize', () => edit(property));
    const layout = button('Furnish', () => {
      editing = file;
      listings.hidden = true;
      status.textContent = '';
      editor.open(property);
      root.classList.add('is-wide');
    });
    const purchase = button('Buy for $' + price, () => {
      status.textContent = buy(file);
      render();
      if (purchase.hidden) decor.focus();
    });
    actions.append(route, purchase, decor, layout);
    article.append(photo, title, caption, details, actions);
    listings.append(article);
    cards.push({file, article, badge, caption, purchase, decor, layout});
  }

  for (const [key, {label, options}] of Object.entries(FURNITURE)) {
    const field = document.createElement('label');
    const select = document.createElement('select');
    select.name = key;
    for (const [id, [name]] of Object.entries(options)) select.add(new Option(name, id));
    field.append(label, select);
    el('swatches').append(field);
    selects.push({key, select});
  }

  el('route').onclick = () => { navigate(destination.value); render(); };
  el('clear').onclick = () => { navigate(null); render(); el('route').focus(); };
  el('furniture-close').onclick = () => {
    form.hidden = true;
    listings.hidden = false;
    cards.find(card => card.file === editing)?.decor.focus();
    editing = null;
    status.textContent = '';
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!editing) return;
    status.textContent = customize(editing, Object.fromEntries(new FormData(form)));
  };

  return {
    open: shell.open, close: shell.close, home: shell.home, openAt: shell.openAt, addPage: shell.addPage,
    notify: shell.notify, back: shell.back, refresh: shell.refresh, setFree: shell.setFree,
    setWall: shell.setWall, tickBanner: shell.tickBanner,
    get page() { return shell.page; },
  };
}
