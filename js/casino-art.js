// Everything printed or painted in the casino, drawn on canvases: carpet, wallpaper, signs, felts,
// reels, chips and cards. No image files.
import { cardLabel, pocketColor, REELS, ROULETTE_SPOTS, SLOT_PAYOUTS, WHEEL } from './casino.js';
import { canvasTexture } from './casino-kit.js';

const TAU = Math.PI * 2;
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, sans-serif';
const GOLD = '#e9c27a';

function write(ctx, text, x, y, font, fill, maxWidth) {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y, maxWidth);
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
}

// ---- room surfaces ----
export const carpetTexture = q => canvasTexture(1024, 1024, q, (ctx, w) => {
  ctx.fillStyle = '#4a1226';
  ctx.fillRect(0, 0, w, w);
  const step = w / 2;
  const disc = (x, y, r, fill, line, width) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(); }
  };
  // Overlapping circles make the lattice; every second crossing holds a rosette.
  for (let i = -1; i <= 2; i++) for (let j = -1; j <= 2; j++) {
    const x = i * step, y = j * step;
    disc(x, y, step * .705, null, '#7d2238', 20);
    disc(x, y, step * .705, null, '#a8742f', 4);
    disc(x, y, step * .62, null, '#8f5a2c', 3);
  }
  for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) for (const [dx, dy] of [[0, 0], [step / 2, step / 2]]) {
    const x = i * step + dx, y = j * step + dy, alt = dx > 0;
    ctx.save();
    ctx.translate(x, y);
    for (let k = 0; k < 8; k++) {
      ctx.rotate(TAU / 8);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(46, -40, 48, -112, 0, -150);
      ctx.bezierCurveTo(-48, -112, -46, -40, 0, 0);
      ctx.fillStyle = k % 2 ? (alt ? '#1a2a44' : '#7a2238') : (alt ? '#22384f' : '#64182c');
      ctx.fill();
      ctx.strokeStyle = '#b07c3a';
      ctx.lineWidth = 3;
      ctx.stroke();
      disc(0, -96, 9, '#e2b466');
    }
    ctx.restore();
    disc(x, y, 34, '#2a0b1a', '#d9a957', 6);
    disc(x, y, 13, '#e2b466');
  }
  // Pile: faint speckle so the floor does not look like plastic.
  let seed = 7;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? '#0000001c' : '#ffd9a010';
    ctx.fillRect(next() * w, next() * w, 3, 3);
  }
});

export const wallpaperTexture = q => canvasTexture(512, 512, q, (ctx, w) => {
  ctx.fillStyle = '#4b1f3c';
  ctx.fillRect(0, 0, w, w);
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = x % 128 ? '#ffffff05' : '#00000012';
    ctx.fillRect(x, 0, 64, w);
  }
  const motif = (x, y) => {
    ctx.save();
    ctx.translate(x, y);
    // An ogee frame with a palmette inside: seven petals over a small vase.
    ctx.strokeStyle = '#a87a4c70';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(0, -128);
      ctx.bezierCurveTo(side * 30, -84, side * 118, -66, side * 118, 0);
      ctx.bezierCurveTo(side * 118, 66, side * 30, 84, 0, 128);
    }
    ctx.stroke();
    ctx.fillStyle = '#8a4a5c90';
    for (let k = -3; k <= 3; k++) {
      const long = 82 - Math.abs(k) * 11;
      ctx.save();
      ctx.translate(0, 30);
      ctx.rotate(k * .42);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-13, -long * .5, -13, -long * .85, 0, -long);
      ctx.bezierCurveTo(13, -long * .85, 13, -long * .5, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(-22, 34); ctx.quadraticCurveTo(-16, 62, 0, 84); ctx.quadraticCurveTo(16, 62, 22, 34); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 30, 9, 0, TAU);
    ctx.fillStyle = '#c4935aa0';
    ctx.fill();
    ctx.restore();
  };
  for (const [x, y] of [[128, 128], [384, 128], [0, 384], [256, 384], [512, 384]]) motif(x, y);
});

