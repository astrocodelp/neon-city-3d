// Contacts: who is who, what they want from you, and the way to their door.
import { face } from './art.js';

export function contactsPhone(root, { people, status = () => '', route, message = null }) {
  const list = document.createElement('ul');
  list.className = 'phone-list';
  const title = document.createElement('h3');
  title.textContent = 'Contacts';
  const bar = document.createElement('header');
  bar.className = 'phone-bar';
  bar.append(title);
  root.replaceChildren(bar, list);

  function button(label, name, handler) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.setAttribute('aria-label', label + ' ' + name);
    item.onclick = handler;
    return item;
  }

  function render() {
    const rows = typeof people === 'function' ? people() : people;
    // Rows are kept, so focus survives a second render.
    while (list.children.length > rows.length) list.lastElementChild.remove();
    rows.forEach((person, i) => {
      let row = list.children[i];
      if (row?.dataset.person !== person.name) {
        const item = document.createElement('li');
        item.className = 'phone-person';
        item.dataset.person = person.name;
        const words = document.createElement('span');
        const name = document.createElement('b'), job = document.createElement('small'), line = document.createElement('em');
        name.textContent = person.name;
        words.append(name, job, line);
        const actions = document.createElement('div');
        actions.append(button('Route', 'to ' + person.name, () => route(person)));
        if (message) actions.append(button('Message', person.name, () => message(person)));
        item.append(face(person.face), words, actions);
        if (row) row.replaceWith(item); else list.append(item);
        row = item;
      }
      row.querySelector('small').textContent = [person.job, person.place].filter(Boolean).join(' · ');
      row.querySelector('em').textContent = status(person.name);
    });
  }
  return { render };
}
