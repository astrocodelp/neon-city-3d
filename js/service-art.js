// Everything printed or painted in the rooms of service-rooms.js, drawn on canvases. No image files.
const SANS = 'system-ui, "Segoe UI", Arial, sans-serif', TAU = Math.PI * 2;
const css = hex => '#' + hex.toString(16).padStart(6, '0');
/** The same marks every time: a room must not change its stains between two visits. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function write(g, text, x, y, size, fill, { max, weight = 800, glow, line, align = 'center', font = SANS } = {}) {
  g.save();
  g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
  if (glow) { g.shadowColor = glow; g.shadowBlur = size * .45; }
  if (line) { g.strokeStyle = line; g.lineWidth = size * .09; g.lineJoin = 'round'; g.strokeText(text, x, y, max); }
  g.fillStyle = fill; g.fillText(text, x, y, max);
  if (glow) g.fillText(text, x, y, max);
  g.restore();
}
/** Words painted on the floor: metres, turned by `turn`. */
function onFloor(g, text, x, z, size, fill, { turn = 0, ...more } = {}) {
  g.save(); g.translate(x, z); g.rotate(turn); g.scale(.01, .01);
  write(g, text, 0, 0, size * 100, fill, more);
  g.restore();
}
const sheet = (g, w, h, a, b = a) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, w, h); };
const disc = (g, x, y, r, fill, line, width) => {
  g.beginPath(); g.arc(x, y, r, 0, TAU);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (line) { g.strokeStyle = line; g.lineWidth = width; g.stroke(); }
};
const strip = (g, color, width, points) => {
  g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color; g.lineWidth = width; g.stroke();
};
const speckle = (g, rand, count, x0, z0, w, d, size, colors) => {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[Math.floor(rand() * colors.length)];
    const s = size * (.4 + rand());
    g.fillRect(x0 + rand() * w, z0 + rand() * d, s, s);
  }
};
/** A lit sign: letters in a glass tube before a dark board. */
const neon = (text, color, { back = '#0a0d14', size = .5, sub, subColor = '#ffffff' } = {}) => (g, w, h) => {
  g.fillStyle = back; g.fillRect(0, 0, w, h);
  const y = sub ? h * .4 : h * .53;
  write(g, text, w / 2, y, h * size, color, { max: w * .9, glow: color });
  write(g, text, w / 2, y, h * size, 'rgba(255,255,255,.55)', { max: w * .9, weight: 300 });
  if (sub) write(g, sub, w / 2, h * .8, h * .17, subColor, { max: w * .86, weight: 700 });
};
/** A picture drawn in its own pixels and printed at `share` of them. */
const print = (w, h, share, draw) => [Math.round(w * share), Math.round(h * share), g => { g.scale(share, share); draw(g, w, h); }];
const EXIT = [256, 72, (g, w, h) => { g.fillStyle = '#0d3b34'; g.fillRect(0, 0, w, h); write(g, 'EXIT', w / 2, h * .54, h * .74, '#c9fff0', { glow: '#4dffd0' }); }];
/** A person as a flat shape, for posters. pose: the arms. */
function figure(g, x, y, s, color, pose = 'guard') {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = g.strokeStyle = color; g.lineCap = g.lineJoin = 'round';
  disc(g, 0, -1.62, .19, color);
  g.beginPath(); g.moveTo(-.38, -1.3); g.quadraticCurveTo(0, -1.45, .38, -1.3); g.lineTo(.22, -.55); g.lineTo(-.22, -.55); g.fill();
  g.lineWidth = .2; g.beginPath(); g.moveTo(-.13, -.6); g.lineTo(-.3, .1); g.moveTo(.13, -.6); g.lineTo(.32, .1); g.stroke();
  g.lineWidth = .16; g.beginPath();
  if (pose === 'lift') { g.moveTo(-.36, -1.25); g.lineTo(-.55, -1.6); g.lineTo(-.5, -2.05); g.moveTo(.36, -1.25); g.lineTo(.55, -1.6); g.lineTo(.5, -2.05); }
  else { g.moveTo(-.36, -1.25); g.lineTo(-.55, -.95); g.lineTo(-.25, -1.35); g.moveTo(.36, -1.25); g.lineTo(.62, -1.05); g.lineTo(.68, -1.45); }
  g.stroke();
  if (pose === 'lift') { g.lineWidth = .06; g.beginPath(); g.moveTo(-1.1, -2.1); g.lineTo(1.1, -2.1); g.stroke(); for (const k of [-1, -.88, .88, 1]) g.fillRect(k - .05, -2.45, .1, .7); }
  else { disc(g, -.22, -1.4, .15, color); disc(g, .7, -1.5, .15, color); }
  g.restore();
}
const poster = (top, bottom, a, b, ink, pose) => (g, w, h) => {
  sheet(g, w, h, a, b);
  g.save(); g.globalAlpha = .22; g.fillStyle = ink;
  for (let i = 0; i < 12; i++) { g.save(); g.translate(w / 2, h * .52); g.rotate(i * TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(h, -h * .11); g.lineTo(h, h * .11); g.fill(); g.restore(); }
  g.restore();
  figure(g, w / 2, h * .76, h * .24, '#10131a', pose);
  write(g, top, w / 2, h * .1, h * .115, ink, { max: w * .88 });
  write(g, bottom, w / 2, h * .91, h * .085, ink, { max: w * .88 });
  g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16);
};
const brick = (base, joint, tones, seed) => (g, w, h) => {
  const rand = dice(seed), rows = 16, step = h / rows, long = w / 6;
  g.fillStyle = joint; g.fillRect(0, 0, w, h);
  for (let r = 0; r < rows; r++) for (let i = -1; i < 7; i++) {
    const x = i * long + (r % 2) * long / 2;
    g.fillStyle = r % 2 && i === -1 ? base : tones[Math.floor(rand() * tones.length)];
    g.fillRect(x + 2, r * step + 2, long - 4, step - 4);
    g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x + 2, r * step + 2, long - 4, 3);
  }
};

