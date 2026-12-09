// Neon City story layer: dialogue, actions, reputation, and optional on-device AI.
import { shortText } from './gemini.js';

export function createStory(ctx) {
  const { $, clamp, state, DIALOGUE, sfx, getControls, isStarted, setDialogueOpen, isDialogueOpen,
    advanceTime, updateHUD, getStoryDirector = () => null, onChoice = () => {} } = ctx;
  let dialogueToken = 0;

  function showNarrative(text) {
    const n = $('narrative');
    n.textContent = shortText(text, 300);
    n.hidden = false;
    clearTimeout(showNarrative.t);
    showNarrative.t = setTimeout(() => { n.hidden = true; }, 4500);
  }
  function updateRep() {
    for (const k of Object.keys(state.rep)) {
      const el = $('rep-' + k);
      if (el) el.style.width = clamp(state.rep[k] * 4, 0, 100) + '%';
    }
  }
  // Escape closes the dialogue from anywhere (keyboard parity with the close button).
  function closeDialogue() {
    dialogueToken++;
    $('dialogue').hidden = true;
    setDialogueOpen(false);
    if (isStarted()) getControls().lock();
  }
  function setSource(text) {
    const el = $('dialogue-source');
    if (el) el.textContent = text || '';
  }
  function choose(c, npc) {
    sfx.click();
    for (const [k, v] of Object.entries(c.rep || {})) {
      if (Number.isFinite(state.rep[k])) state.rep[k] += v;
    }
    if (c.money) { state.money += c.money; sfx.money(); }
    updateRep(); updateHUD();
    $('dialogue-text').textContent = c.response;
    setSource('Scripted response');
    const token = ++dialogueToken;
    const box = $('dialogue-choices');
    box.replaceChildren();
    const b = document.createElement('button');
    b.className = 'choice'; b.textContent = 'Leave';
    b.onclick = closeDialogue;
    box.appendChild(b);
    b.focus();
    const storyDirector = getStoryDirector();
    if (storyDirector) {
      onChoice(npc.def.name, c.text);
      storyDirector.reply(npc.def, c.text, c.response).then(result => {
        if (token !== dialogueToken || !isDialogueOpen()) return;
        $('dialogue-text').textContent = result.line;
        setSource(result.source === 'nano' ? 'Gemini Nano · on-device' : 'Scripted response');
      });
    }
  }
  function openDialogue(npc) {
    const storyDirector = getStoryDirector();
    const d = DIALOGUE[npc.def.name];
    setDialogueOpen(true);
    getControls().unlock();
    const token = ++dialogueToken;
    $('dialogue-speaker').textContent = npc.def.name + ' - ' + npc.def.district;
    $('dialogue-text').textContent = d.text;
    setSource(storyDirector && storyDirector.nano.status().ready ? 'Writing with Gemini Nano…' : 'Scripted dialogue');
    const box = $('dialogue-choices');
    box.replaceChildren();
    d.choices.forEach(c => {
      const b = document.createElement('button');
      b.className = 'choice'; b.textContent = c.text;
      b.onclick = () => choose(c, npc);
      box.appendChild(b);
    });
    $('dialogue').hidden = false;
    box.firstChild.focus();
    if (storyDirector) {
      storyDirector.dialogue(npc.def, d.text).then(result => {
        if (token !== dialogueToken || !isDialogueOpen()) return;
        $('dialogue-text').textContent = result.line;
        setSource(result.source === 'nano' ? 'Gemini Nano · on-device' : 'Scripted dialogue');
      });
    }
  }
  // Escape closes the dialogue (keyboard parity with the close button), even when
  // the dialogue is opened by a script rather than a click.
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && isDialogueOpen()) closeDialogue();
  });
  return { showNarrative, updateRep, openDialogue, closeDialogue };
}