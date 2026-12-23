// The Journal app: the case in one place. It only prints what the story state says is known,
// with textContent, and plays nothing that was not already heard.

export function journalPhone(root, { journal, people, play, route, onOpen = () => {} }) {
  const doc = root.ownerDocument;
  const make = (tag, text, className) => {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const section = (title, items) => {
    const box = make('section'), list = make('ul');
    box.append(make('h3', title));
    for (const item of items) {
      const li = make('li');
      li.append(...[item].flat());
      list.append(li);
    }
    box.append(list);
    return box;
  };
  const button = (label, onClick) => {
    const b = make('button', label);
    b.type = 'button';
    b.onclick = () => onClick(b);
    return b;
  };

  function render() {
    onOpen();
    const data = journal();
    const parts = [section('Your goal', [data.goal])];
    if (data.known.length) parts.push(section('What you know', data.known.map(k => [make('b', k.question), make('p', k.answer)])));
    parts.push(section('Still open', data.open.length ? data.open : ['Nothing. You know all of it.']));
    parts.push(section('People', people().map(p => [
      make('b', `${p.name} · ${p.role}`), make('p', p.met ? p.line : `You have not met. Find them in ${p.district}.`),
      button('Show route', () => route(p.name)),
    ])));
    if (data.choices.length) parts.push(section('Your choices', data.choices));
    const heard = data.messages.map(m => {
      const b = m.clip ? button(m.label, () => { if (play(m.clip) === false) b.hidden = true; }) : make('b', m.label);
      return m.text ? [b, make('p', m.text)] : b;
    });
    if (heard.length) parts.push(section('Listen again', heard));
    root.replaceChildren(...parts);
  }
  return { render };
}