// ---- symbols, shared by the reels and the pay plates ----
const symbols = [
  function cherry(ctx) {
    ctx.strokeStyle = '#3d8b37';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-30, 26); ctx.quadraticCurveTo(-18, -34, 26, -62);
    ctx.moveTo(34, 32); ctx.quadraticCurveTo(34, -22, 26, -62);
    ctx.stroke();
    ctx.fillStyle = '#4fae46';
    ctx.beginPath();
    ctx.moveTo(24, -62); ctx.quadraticCurveTo(-24, -88, -52, -52); ctx.quadraticCurveTo(-12, -36, 24, -62);
    ctx.fill();
    for (const [x, y] of [[-32, 40], [34, 46]]) {
      const shade = ctx.createRadialGradient(x - 10, y - 12, 3, x, y, 33);
      shade.addColorStop(0, '#ff8d8d'); shade.addColorStop(.35, '#e3162e'); shade.addColorStop(1, '#7c0517');
      ctx.fillStyle = shade;
      ctx.beginPath(); ctx.arc(x, y, 32, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffffc0';
      ctx.beginPath(); ctx.ellipse(x - 11, y - 14, 8, 5, -.6, 0, TAU); ctx.fill();
    }
  },
  function bell(ctx) {
    const shade = ctx.createLinearGradient(-55, 0, 55, 0);
    shade.addColorStop(0, '#a8640c'); shade.addColorStop(.35, '#ffe58a'); shade.addColorStop(.6, '#f5b52a'); shade.addColorStop(1, '#8f4c06');
    ctx.fillStyle = shade;
    ctx.strokeStyle = '#6b3703';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-60, 46);
    ctx.bezierCurveTo(-30, 26, -46, -52, 0, -58);
    ctx.bezierCurveTo(46, -52, 30, 26, 60, 46);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    rounded(ctx, -66, 42, 132, 16, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 66, 13, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -64, 9, 0, TAU); ctx.fill(); ctx.stroke();
  },
  function diamond(ctx) {
    const top = -44, girdle = -10, tip = 66;
    const facet = (points, fill) => { polygon(ctx, points); ctx.fillStyle = fill; ctx.fill(); };
    facet([[-40, top], [40, top], [70, girdle], [0, tip], [-70, girdle]], '#2fb6e8');
    facet([[-40, top], [-22, girdle], [-70, girdle]], '#9beaff');
    facet([[40, top], [22, girdle], [70, girdle]], '#1587c4');
    facet([[-40, top], [40, top], [22, girdle], [-22, girdle]], '#d8f8ff');
    facet([[-22, girdle], [22, girdle], [0, tip]], '#6fdcff');
    facet([[22, girdle], [70, girdle], [0, tip]], '#0f6fae');
    polygon(ctx, [[-40, top], [40, top], [70, girdle], [0, tip], [-70, girdle]]);
    ctx.strokeStyle = '#0a4a78'; ctx.lineWidth = 4; ctx.stroke();
  },
  function seven(ctx) {
    const shade = ctx.createLinearGradient(0, -66, 0, 66);
    shade.addColorStop(0, '#ff6a52'); shade.addColorStop(.5, '#e0122c'); shade.addColorStop(1, '#8d0419');
    polygon(ctx, [[-52, -64], [54, -64], [54, -36], [6, 66], [-34, 66], [14, -30], [-26, -30], [-26, -14], [-52, -14]]);
    ctx.fillStyle = shade; ctx.fill();
    ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = '#6d0212'; ctx.lineWidth = 3; ctx.stroke();
  },
];
function symbol(ctx, index, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 160, size / 160);
  symbols[index](ctx);
  ctx.restore();
}

// Eight stops on every reel; stop k sits at (k + .5) / 8 of a turn.
export const REEL_STRIP = [0, 1, 0, 2, 1, 0, 3, 1];
export const reelTexture = q => canvasTexture(256, 2048, q, (ctx, w, h) => {
  ctx.fillStyle = '#fff8e6';
  ctx.fillRect(0, 0, w, h);
  REEL_STRIP.forEach((index, k) => {
    const y = h - (k + .5) * 256;
    ctx.fillStyle = k % 2 ? '#fff3d4' : '#fffaf0';
    ctx.fillRect(0, y - 128, w, 256);
    ctx.fillStyle = '#c9a56a55';
    ctx.fillRect(0, y - 129, w, 2);
    symbol(ctx, index, w / 2, y, 214);
  });
  const edge = ctx.createLinearGradient(0, 0, w, 0);
  edge.addColorStop(0, '#0008'); edge.addColorStop(.08, '#0000'); edge.addColorStop(.92, '#0000'); edge.addColorStop(1, '#0008');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
});