// ---- the gym ----
export const GYM_ART = {
  wallSize: 2,
  wall: brick('#59636f', '#39414b', ['#59636f', '#5e6975', '#545d69', '#616c78'], 4),
  floor(g) {
    const rand = dice(11);
    g.fillStyle = '#343b45'; g.fillRect(-6, -5, 12, 10);
    speckle(g, rand, 5200, -6, -5, 12, 10, .03, ['#4d5866', '#262c34', '#5fb6cf', '#59646f']);
    for (let x = -6; x <= 6; x++) strip(g, '#1f242b', .018, [[x, -5], [x, 5]]);
    for (let z = -5; z <= 5; z++) strip(g, '#1f242b', .018, [[-6, z], [6, z]]);
    // the running strip from the door to the desk
    g.fillStyle = '#1f6f86'; g.fillRect(-1.15, -2.75, 2.3, 7.6);
    speckle(g, rand, 2600, -1.15, -2.75, 2.3, 7.6, .022, ['#2b8aa5', '#185a6e', '#36a0bd']);
    for (const x of [-1.15, 1.15]) strip(g, '#d8f6ff', .05, [[x, -2.75], [x, 4.85]]);
    for (const x of [-.38, .38]) strip(g, 'rgba(216,246,255,.6)', .025, [[x, -2.1], [x, 4.85]]);
    for (let i = 0; i < 7; i++) strip(g, '#d8f6ff', .03, [[-1.15, 4.1 - i], [-.95, 4.1 - i]]);
    onFloor(g, 'NEON GYM', 0, 1.0, .5, '#eafcff', { max: 215 });
    onFloor(g, 'TRAIN HERE', 0, -2.42, .3, '#ffd166', { max: 205 });
    // the bag corner
    disc(g, 3.75, 1.6, 1.65, '#46303c', '#ff7a90', .06);
    disc(g, 3.75, 1.6, 1.1, null, 'rgba(255,122,144,.5)', .03);
  },
  art: {
    exit: EXIT,
    name: [1000, 200, neon('NEON GYM', '#7ce0ff', { size: .6, sub: 'OPEN DAY AND NIGHT  ·  ONE HOUR $20', subColor: '#ffd166' })],
    lift: [250, 380, poster('ONE MORE', 'YOU HAVE IT IN YOU', '#ffb347', '#ff6f59', '#fff6df', 'lift')],
    box: [250, 380, poster('KEEP UP', 'YOUR GUARD', '#4fc3d9', '#2a5fa8', '#f2fdff', 'guard')],
    rules: [250, 380, (g, w, h) => {
      sheet(g, w, h, '#15202b', '#0d141c');
      write(g, 'HOUSE RULES', w / 2, 34, 30, '#7ce0ff', { max: w - 30 });
      ['Wipe it down', 'Rack your weights', 'Bring water', 'Nobody lifts alone', 'Bo is always right'].forEach((t, i) => {
        disc(g, 28, 88 + i * 58, 13, '#ffd166'); write(g, String(i + 1), 28, 89 + i * 58, 17, '#15202b');
        write(g, t, 52, 89 + i * 58, 20, '#e6f2f8', { align: 'left', max: w - 66, weight: 650 });
      });
    }],
    timer: [250, 110, (g, w, h) => { g.fillStyle = '#0b0b0d'; g.fillRect(0, 0, w, h); write(g, '45:00', w / 2, h * .54, h * .72, '#ff5a4d', { glow: '#ff2a1a', font: '"Courier New", monospace' }); }],
    screen: [230, 150, (g, w, h) => {
      sheet(g, w, h, '#0c2434', '#0a1a26');
      strip(g, '#7ce0ff', 4, Array.from({ length: 24 }, (_, i) => [10 + i * 9.2, 92 - Math.sin(i * .55) * 22 - i * .9]));
      write(g, '12.0 km/h', w * .3, 24, 24, '#ffffff', { max: 120 }); write(g, '148', w * .8, 24, 26, '#ff8a8a'); write(g, '3.2 km   24 min', w / 2, 132, 20, '#ffd166');
    }],
    towel: [120, 110, (g, w, h) => { g.fillStyle = '#e9f4f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f93ad'; g.fillRect(0, 18, w, 10); g.fillRect(0, 82, w, 10); write(g, 'NG', w / 2, h / 2, 34, '#2f93ad'); }],
  },
};

