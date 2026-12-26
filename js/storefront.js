import { ARMORY, BARBER, BEARDS, EQUIPMENT, DEALER, DEALERSHIP, GROCERIES, HAIR, MARKET, SALON, SHOPS, SUNBURST, SUPPLIES } from './commerce.js';
import { drawPortrait } from './portrait.js';
import { factsOf } from './vehicle-classes.js';

function button(label, handler) {
  const result = document.createElement('button');
  result.type = 'button';
  result.textContent = label;
  result.onclick = handler;
  return result;
}

const shopCatalog = {
  [MARKET]: ['supply', GROCERIES],
  [SUNBURST]: ['supply', GROCERIES],
  [SALON]: ['hair', HAIR],
  [BARBER]: ['beard', BEARDS],
  [ARMORY]: ['equipment', EQUIPMENT],
  [DEALER]: ['vehicle', DEALERSHIP],
};

export function storefront(root, {commerce, balance, purchase}) {
  const title = root.querySelector('h2');
  const wallet = root.querySelector('#shop-wallet');
  const portrait = root.querySelector('#shop-portrait');
  const list = root.querySelector('#shop-list');
  const status = root.querySelector('#shop-status');
  let door, preview;

  function paint(kind) {
    wallet.textContent = '$' + balance().toLocaleString('en-US') + ' in-game cash';
    portrait.hidden = kind !== 'hair' && kind !== 'beard';
    if (!portrait.hidden) drawPortrait(portrait, preview ? {...commerce, [kind]: preview} : commerce);
  }

  function openShop(venue) {
    door = venue;
    preview = null;
    title.textContent = door.name;
    status.textContent = '';
    list.replaceChildren();
    const [kind, catalog] = shopCatalog[door.file];
    paint(kind);
    for (const [id, item] of Object.entries(catalog)) {
      const row = document.createElement('article');
      row.className = 'shop-item';
      const label = document.createElement('strong');
      label.textContent = item.name;
      const detail = document.createElement('p');
      const buttons = document.createElement('div');
      buttons.className = 'shop-actions';
      const owned = () => kind === 'vehicle' ? commerce.garage.includes(id)
        : kind === 'equipment' ? commerce.carried.includes(id) : commerce[kind] === id;
      function update() {
        detail.textContent = kind === 'supply' ? '+' + item.healing + ' health when used · ' + commerce.bag[id] + ' in bag'
          : kind === 'vehicle' ? item.description + ' · ' + (item.speed + ' m/s base top speed · ' + factsOf(item)).replace(/(\d) (?=kg|m\/s)/g, '$1\u00a0')
          : kind === 'equipment' ? (item.melee ? 'Close range · nothing to reload' : item.range + ' m arcade range') : owned() ? 'Current style' : '';
        const waits = kind === 'equipment' && !owned() && commerce.equipment.includes(id);
        buy.textContent = owned() ? (kind === 'equipment' ? 'With you' : kind === 'vehicle' ? 'Owned' : 'Applied') : waits ? 'Yours · take along' : 'Buy for $' + item.price;
        buy.setAttribute('aria-disabled', String(owned()));
      }
      const buy = button('', () => {
        const result = purchase(kind, id);
        status.textContent = result.message;
        if (!result.ok) return;
        preview = null;
        paint(kind);
        for (const refresh of refreshers) refresh();
      });
      if (kind === 'hair' || kind === 'beard') buttons.append(button('Preview ' + item.name, () => {
        preview = id;
        paint(kind);
        status.textContent = 'Previewing ' + item.name;
      }));
      buttons.append(buy);
      row.append(label, detail, buttons);
      list.append(row);
      refreshers.push(update);
      update();
    }
  }
  let refreshers = [];
  return {
    open(venue) { refreshers = []; openShop(venue); },
  };
}

export function commerceProfile(root, {commerce, useItem, moveSlot, ticketHistory, directions, shops}) {
  const portrait = root.querySelector('canvas');
  const style = root.querySelector('#profile-style');
  const bag = root.querySelector('#profile-bag');
  const garage = root.querySelector('#profile-garage');
  const shopLinks = root.querySelector('#profile-shops');
  const status = root.querySelector('#profile-status');

  for (const shop of shops) {
    if (!SHOPS[shop.file]) continue;
    shopLinks.append(button('Directions to ' + shop.name, () => directions(shop.file)));
  }

  function render() {
    drawPortrait(portrait, commerce);
    style.textContent = HAIR[commerce.hair].name + ' · ' + BEARDS[commerce.beard].name;
    bag.replaceChildren();
    for (const [index, id] of commerce.order.entries()) {
      const item = SUPPLIES[id] ?? EQUIPMENT[id];
      const supply = Boolean(SUPPLIES[id]);
      const available = supply ? commerce.bag[id] > 0 : commerce.carried.includes(id);
      const row = document.createElement('div');
      row.className = 'shop-item';
      const label = document.createElement('strong');
      label.textContent = (index + 1) + ' · ' + item.name +
        (supply ? ' ×' + commerce.bag[id] : commerce.selected === id ? ' · Selected' : available ? ' · With you' : commerce.equipment.includes(id) ? ' · At the armory' : ' · Locked');
      const controls = document.createElement('div');
      controls.className = 'shop-actions';
      function run(callback, refocus) {
        const result = callback();
        render();
        status.textContent = result.message;
        bag.querySelector(refocus)?.focus();
      }
      const use = button((supply ? 'Use ' : 'Select ') + item.name, () => run(() => useItem(id), '[data-slot="' + id + '"]'));
      use.dataset.slot = id;
      use.disabled = !available;
      controls.append(use);
      for (const direction of [-1, 1]) {
        const swap = button(direction < 0 ? 'Move up' : 'Move down',
          () => run(() => moveSlot(index, index + direction), '[data-slot="' + id + '"]'));
        swap.disabled = index + direction < 0 || index + direction >= commerce.order.length;
        swap.setAttribute('aria-label', swap.textContent + ' ' + item.name);
        controls.append(swap);
      }
      row.append(label, controls);
      bag.append(row);
    }
    garage.replaceChildren();
    for (const id of commerce.garage) {
      const row = document.createElement('p');
      row.textContent = DEALERSHIP[id].name;
      garage.append(row);
    }
    if (!garage.childElementCount) garage.textContent = 'You haven’t bought a vehicle yet.';
    const tickets = root.querySelector('#profile-tickets');
    tickets.replaceChildren();
    for (const record of ticketHistory().reverse()) {
      const row = document.createElement('p');
      row.textContent = record;
      tickets.append(row);
    }
    if (!tickets.childElementCount) tickets.textContent = 'No traffic tickets.';
  }

  return {render};
}