// ---- one atlas for every lit sign, screen and picture ----
const CABINETS = [
  ['VIOLET', 'HOUR', '#7a2cff', '#ff5fd0'], ['NEON', 'CHERRY', '#d3123f', '#ffb347'], ['PRISM', 'SEVENS', '#c9781a', '#ffe27a'],
  ['DIAMOND', 'LINE', '#0f6fd0', '#7df0ff'], ['LUCKY', 'BELL', '#0f8f6a', '#ffe27a'],
];
const ATLAS = [2048, 1536];
const regions = {
  slots: [0, 0, 768, 192], blackjack: [768, 0, 768, 192], roulette: [0, 192, 768, 192],
  bar: [768, 192, 512, 192], cashier: [1280, 192, 512, 192], exit: [1536, 0, 256, 128],
  door: [1792, 0, 256, 512], bottles: [1280, 384, 512, 256], cage: [1536, 640, 512, 384],
  art0: [0, 1024, 384, 512], art1: [384, 1024, 384, 512], art2: [768, 1024, 384, 512], art3: [1152, 1024, 384, 512],
};
CABINETS.forEach((_, i) => {
  regions['top' + i] = [i * 256, 384, 256, 192];
  regions['belly' + i] = [i * 300, 640, 300, 384];
});
// [u0, v0, u1, v1] of a named picture, for createKit().panel.
export function signRegion(name) {
  const [x, y, w, h] = regions[name], inset = 1.5;
  return [(x + inset) / ATLAS[0], 1 - (y + h - inset) / ATLAS[1], (x + w - inset) / ATLAS[0], 1 - (y + inset) / ATLAS[1]];
}

function neonSign(ctx, w, h, text, color, core) {
  const back = ctx.createLinearGradient(0, 0, 0, h);
  back.addColorStop(0, '#2a1020'); back.addColorStop(1, '#12060f');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#c98f45'; ctx.lineWidth = 10;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = 34;
  ctx.letterSpacing = Math.round(h * .05) + 'px';
  for (let i = 0; i < 3; i++) write(ctx, text, w / 2, h * .54, 'bold ' + Math.round(h * .5) + 'px ' + SERIF, core, w - 70);
  ctx.restore();
}