// ---- The Pit ----
export const PIT_ART = {
  wallSize: 2.2,
  wall: brick('#5a4640', '#2b2321', ['#5a4640', '#64493f', '#523f3b', '#6a5147', '#4c3b38'], 9),
  floor(g) {
    const rand = dice(23);
    g.fillStyle = '#58534f'; g.fillRect(-6, -5, 12, 10);
    for (let i = 0; i < 46; i++) { g.globalAlpha = .08; disc(g, rand() * 12 - 6, rand() * 10 - 5, .3 + rand() * 1.1, rand() < .6 ? '#2c2a2a' : '#7d766f'); }
    g.globalAlpha = 1;
    speckle(g, rand, 4200, -6, -5, 12, 10, .022, ['#6c6660', '#46423f', '#78716a']);
    for (const x of [-3.9, 0, 3.9]) strip(g, '#383432', .03, [[x, -5], [x, 5]]);
    for (const z of [-2, 2.2]) strip(g, '#383432', .03, [[-6, z], [6, z]]);
    for (let i = 0; i < 4; i++) { // cracks
      let x = rand() * 10 - 5, z = rand() * 8 - 4; const points = [[x, z]];
      for (let k = 0; k < 7; k++) points.push([x += rand() * .5 - .2, z += rand() * .5 - .2]);
      strip(g, '#353130', .012, points);
    }
    // a worn yellow line keeps the crowd off the ring
    strip(g, 'rgba(232,184,84,.75)', .07, [[2.55, 4.7], [2.55, -1.9]]);
    onFloor(g, 'KEEP BEHIND THE LINE', 2.86, 1.3, .2, 'rgba(232,184,84,.8)', { turn: Math.PI / 2 });
    onFloor(g, 'SIGN IN', .0, -2.45, .3, 'rgba(238,226,205,.85)', { max: 160 });
  },
  art: {
    exit: EXIT,
    name: [1000, 210, neon('THE PIT', '#ff5a5a', { size: .66, back: '#120708', sub: 'THREE ROUNDS  ·  GLOVES STAY ON', subColor: '#ffd9a0' })],
    mat: [512, 512, (g, w, h) => {
      sheet(g, w, h, '#cfc4b2', '#c2b6a3');
      const rand = dice(5);
      for (let i = 0; i < 60; i++) { g.globalAlpha = .06; disc(g, rand() * w, rand() * h, 10 + rand() * 40, '#6b5f52'); }
      g.globalAlpha = 1;
      disc(g, w / 2, h / 2, 128, null, '#a23c3c', 12); disc(g, w / 2, h / 2, 108, null, '#a23c3c', 3);
      write(g, 'THE', w / 2, h / 2 - 48, 40, '#a23c3c'); write(g, 'PIT', w / 2, h / 2 + 18, 110, '#a23c3c');
      for (const [x, y, c] of [[0, 0, '#b04444'], [w, h, '#3f5f9e']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.lineTo(x ? x - 90 : 90, y); g.lineTo(x, y ? y - 90 : 90); g.fill(); }
    }],
    skirt: [740, 110, (g, w, h) => { sheet(g, w, h, '#3a1518', '#210c0e'); for (const x of [.17, .5, .83]) write(g, 'THE PIT', w * x, h * .54, 54, '#ff8a7a', { max: 200 }); for (const x of [.335, .665]) disc(g, w * x, h / 2, 9, '#ffd9a0'); g.fillStyle = '#ffd9a0'; g.fillRect(0, 4, w, 4); g.fillRect(0, h - 8, w, 4); }],
    card: [240, 390, (g, w, h) => {
      sheet(g, w, h, '#f0dfbd', '#dcc293');
      g.fillStyle = '#8c2a2a'; g.fillRect(0, 0, w, 76); write(g, 'TONIGHT', w / 2, 40, 46, '#fff2d8', { max: w - 24 });
      figure(g, w * .3, h * .6, 82, '#2a3f6e'); figure(g, w * .72, h * .6, 82, '#8c2a2a');
      write(g, 'YOU', w * .28, h * .7, 34, '#2a3f6e'); write(g, 'KNOX', w * .72, h * .7, 34, '#8c2a2a'); write(g, 'v', w / 2, h * .44, 34, '#40302a');
      write(g, '3 ROUNDS', w / 2, h * .82, 38, '#40302a', { max: w - 24 }); write(g, '$25 IN  ·  $60 WIN', w / 2, h * .92, 24, '#40302a', { max: w - 20 });
    }],
    board: print(330, 250, .78, (g, w, h) => {
      sheet(g, w, h, '#26332d', '#1d2823'); g.strokeStyle = '#7a5836'; g.lineWidth = 12; g.strokeRect(0, 0, w, h);
      const chalk = '#dfe8df';
      write(g, 'WINS THIS MONTH', w / 2, 38, 26, chalk, { max: w - 40, weight: 600 });
      [['Knox', 14], ['Marlow', 9], ['Tessa', 8], ['Odd Jon', 3]].forEach(([n, c], i) => { write(g, n, 34, 88 + i * 40, 26, chalk, { align: 'left', weight: 500 }); write(g, String(c), w - 36, 88 + i * 40, 26, '#ffd9a0', { align: 'right', weight: 600 }); });
    }),
    spray: print(330, 130, .78, (g, w, h) => { brick('#5a4640', '#2b2321', ['#5a4640', '#64493f', '#523f3b'], 3)(g, w, h * 3); write(g, 'STAY UP', w / 2, h * .52, 74, '#f2c14e', { max: w - 24, line: '#1c1514' }); }),
    crate: [150, 110, (g, w, h) => { g.fillStyle = '#8a6239'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#7d5732' : '#946a3f'; g.fillRect(0, i * h / 4 + 2, w, h / 4 - 4); } g.strokeStyle = '#5c3f24'; g.lineWidth = 12; g.strokeRect(4, 4, w - 8, h - 8); write(g, 'DOCK 9', w / 2, h / 2, 26, '#2c1d10', { max: w - 40 }); }],
  },
};

// ---- Meridian Bank ----
export const BANK_ART = {
  wallSize: 2.4,
  wall(g, w, h) {
    const rand = dice(31);
    g.fillStyle = '#b9c2bd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // veins
      let x = rand() * w, y = rand() * h; const points = [[x, y]];
      for (let k = 0; k < 6; k++) points.push([x += rand() * 60 - 18, y += rand() * 60 - 18]);
      g.globalAlpha = .28; strip(g, rand() < .5 ? '#8d9a95' : '#dfe6e2', 1 + rand() * 2.5, points);
    }
    g.globalAlpha = 1;
    for (const y of [0, h / 2]) strip(g, '#8b968f', 3, [[0, y], [w, y]]);
    for (const [x, y] of [[0, 0], [w / 2, h / 2]]) strip(g, '#8b968f', 3, [[x, y], [x, y + h / 2]]);
  },
  floor(g) {
    const rand = dice(17);
    for (let x = -6; x < 6; x += 1.2) for (let z = -4.8; z < 4.8; z += 1.2) {
      g.fillStyle = (Math.round(x / 1.2) + Math.round(z / 1.2)) % 2 ? '#2c4a44' : '#27423d'; g.fillRect(x, z, 1.2, 1.2);
    }
    for (let i = 0; i < 90; i++) {
      let x = rand() * 12 - 6, z = rand() * 10 - 5; const points = [[x, z]];
      for (let k = 0; k < 6; k++) points.push([x += rand() * .6 - .2, z += rand() * .5 - .2]);
      g.globalAlpha = .2; strip(g, rand() < .7 ? '#7fa79d' : '#152621', .008 + rand() * .012, points);
    }
    g.globalAlpha = 1;
    for (let x = -4.8; x <= 4.8; x += 1.2) strip(g, '#8f7748', .014, [[x, -5], [x, 5]]);
    for (let z = -3.6; z <= 3.6; z += 1.2) strip(g, '#8f7748', .014, [[-6, z], [6, z]]);
    g.strokeStyle = '#c9a45c'; g.lineWidth = .06; g.strokeRect(-5.2, -.1, 10.4, 4.3);
    disc(g, 0, 2.05, 1.3, '#d8d2c0', '#c9a45c', .07); disc(g, 0, 2.05, 1.05, '#24403a', '#c9a45c', .03);
    for (let i = 0; i < 8; i++) { // the compass of the bank
      g.save(); g.translate(0, 2.05); g.rotate(i * TAU / 8); g.fillStyle = i % 2 ? '#a88a4e' : '#e2c98f';
      g.beginPath(); g.moveTo(0, i % 2 ? -.62 : -.98); g.lineTo(.13, -.2); g.lineTo(-.13, -.2); g.fill(); g.restore();
    }
    disc(g, 0, 2.05, .2, '#24403a', '#e2c98f', .04);
  },
  art: {
    exit: EXIT,
    name: [1000, 170, (g, w, h) => { sheet(g, w, h, '#17302b', '#102420'); g.strokeStyle = '#d9b66a'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); write(g, 'MERIDIAN BANK', w / 2, h * .54, 96, '#f3d99a', { max: w - 80, font: 'Georgia, "Times New Roman", serif', weight: 700 }); }],
    teller: [360, 90, (g, w, h) => { sheet(g, w, h, '#17302b'); write(g, 'TELLER', w / 2, h * .54, 56, '#b9ffe6', { glow: '#4dffc0' }); }],
    access: [360, 90, (g, w, h) => { sheet(g, w, h, '#17302b'); write(g, 'ACCOUNTS', w / 2, h * .54, 56, '#b9ffe6', { max: w - 30, glow: '#4dffc0' }); }],
    reserve: [420, 80, (g, w, h) => { sheet(g, w, h, '#20180c'); write(g, 'RESERVE', w / 2, h * .54, 50, '#f3d99a', { font: 'Georgia, "Times New Roman", serif' }); }],
    screen: [250, 160, (g, w, h) => {
      sheet(g, w, h, '#062a24', '#041a17'); g.fillStyle = '#0f4a3f'; g.fillRect(0, 0, w, 30); write(g, 'MERIDIAN ACCESS', w / 2, 16, 18, '#d8fff2', { max: w - 20 });
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#0b3831' : '#0d4138'; g.fillRect(14, 42 + i * 24, w - 28, 18); g.fillStyle = '#58e6bd'; g.fillRect(20, 48 + i * 24, 40 + i * 32 % 90, 6); }
      write(g, 'READY', w / 2, 148, 18, '#58e6bd');
    }],
    rates: [250, 330, (g, w, h) => {
      sheet(g, w, h, '#0c1f1c', '#081513'); write(g, 'TODAY', w / 2, 34, 32, '#f3d99a');
      [['Savings', '1.8 %'], ['Bonds', '3.1 %'], ['Home', '4.2 %'], ['Gold', '+0.6 %'], ['Debt', 'pay here']].forEach(([a, b], i) => { write(g, a, 22, 92 + i * 48, 25, '#cfe8df', { align: 'left', weight: 600 }); write(g, b, w - 22, 92 + i * 48, 25, '#7dffd4', { align: 'right', weight: 700, max: 110 }); });
    }],
    view: [420, 330, (g, w, h) => { // a framed picture of the skyline
      sheet(g, w, h, '#16324f', '#e08a5c'); const rand = dice(8);
      disc(g, w * .68, h * .52, 38, '#ffd9a0');
      for (let i = 0; i < 15; i++) { const bw = 26 + rand() * 26, bh = 60 + rand() * 170, x = i * w / 14 - 14; g.fillStyle = i % 2 ? '#12243a' : '#1b3350'; g.fillRect(x, h - bh, bw, bh); g.fillStyle = 'rgba(255,221,150,.8)'; for (let k = 0; k < 14; k++) if (rand() < .6) g.fillRect(x + 4 + rand() * (bw - 10), h - bh + 8 + rand() * (bh - 14), 3, 4); }
    }],
    boxes: [512, 400, (g, w, h) => { // deposit boxes
      g.fillStyle = '#39423f'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const x = c * w / 8 + 3, y = r * h / 8 + 3, bw = w / 8 - 6, bh = h / 8 - 6;
        sheet2(g, x, y, bw, bh); disc(g, x + bw * .8, y + bh / 2, 4, '#20201c'); g.fillStyle = '#d9b66a'; g.fillRect(x + 7, y + bh / 2 - 5, 18, 10);
      }
    }],
  },
};
function sheet2(g, x, y, w, h) { const f = g.createLinearGradient(x, y, x, y + h); f.addColorStop(0, '#a5aeaa'); f.addColorStop(.5, '#7e8985'); f.addColorStop(1, '#69736f'); g.fillStyle = f; g.fillRect(x, y, w, h); }

