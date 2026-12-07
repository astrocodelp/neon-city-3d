// Neon City story layer: dialogue, actions, reputation.
export function createStory(ctx) {
  const { $, clamp, state, DIALOGUE, sfx, getControls, isStarted, setDialogueOpen, isDialogueOpen, advanceTime, updateHUD } = ctx;
  function showNarrative(text) {
    const n = $('narrative');
    n.textContent = text; n.hidden = false;
    clearTimeout(showNarrative.t);
    showNarrative.t = setTimeout(() => { n.hidden = true; }, 4500);
  }
  function updateRep() {
    for (const k of Object.keys(state.rep)) {
      const el = $('rep-' + k);
      if (el) el.style.width = clamp(state.rep[k] * 4, 0, 100) + '%';
    }
  }
  function closeDialogue() {
    $('dialogue').hidden = true;
    setDialogueOpen(false);
    if (isStarted()) getControls().lock();
  }
  function choose(c) {
    sfx.click();
    for (const [k, v] of Object.entries(c.rep || {})) state.rep[k] += v;
    if (c.money) { state.money += c.money; sfx.money(); }
    updateRep(); updateHUD();
    $('dialogue-text').textContent = c.response;
    const box = $('dialogue-choices');
    box.replaceChildren();
    const b = document.createElement('button');
    b.className = 'choice'; b.textContent = 'Leave';
    b.onclick = closeDialogue;
    box.appendChild(b);
    b.focus();
  }
  function openDialogue(npc) {
    const d = DIALOGUE[npc.def.name];
    setDialogueOpen(true);
    getControls().unlock();
    $('dialogue-speaker').textContent = npc.def.name + ' - ' + npc.def.district;
    $('dialogue-text').textContent = d.text;
    const box = $('dialogue-choices');
    box.replaceChildren();
    d.choices.forEach(c => {
      const b = document.createElement('button');
      b.className = 'choice'; b.textContent = c.text;
      b.onclick = () => choose(c);
      box.appendChild(b);
    });
    $('dialogue').hidden = false;
    box.firstChild.focus();
  }
  return { showNarrative, updateRep, openDialogue, closeDialogue };
}