function deco(ctx, w, h, index) {
  const palettes = [['#1a1140', '#ff4fa0', '#ffb861'], ['#0c2038', '#3fd8e8', '#ffd58a'], ['#33102c', '#ff7a4a', '#ffe0a0'], ['#10201f', '#4fe0a8', '#ffd58a']];
  const [ink, main, light] = palettes[index];
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, ink); sky.addColorStop(1, main);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = light; ctx.lineWidth = 5;
  if (index === 0) {            // sunburst over towers
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.arc(w / 2, h * .46, 92, 0, TAU); ctx.fill();
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU;
      ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * 110, h * .46 + Math.sin(a) * 110);
      ctx.lineTo(w / 2 + Math.cos(a) * 178, h * .46 + Math.sin(a) * 178); ctx.stroke();
    }
    for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#120a2c' : '#1c1140'; const t = 130 + (i * 71) % 120; ctx.fillRect(i * 56, h - t, 56, t); }
  } else if (index === 1) {     // spade
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.moveTo(w / 2, 90);
    ctx.bezierCurveTo(w * .96, 250, w * .78, 380, w / 2 + 18, 320);
    ctx.lineTo(w / 2 + 48, 410); ctx.lineTo(w / 2 - 48, 410); ctx.lineTo(w / 2 - 18, 320);
    ctx.bezierCurveTo(w * .22, 380, w * .04, 250, w / 2, 90); ctx.fill();
  } else if (index === 2) {     // dice
    for (const [x, y, turn, pips] of [[142, 190, -.25, 5], [240, 330, .2, 3]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
      ctx.fillStyle = light; rounded(ctx, -66, -66, 132, 132, 22); ctx.fill();
      ctx.fillStyle = ink;
      const spots = pips === 5 ? [[-34, -34], [34, -34], [0, 0], [-34, 34], [34, 34]] : [[-34, -34], [0, 0], [34, 34]];
      for (const [a, b] of spots) { ctx.beginPath(); ctx.arc(a, b, 12, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  } else {                      // fan
    for (let r = 60; r <= 300; r += 40) { ctx.beginPath(); ctx.arc(w / 2, h * .82, r, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
    for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.08 + .84 * i / 8); ctx.beginPath(); ctx.moveTo(w / 2, h * .82); ctx.lineTo(w / 2 + Math.cos(a) * 300, h * .82 + Math.sin(a) * 300); ctx.stroke(); }
  }
}

export const signTexture = q => canvasTexture(...ATLAS, q, ctx => {
  const at = (name, draw) => {
    const [x, y, w, h] = regions[name];
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.translate(x, y);
    draw(w, h);
    ctx.restore();
  };
  at('slots', (w, h) => neonSign(ctx, w, h, 'SLOTS', '#ff3f8f', '#ffd9e8'));
  at('blackjack', (w, h) => neonSign(ctx, w, h, 'BLACKJACK', '#ff9b2e', '#ffeccb'));
  at('roulette', (w, h) => neonSign(ctx, w, h, 'ROULETTE', '#ff3b3b', '#ffe3d6'));
  at('bar', (w, h) => neonSign(ctx, w, h, 'BAR', '#2ee0ff', '#e2fbff'));
  at('cashier', (w, h) => neonSign(ctx, w, h, 'CASHIER', '#ffb02e', '#fff0cf'));
  at('exit', (w, h) => { ctx.fillStyle = '#062a1c'; ctx.fillRect(0, 0, w, h); write(ctx, 'EXIT', w / 2, h / 2 + 4, 'bold 76px ' + SANS, '#8dffc8'); });
  at('door', (w, h) => {
    const night = ctx.createLinearGradient(0, 0, 0, h);
    night.addColorStop(0, '#1d1742'); night.addColorStop(.7, '#6a2a78'); night.addColorStop(1, '#c4567e');
    ctx.fillStyle = night; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = '#120d2b'; const t = 170 + (i * 83) % 170; ctx.fillRect(i * 46, h - t, 42, t); ctx.fillStyle = '#ffd48a'; for (let k = 0; k < 9; k++) ctx.fillRect(i * 46 + 6 + (k * 13) % 30, h - t + 14 + k * 24, 6, 9); }
  });
  at('bottles', (w, h) => {
    const glow = ctx.createLinearGradient(0, 0, 0, h);
    glow.addColorStop(0, '#ffb866'); glow.addColorStop(1, '#8c3b1a');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    const tones = ['#5b1f0e', '#1f4a34', '#7a4a12', '#2a2350', '#8a2436', '#d9c9a0'];
    for (let i = 0; i < 18; i++) {
      const x = 10 + i * 28, t = 120 + (i * 37) % 60;
      ctx.fillStyle = tones[i % 6];
      rounded(ctx, x, h - t, 22, t, 6); ctx.fill();
      ctx.fillRect(x + 7, h - t - 34, 8, 40);
      ctx.fillStyle = '#ffe9c8c0'; ctx.fillRect(x + 2, h - t * .6, 18, 26);
      ctx.fillStyle = '#ffffff50'; ctx.fillRect(x + 4, h - t + 8, 3, t - 16);
    }
  });
  at('cage', (w, h) => {
    const glow = ctx.createRadialGradient(w / 2, h * .4, 20, w / 2, h * .5, w * .6);
    glow.addColorStop(0, '#ffd795'); glow.addColorStop(1, '#6b3516');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    const tones = ['#b3243c', '#2256a8', '#1f8a55', '#d08a24', '#2b2430'];
    for (let i = 0; i < 10; i++) for (let k = 0; k < 5 + (i * 3) % 6; k++) { ctx.fillStyle = tones[i % 5]; rounded(ctx, 24 + i * 47, h - 70 - k * 17, 38, 14, 4); ctx.fill(); }
    ctx.fillStyle = '#3a1a10'; ctx.fillRect(0, h - 54, w, 54);
  });
  CABINETS.forEach(([first, second, dark, light], i) => {
    at('top' + i, (w, h) => {
      const glow = ctx.createRadialGradient(w / 2, h * .55, 10, w / 2, h * .55, w * .62);
      glow.addColorStop(0, light); glow.addColorStop(.35, dark); glow.addColorStop(1, '#160616');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff38'; ctx.lineWidth = 3;
      for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; ctx.beginPath(); ctx.moveTo(w / 2, h * .55); ctx.lineTo(w / 2 + Math.cos(a) * w, h * .55 + Math.sin(a) * w); ctx.stroke(); }
      ctx.shadowColor = '#000'; ctx.shadowBlur = 12;
      write(ctx, first, w / 2, h * .34, 'italic bold 60px ' + SERIF, '#fff6dc', w - 20);
      write(ctx, second, w / 2, h * .7, 'italic bold 66px ' + SERIF, '#ffe27a', w - 20);
    });
    at('belly' + i, (w, h) => {
      const back = ctx.createLinearGradient(0, 0, 0, h);
      back.addColorStop(0, dark); back.addColorStop(1, '#170718');
      ctx.fillStyle = back; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = light; ctx.lineWidth = 6; rounded(ctx, 12, 12, w - 24, h - 24, 18); ctx.stroke();
      write(ctx, 'THREE OF A KIND', w / 2, 46, 'bold 24px ' + SANS, '#fff3d6', w - 50);
      for (let k = 0; k < REELS.length; k++) {
        const s = REELS.length - 1 - k, y = 104 + k * 62;
        for (let c = 0; c < 3; c++) symbol(ctx, s, 52 + c * 52, y, 50);
        write(ctx, '×' + SLOT_PAYOUTS[s], 236, y, 'bold 38px ' + SANS, '#ffe9a8', 90);
      }
      write(ctx, 'Two cherries left ×1', w / 2, h - 36, 'bold 19px ' + SANS, '#fff3d6', w - 50);
    });
  });
  for (let i = 0; i < 4; i++) at('art' + i, (w, h) => deco(ctx, w, h, i));
});

// ---- video wall: the default still, 16:9 ----
export const wallArtTexture = q => canvasTexture(1024, 576, Math.max(q, .75), (ctx, w, h) => {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0d0a2e'); sky.addColorStop(.45, '#5a1f78'); sky.addColorStop(.66, '#ff5c8a'); sky.addColorStop(.72, '#ffb36b');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const sun = ctx.createLinearGradient(0, 130, 0, 420);
  sun.addColorStop(0, '#fff0a8'); sun.addColorStop(1, '#ff4f8a');
  ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(w / 2, 292, 148, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8d2f7a90';
  for (let i = 0; i < 6; i++) ctx.fillRect(w / 2 - 160, 300 + i * 20, 320, 3 + i * 1.6);
  for (const [tone, base, rise, width, shift] of [['#3a1a5c', 414, 150, 62, 0], ['#160c30', 424, 118, 44, 23]]) {
    for (let i = -1; i < w / width + 1; i++) {
      const x = i * width - shift, mid = Math.abs(x + width / 2 - w / 2) / (w / 2);
      const t = 26 + ((i * 67 + 40) % 100) / 100 * rise * (.35 + mid);
      ctx.fillStyle = tone; ctx.fillRect(x, base - t, width - 4, t + 10);
      ctx.fillStyle = '#ffd98a';
      for (let k = 0; k < t / 16 - 1; k++) if ((i * 7 + k * 5) % 3) ctx.fillRect(x + 7 + ((k * 17 + i * 5) & 31) % (width - 18), base - t + 8 + k * 15, 5, 7);
    }
  }
  const water = ctx.createLinearGradient(0, 424, 0, h);
  water.addColorStop(0, '#ff6f8e'); water.addColorStop(.3, '#5b2378'); water.addColorStop(1, '#0c0824');
  ctx.fillStyle = water; ctx.fillRect(0, 424, w, h - 424);
  ctx.strokeStyle = '#ff9ad055'; ctx.lineWidth = 2;
  for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * 26, 424); ctx.lineTo(w / 2 + i * 150, h); ctx.stroke(); }
  for (let k = 0; k < 7; k++) { const y = 424 + 152 * (k / 7) ** 1.8; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  // The prism: one white beam in, a spectrum out.
  ctx.lineWidth = 7; ctx.strokeStyle = '#ffffffd0';
  ctx.beginPath(); ctx.moveTo(0, 262); ctx.lineTo(456, 236); ctx.stroke();
  ['#ff4a5e', '#ff9b3d', '#ffe75c', '#5cf0a0', '#4fc8ff', '#b07bff'].forEach((tone, i) => {
    ctx.fillStyle = tone + 'c8';
    polygon(ctx, [[560, 226 + i * 6], [w, 176 + i * 30], [w, 206 + i * 30], [560, 232 + i * 6]]); ctx.fill();
  });
  polygon(ctx, [[512, 126], [610, 298], [414, 298]]);
  ctx.fillStyle = '#e9f6ff4d'; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke();
  ctx.shadowColor = '#ff3fa0'; ctx.shadowBlur = 26; ctx.letterSpacing = '10px';
  write(ctx, 'PRISM CASINO', w / 2, 506, 'bold 82px ' + SERIF, '#fff2dc', w - 80);
});

// ---- blackjack felt: the half disc is mapped from its bounding box, dealer side at the top ----
export const blackjackTexture = (q, radius, spots) => canvasTexture(1024, 512, q, (ctx, w, h) => {
  const unit = h / radius, cx = w / 2;
  const felt = ctx.createRadialGradient(cx, 60, 40, cx, 120, 560);
  felt.addColorStop(0, '#1d8a63'); felt.addColorStop(1, '#0b4a38');
  ctx.fillStyle = felt; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, 0, h * .955, 0, Math.PI); ctx.stroke();
  // Text along an arc, reading from the players' side.
  const arc = (text, r, size, fill, gap) => {
    ctx.font = 'bold ' + size + 'px ' + SERIF; ctx.fillStyle = fill; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const letters = [...text], widths = letters.map(letter => ctx.measureText(letter).width + gap);
    let along = -widths.reduce((sum, width) => sum + width, 0) / 2;
    letters.forEach((letter, i) => {
      const a = (along + widths[i] / 2) / r;
      along += widths[i];
      ctx.save(); ctx.translate(cx + Math.sin(a) * r, Math.cos(a) * r); ctx.rotate(-a); ctx.fillText(letter, 0, 0); ctx.restore();
    });
  };
  arc('BLACKJACK PAYS 3 TO 2', h * .475, 28, '#ffe2a2', 4);
  arc('DEALER STANDS ON 17', h * .54, 16, '#d8f0dc', 4);
  ctx.strokeStyle = '#ffe2a2'; ctx.lineWidth = 2;
  for (const r of [.43, .575]) { ctx.beginPath(); ctx.arc(cx, 0, h * r, Math.PI * .2, Math.PI * .8); ctx.stroke(); }
  for (const [x, z] of spots) {
    ctx.lineWidth = 5; ctx.strokeStyle = '#ffe9bd';
    ctx.beginPath(); ctx.arc(cx + x * unit, z * unit, .075 * unit, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx + x * unit, z * unit, .06 * unit, 0, TAU); ctx.stroke();
  }
});