// ---- the markets ----
const LABELS = [['RICE', '#f4ead2', '#b23a3a'], ['NOODLES', '#ffb03b', '#7a1f1f'], ['TEA', '#2f7d57', '#f3ffe9'], ['SOAP', '#7fc7e8', '#17405a'], ['OATS', '#d8b483', '#4b2c14'], ['BEANS', '#a63d40', '#fff0d6'], ['MINTS', '#b8f0dc', '#13614c'], ['CRISPS', '#f5d547', '#5a2a82']];
export const LABEL_NAMES = LABELS.map(([name]) => 'label ' + name);
export function marketArt({ name, accent, night }) {
  const tone = css(accent);
  return {
    wallSize: 1.6,
    wall(g, w, h) { // glazed tiles
      const rand = dice(6), n = 8, s = w / n;
      g.fillStyle = '#8f8b80'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const v = 212 + Math.floor(rand() * 16); g.fillStyle = `rgb(${v},${v - 5},${v - 20})`; g.fillRect(c * s + 1.5, r * s + 1.5, s - 3, s - 3); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(c * s + 5, r * s + 5, s * .35, 2); }
    },
    floor(g) {
      const rand = dice(41);
      for (let x = -6; x < 6; x += .6) for (let z = -4.8; z < 4.8; z += .6) { g.fillStyle = (Math.round(x / .6) + Math.round(z / .6)) % 2 ? '#a8a294' : (night ? '#54606a' : '#8a5a42'); g.fillRect(x, z, .6, .6); }
      speckle(g, rand, 3600, -6, -5, 12, 10, .02, ['rgba(255,255,255,.16)', 'rgba(0,0,0,.16)']);
      for (let x = -6; x < 6; x += .6) strip(g, 'rgba(0,0,0,.25)', .008, [[x, -5], [x, 5]]);
      for (let z = -4.8; z < 5; z += .6) strip(g, 'rgba(0,0,0,.25)', .008, [[-6, z], [6, z]]);
      g.fillStyle = '#2e2a28'; g.fillRect(-1.1, 3.35, 2.2, 1.35); onFloor(g, 'WELCOME', 0, 4.02, .32, tone, { max: 190 });
    },
    art: {
      exit: EXIT,
      name: [1000, 190, neon(name.toUpperCase(), tone, { size: .56, back: '#1a120c', sub: 'FRESH FOOD  ·  FIRST AID  ·  OPEN LATE', subColor: '#fff3dc' })],
      mural: [470, 330, (g, w, h) => {
        sheet(g, w, h, night ? '#1d3458' : '#ffcf74', night ? '#f59a63' : '#ff7e4a');
        g.save(); g.translate(w / 2, h * .66); g.fillStyle = 'rgba(255,255,255,.22)';
        for (let i = 0; i < 18; i++) { g.rotate(TAU / 18); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, -w * .07); g.lineTo(w, w * .07); g.fill(); }
        g.restore(); disc(g, w / 2, h * .66, 78, '#fff0b8');
        for (const [y, c] of [[.74, '#a8432f'], [.84, '#7c2c33'], [.93, '#4a1e35']]) { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 12; i++) g.lineTo(i * w / 12, h * y + Math.sin(i * 1.4 + y * 30) * 12); g.lineTo(w, h); g.fill(); }
        write(g, night ? 'UP BEFORE THE SUN' : 'RIPE BY SUNRISE', w / 2, 44, 38, '#ffffff', { max: w - 40, line: '#7c2c33' });
      }],
      fridge: [470, 330, (g, w, h) => {
        sheet(g, w, h, '#eaf6fb', '#c8dfe8'); const rand = dice(19), tones = ['#e8513f', '#3f9b55', '#f3b23c', '#3a7fc4', '#8a52b5', '#e9e2cf'];
        for (let r = 0; r < 4; r++) { const y = (r + 1) * h / 4 - 7; g.fillStyle = '#7e939c'; g.fillRect(0, y, w, 6); for (let i = 0; i < 24; i++) { const x = 6 + i * w / 24, tall = 44 + (Math.floor(i / 4) % 3) * 8; g.fillStyle = tones[(Math.floor(i / 4) + r * 2) % 6]; g.fillRect(x, y - tall * .74, 13, tall * .74); g.fillRect(x + 4, y - tall, 5, tall * .3); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x, y - tall * .5, 13, 9 + rand() * 3); } }
      }],
      offer: [230, 150, (g, w, h) => { g.fillStyle = '#c4362f'; g.fillRect(0, 0, w, h); write(g, 'RICE BOWL', w / 2, 38, 34, '#fff3dc', { max: w - 20 }); write(g, '$14', w / 2, 100, 70, '#ffe156'); }],
      aisle: [230, 80, (g, w, h) => { g.fillStyle = '#1d3a33'; g.fillRect(0, 0, w, h); write(g, 'PANTRY', w / 2, h * .54, 44, '#f3ffe9', { max: w - 20 }); }],
      ...Object.fromEntries(LABELS.map(([word, back, ink]) => ['label ' + word, [118, 118, (g, w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = ink; g.fillRect(0, 12, w, 5); g.fillRect(0, h - 17, w, 5); write(g, word, w / 2, h * .4, 30, ink, { max: w - 12 }); disc(g, w / 2, h * .7, 13, ink); }]])),
    },
  };
}
