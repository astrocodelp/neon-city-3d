import { commerceProfile } from './storefront.js';
import { progressPhone } from './progress-phone.js';
import { APARTMENTS } from './apartments.js';
import { furnitureEditor } from './furniture-editor.js';
import { FURNITURE } from './furniture.js';

export function propertyPhone(root, {properties, destinations, shops, commerce, useItem, moveSlot, ticketHistory, balance, owned, furniture, buy, customize, navigate, navigation, drawMap, pieces, manage, loadRoom, progression, unlockPerk}) {
  const el = id => root.querySelector('#phone-' + id);
  const gps = el('gps'), listings = el('listings'), propertiesButton = el('properties');
  const destination = el('destination'), form = el('furniture'), status = el('status');
  const selects = [];
  const cards = [];
  let editing = null;
  const progressButton = el('progress');
  const profileButton = el('profile');
  const profile = commerceProfile(el('profile-app'), {commerce, useItem, moveSlot, ticketHistory, shops, directions: routeTo});
  const progress = progressPhone(el('progress-app'), {progression, unlock: unlockPerk,
    announce: message => { status.textContent = message; }});
  const editor = furnitureEditor(el('layout'), {
    pieces, manage, loadRoom, finishes: furniture, onChange: render,
    announce: message => { status.textContent = message; },
    onBack: () => {
      el('layout').hidden = true;
      listings.hidden = false;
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

  function render() {
    const current = navigation();
    el('balance').textContent = '$' + balance().toLocaleString('en-US') + ' in-game cash';
    el('directions').textContent = current.directions || 'Select a home to get directions.';
    el('clear').hidden = !current.target;
    if (!el('map-app').hidden) drawMap(el('map'));
    if (!el('progress-app').hidden) progress.render();
    if (!el('profile-app').hidden) profile.render();
    for (const {file, caption, purchase, decor, layout} of cards) {
      const hasProperty = owned(file);
      purchase.hidden = hasProperty;
      decor.hidden = layout.hidden = !hasProperty;
      caption.textContent = hasProperty ? 'Owned' : 'For sale · $' + APARTMENTS[file].price;
    }
  }

  function showApp(name) {
    for (const [id, button, pane] of [['gps', gps, 'map-app'], ['properties', propertiesButton, 'properties-app'],
      ['progress', progressButton, 'progress-app'], ['profile', profileButton, 'profile-app']]) {
      button.setAttribute('aria-pressed', String(name === id));
      el(pane).hidden = name !== id;
    }
    status.textContent = '';
    if (name === 'properties') editor.resume();
    else editor.suspend();
    render();
  }

  function routeTo(file) {
    destination.value = file;
    navigate(file);
    showApp('gps');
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
    });
    const purchase = button('Buy for $' + price, () => {
      status.textContent = buy(file);
      render();
      if (purchase.hidden) decor.focus();
    });
    actions.append(route, purchase, decor, layout);
    article.append(title, caption, details, actions);
    listings.append(article);
    cards.push({file, caption, purchase, decor, layout});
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
  profileButton.onclick = () => showApp('profile');
  progressButton.onclick = () => showApp('progress');
  gps.onclick = () => showApp('gps');
  propertiesButton.onclick = () => showApp('properties');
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
    open() {
      status.textContent = '';
      if (!el('properties-app').hidden) editor.resume(true);
      render();
    },
    close() { editor.suspend(true); },
  };
}