// ---- roulette layout: 14 units across and 5 rows down, printed inside a small margin ----
// Cells are {spot, x, y, w, h} in those units; the same list draws, hit-tests and places chips.
export const LAYOUT = {units: 14, rows: 4.8};
export const LAYOUT_CELLS = [{spot: '0', x: 0, y: 0, w: 1, h: 3}];
for (let n = 1; n <= 36; n++) LAYOUT_CELLS.push({spot: String(n), x: Math.ceil(n / 3), y: 2 - (n - 1) % 3, w: 1, h: 1});
for (let i = 1; i <= 3; i++) {
  LAYOUT_CELLS.push({spot: 'column' + i, x: 13, y: 3 - i, w: 1, h: 1});
  LAYOUT_CELLS.push({spot: 'dozen' + i, x: 1 + (i - 1) * 4, y: 3, w: 4, h: .9});
}
['low', 'even', 'red', 'black', 'odd', 'high'].forEach((spot, i) => LAYOUT_CELLS.push({spot, x: 1 + i * 2, y: 3.9, w: 2, h: .9}));

const PRINT = {low: '1–18', even: 'EVEN', odd: 'ODD', high: '19–36', dozen1: '1st 12', dozen2: '2nd 12', dozen3: '3rd 12', column1: '2:1', column2: '2:1', column3: '2:1'};
const TONES = {red: '#a81526', black: '#110e14', green: '#0f7a4b'};
// `upright` turns the lettering for a camera at the end of the table (portrait phones).
export function drawLayout(texture, upright = false) {
  const canvas = texture.source.data;
  const ctx = canvas.getContext('2d'), w = 1400, h = 480;
  ctx.setTransform(canvas.width / (w + 80), 0, 0, canvas.height / (h + 80), 0, 0);
  ctx.clearRect(0, 0, w + 80, h + 80);       // the table's own felt shows through
  ctx.translate(40, 40);
  for (const cell of LAYOUT_CELLS) {
    const x = cell.x * 100, y = cell.y * 100, cw = cell.w * 100, ch = cell.h * 100, cx = x + cw / 2, cy = y + ch / 2;
    const number = /^\d+$/.test(cell.spot);
    ctx.strokeStyle = '#ffe9c2'; ctx.lineWidth = 4;
    if (number) {
      ctx.fillStyle = TONES[pocketColor(Number(cell.spot))];
      if (cell.spot === '0') { ctx.beginPath(); ctx.roundRect(x, y, cw, ch, [60, 0, 0, 60]); ctx.fill(); ctx.stroke(); }
      else { ctx.fillRect(x + 4, y + 4, cw - 8, ch - 8); ctx.strokeRect(x, y, cw, ch); }
    } else ctx.strokeRect(x, y, cw, ch);
    ctx.save();
    ctx.translate(cx, cy);
    if (upright) ctx.rotate(-Math.PI / 2);
    if (cell.spot === 'red' || cell.spot === 'black') {
      polygon(ctx, upright ? [[-32, 0], [0, -72], [32, 0], [0, 72]] : [[-72, 0], [0, -32], [72, 0], [0, 32]]);
      ctx.fillStyle = TONES[cell.spot]; ctx.fill(); ctx.stroke();
    } else {
      const text = PRINT[cell.spot] ?? cell.spot;
      write(ctx, text, 0, 4, 'bold ' + (number ? 60 : 46) + 'px ' + SERIF, '#fff4dc', upright && !number ? 74 : cw - 14);
    }
    ctx.restore();
  }
  texture.needsUpdate = true;
}
export const layoutTexture = q => {
  const texture = canvasTexture(1480, 560, q, () => {});
  drawLayout(texture);
  return texture;
};

