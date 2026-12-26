// DOM for the wanted level: the five-star HUD row and the WASTED (dead) / BUSTED (arrested) full-screen card.
// Kept out of game.js. Text is written only when it changes; the card respects reduced motion in CSS.
export const starLabel = (stars, state) => (stars === 0 ? 'Wanted level: none' : `Wanted level: ${stars} of 5 stars, ${state === 'search' ? 'police searching' : 'police pursuing'}`);

export function createWantedUI({ doc = document, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const row = doc.getElementById('wanted');
  const stars = row ? [...row.querySelectorAll('.star')] : [];
  const card = doc.getElementById('wanted-screen');
  const title = doc.getElementById('wanted-screen-title'), sub = doc.getElementById('wanted-screen-sub');
  let shown = -1, shownState = '', timer = null;
  return {
    setStars(n, state = 'clear') {
      if (!row || (n === shown && state === shownState)) return;
      shown = n; shownState = state;
      stars.forEach((s, i) => s.classList.toggle('on', i < n));
      row.dataset.state = state;
      row.setAttribute('aria-label', starLabel(n, state));
    },
    // kind: 'flatlined' | 'detained'. The card fades in over 2 s (desaturating the city) and clears itself.
    showScreen(kind, subtitle = '', ms = 2600) {
      if (!card) return;
      title.textContent = kind === 'detained' ? 'BUSTED' : 'WASTED';
      sub.textContent = subtitle;
      card.dataset.kind = kind;
      card.hidden = false;
      void card.offsetWidth; // restart the fade
      card.classList.add('show');
      clearTimer(timer);
      timer = setTimer(() => { card.classList.remove('show'); card.hidden = true; }, ms);
    },
  };
}
