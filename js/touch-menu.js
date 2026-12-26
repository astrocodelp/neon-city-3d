// Phones: Heists, Phone, Photo and Pause wait behind one Menu button, so the city stays free of them.
// It closes after a choice, a touch anywhere else, or when a panel takes the screen.
export function createTouchMenu({ root, button, doc = document }) {
  const set = open => {
    if (open === api.open) return;
    api.open = open;
    root.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  const api = { open: false, close: () => set(false) };
  button.addEventListener('click', () => set(!api.open));
  root.addEventListener('click', event => { if (!button.contains(event.target)) set(false); });
  // On the way down: the same touch still walks, looks or fires.
  doc.addEventListener('pointerdown', event => { if (!root.contains(event.target)) set(false); }, true);
  return api;
}