// The rotor ring: one cell per pocket, number at the rim and coloured pocket floor below it.
export const wheelTexture = q => canvasTexture(2048, 160, Math.max(q, .75), (ctx, w, h) => {
  const cell = w / WHEEL.length;
  WHEEL.forEach((pocket, i) => {
    ctx.fillStyle = {red: '#b8172b', black: '#15111a', green: '#0d8a52'}[pocketColor(pocket)];
    ctx.fillRect(i * cell, 0, cell + 1, h);
    ctx.fillStyle = '#e4c078';
    ctx.fillRect(i * cell - 1.5, 0, 3, h);
    write(ctx, String(pocket), (i + .5) * cell, 40, 'bold 44px ' + SANS, '#fff6e4', cell - 6);
  });
  ctx.fillStyle = '#e4c078';
  ctx.fillRect(0, 78, w, 4);
  const depth = ctx.createLinearGradient(0, 82, 0, h);
  depth.addColorStop(0, '#0009'); depth.addColorStop(.6, '#0000');
  ctx.fillStyle = depth; ctx.fillRect(0, 82, w, h - 82);
});

// ---- chips: four faces across, edge stripes below ----
export const CHIP_TONES = ['#c0202f', '#1f5fc4', '#178a54', '#d9861a'];
export const chipTexture = (q, values) => canvasTexture(512, 160, Math.max(q, .75), ctx => {
  values.forEach((value, i) => {
    const x = i * 128 + 64, tone = CHIP_TONES[i];
    ctx.fillStyle = tone; ctx.fillRect(i * 128, 0, 128, 160);
    ctx.fillStyle = '#fff6e6';
    for (let k = 0; k < 8; k++) {
      ctx.save(); ctx.translate(x, 64); ctx.rotate(k / 8 * TAU); ctx.fillRect(-9, -64, 18, 20); ctx.restore();
      ctx.fillRect(i * 128 + k * 16, 130, 7, 30);
    }
    ctx.beginPath(); ctx.arc(x, 64, 42, 0, TAU); ctx.fill();
    ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(x, 64, 37, 0, TAU); ctx.fill();
    write(ctx, String(value), x, 66, 'bold 42px ' + SANS, '#fff6e6');
  });
});

