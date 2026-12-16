import { HEISTS } from './heists.js';

const leads = [
  'Mara: “I sold the ledger three times. Someone added a fourth signature. Yours.”',
  'Patch: “Your signature was copied from the community drives. The originals never left the harbor.”',
  'Dex: “Every midnight the same transmitter reads out another street of debts. Tonight it’s yours.”',
  'Victor: “Find the archive. Compare the buyers to the names on Mara’s guest list.”',
  'Luna: “That missing money paid for half the neighborhood. Help me put it back.”',
];
export function nextLead(system) {
  return system.active() || HEISTS.find(h => system.get(h.id).status !== 'complete');
}
export function brief(system) {
  const h = nextLead(system);
  return h ? leads[HEISTS.indexOf(h)] : 'Luna: “Your name is off the ledger. Come by the market. The lights are back on.”';
}
export function film(parent, number, description) {
  const clip = document.createElement('video');
  clip.muted = clip.playsInline = clip.controls = true;
  clip.preload = 'none';
  clip.src = `assets/films/reel${number}.mp4`;
  clip.setAttribute('aria-label', description);
  const lines = number === 0 ? ['Someone bought your debt.', 'Mara: “Three buyers. Four signatures. The last one is yours.”'] : ['Luna: “They put a price on every door on our street.”','“Follow the money. Bring it home.”'];
  const caption = document.createElement('p');
  caption.hidden = true;
  const sync = () => {
    caption.hidden = false;
    caption.textContent = lines[clip.currentTime < 4 ? 0 : 1];
  };
  clip.addEventListener('play',sync);
  clip.addEventListener('timeupdate',sync);
  clip.addEventListener('error',()=>{caption.hidden=false;caption.textContent=lines.join(' ')});
  parent.append(clip, caption);
  return clip;
}
export function bearing(camera, stage) {
  const angle = Math.atan2(stage.x-camera.position.x, camera.position.z-stage.z) + camera.rotation.y;
  return ['Ahead','Ahead right','Right','Behind right','Behind','Behind left','Left','Ahead left'][(Math.round(angle*4/Math.PI)+8)%8];
}