// ---- cards: a 6 x 4 sheet of slots, redrawn as cards are dealt; slot 0 is the back ----
export const CARD_SLOTS = {columns: 6, rows: 4, w: 170, h: 238};
export const cardSheet = q => {
  const {columns, rows, w, h} = CARD_SLOTS;
  const texture = canvasTexture(columns * w, rows * h, Math.max(q, .75), () => {});
  const ctx = texture.source.data.getContext('2d');
  const drawn = [];
  function slot(index, draw) {
    ctx.save();
    ctx.translate(index % columns * w, Math.floor(index / columns) * h);
    ctx.clearRect(0, 0, w, h);
    rounded(ctx, 2, 2, w - 4, h - 4, 15);
    ctx.fillStyle = '#fffdf6'; ctx.fill();
    ctx.strokeStyle = '#8c8271'; ctx.lineWidth = 2; ctx.stroke();
    draw();
    ctx.restore();
  }
  slot(0, () => {
    rounded(ctx, 11, 11, w - 22, h - 22, 8); ctx.fillStyle = '#7a1230'; ctx.fill(); ctx.clip();
    ctx.strokeStyle = '#e9b86a'; ctx.lineWidth = 2;
    for (let i = -h; i < w + h; i += 17) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.moveTo(i, 0); ctx.lineTo(i - h, h); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 36, 0, TAU); ctx.fillStyle = '#7a1230'; ctx.fill(); ctx.stroke();
    write(ctx, 'P', w / 2, h / 2 + 2, 'italic bold 48px ' + SERIF, '#ffdf9c');
  });
  return {
    texture,
    face(index, card) {
      if (drawn[index] === card) return;
      drawn[index] = card;
      const label = cardLabel(card), rank = label.slice(0, -1), suit = label.slice(-1) + '\ufe0e';
      const tone = card >= 13 && card < 39 ? '#c3122c' : '#17141d';
      slot(index, () => {
        write(ctx, rank, 38, 40, 'bold 60px ' + SANS, tone, 62);
        write(ctx, suit, 38, 92, '50px ' + SANS, tone);
        write(ctx, suit, w * .62, h * .66, '118px ' + SANS, tone);
      });
      texture.needsUpdate = true;
    },
  };
};

// Soft round glow for lamps, and the shading over the reel windows.
export const glowTexture = () => canvasTexture(64, 64, 1, ctx => {
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#ffffff'); glow.addColorStop(.18, '#ffffff90'); glow.addColorStop(.5, '#ffffff22'); glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 64, 64);
});
export const windowTexture = () => canvasTexture(64, 128, 1, (ctx, w, h) => {
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, '#000000e6'); shade.addColorStop(.26, '#00000030'); shade.addColorStop(.5, '#00000000');
  shade.addColorStop(.74, '#00000030'); shade.addColorStop(1, '#000000e6');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h);
});
// Running bulbs: a lit dot every fourth step along u; the offset moves, never the canvas.
export const bulbTexture = () => canvasTexture(4, 1, 1, ctx => {
  ['#fff3c4', '#c98a35', '#8a5a22', '#c98a35'].forEach((tone, i) => { ctx.fillStyle = tone; ctx.fillRect(i, 0, 1, 1); });
});

// The tote board beside the wheel: latest result large, earlier ones below.
export const toteTexture = () => canvasTexture(192, 320, 1, () => {});
export function drawTote(texture, results) {
  const ctx = texture.source.data.getContext('2d');
  ctx.fillStyle = '#0c0710'; ctx.fillRect(0, 0, 192, 320);
  write(ctx, 'LAST', 96, 26, 'bold 24px ' + SANS, GOLD);
  results.slice(0, 9).forEach((pocket, i) => {
    const big = i === 0, x = big ? 96 : i % 2 ? 52 : 140, y = big ? 90 : 128 + Math.ceil(i / 2) * 44;
    ctx.fillStyle = {red: '#c4182e', black: '#2c2733', green: '#0f8f56'}[pocketColor(pocket)];
    rounded(ctx, x - (big ? 72 : 38), y - (big ? 44 : 19), big ? 144 : 76, big ? 88 : 38, 8); ctx.fill();
    write(ctx, String(pocket), x, y + 2, 'bold ' + (big ? 72 : 30) + 'px ' + SANS, '#fff6e4');
  });
  texture.needsUpdate = true;
}

export const spotLabel = spot => ROULETTE_SPOTS.get(spot).label;
