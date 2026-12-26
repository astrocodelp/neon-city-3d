// The phone's pictures, drawn by code: line icons and portrait busts. Built with
// createElementNS so nothing needs inline style or innerHTML (CSP).
const NS = 'http://www.w3.org/2000/svg';

export const ICONS = {
  gps: 'M12 21s6.5-5.7 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.3 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  messages: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.2a2.5 2.5 0 0 1-2-2.4zM8.5 10h.01M12 10h.01M15.5 10h.01',
  feed: 'M7 21V8.5a4.5 4.5 0 0 1 9 0V9M12.5 9h7l-1.5 2.5h-4zM14.5 15l-1 3M17.5 15l1 3M4 21h7',
  journal: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 0 7.5 21H19M9 7.5h6M9 11h4',
  secrets: 'M8.5 15.5a4.5 4.5 0 1 1 4.2-6.2H21v3.4h-2.5V16H15v-3.3h-2.3a4.5 4.5 0 0 1-4.2 2.8zM8 11h.01',
  contacts: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c.4-3.6 2.8-5.5 6-5.5s5.6 1.9 6 5.5M16 5a3.3 3.3 0 0 1 0 6.3M18 15c1.8.8 2.8 2.5 3 5',
  properties: 'M4 20V9.5L12 4l8 5.5V20M9 20v-6h6v6M2.5 20h19',
  crew: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19c.3-3.4 2.4-5 5.5-5s5.2 1.6 5.5 5M15.5 14c3.4-.2 5.7 1.5 6 5',
  profile: 'M5 8.5h14l1 11.5H4zM8.5 11V7a3.5 3.5 0 0 1 7 0v4',
  progress: 'M12 3.5l2.5 5.3 5.8.7-4.3 4 1.2 5.8L12 16.4l-5.2 2.9L8 13.5l-4.3-4 5.8-.7z',
  camera: 'M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 16a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM9 19.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  back: 'M14.5 5l-7 7 7 7',
  home: 'M12 18.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z',
  close: 'M5 9l7 7 7-7',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  send: 'M12 19V5M5.5 11.5L12 5l6.5 6.5',
  plus: 'M12 5v14M5 12h14',
  reply: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.2a2.5 2.5 0 0 1-2-2.3z',
  warn: 'M12 4l9 16H3zM12 10v4.5M12 17.2h.01',
};

// Busts: back, rim light, skin, hair behind, hair in front, and the hair's colour where it is not black.
// The fixers match the bodies they have in the city (NPCS in js/game.js).
export const FACES = {
  mara: ['#5a1238', '#ff4f9a', '#e9b79a', 'M14 30c-3-17 6-22 18-22s21 5 18 22c-1 8 2 12 4 18H10c2-6 5-10 4-18z', 'M18 27c1-11 7-14 14-14s14 4 14 13c-6-1-11-4-14-8-3 4-8 8-14 9z', '#b98a3c'],
  patch: ['#4a2412', '#ff9a62', '#dcae8d', '', 'M17 24c0-10 6-15 15-15s15 5 15 15l3 1c-10-4-26-4-36 0z', '#b08a44'],
  dex: ['#0f3a4a', '#4fd8ff', '#e0b290', '', 'M16 26c-2-6 2-16 9-16 3-3 10-2 13 1 6 0 9 8 9 15l-4-5c-8 1-16-2-20 0z', '#b23a74'],
  victor: ['#12324f', '#8fb8ff', '#9c6a4a', '', 'M18 24c-1-9 5-14 14-14s15 5 14 14l-3-7c-6 1-15 1-22 0z', '#b9bfcc'],
  luna: ['#3a1d5c', '#c79bff', '#b9805e', 'M12 34c-4-16 5-26 20-26s24 10 20 26c4 6 0 14-4 14H16c-4 0-8-8-4-14z', 'M17 28c0-11 7-15 15-15s15 4 15 15c-4-5-7-8-9-9-6 5-14 5-21 9z', '#4a2a1c'],
  rook: ['#1d3a2b', '#5fe3a1', '#dcae8d', '', 'M17 27c-3-11 5-18 15-18s18 6 15 18c-1-5-3-8-5-9-6 2-14 2-20 0-2 1-4 4-5 9z'],
  rin: ['#4a3a10', '#ffd65a', '#e0b290', 'M16 34c-3-18 4-26 16-26s19 8 16 26l-3 6H19z', 'M18 26c0-12 7-14 14-14s14 2 14 14c-9-6-19-6-28 0z'],
  ada: ['#3d1420', '#ff7a7a', '#8d5f43', 'M20 16c2-10 22-10 24 0 4 2 4 8 2 10H18c-2-2-2-8 2-10z', 'M18 27c0-12 6-15 14-15s14 4 14 14c-7-2-9-6-11-9-4 6-10 9-17 10z'],
  you: ['#38224f', '#ffd65a', '#cfa183', 'M13 32c-2-16 6-23 19-23s21 7 19 23l3 18H10z', 'M18 26c0-9 6-13 14-13s14 4 14 13c-9-4-19-4-28 0z'],
};

const make = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

// A key of ICONS, or a path string of the caller's own.
export function icon(id) {
  const svg = make('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', class: 'phone-icon' });
  svg.append(make('path', { d: ICONS[id] ?? id }));
  return svg;
}

// Senders that are not a person show a sign instead of a face: [back, rim, path].
const SIGNS = {
  precinct: ['#12233f', '#6ea8ff', 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z'],
  credit: ['#0f3330', '#4fe0c0', 'M4 10l8-5 8 5M6 11v7M10 11v7M14 11v7M18 11v7M4 20h16'],
  unknown: ['#26262f', '#9aa7c5', 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18v.5'],
  // Kerbglow's residents and the news account.
  tram: ['#0d4a5c', '#4fd8ff', 'M7 5h10v11H7zM7 11h10M9 19l-1.5 2M15 19l1.5 2M9.5 14h.01M14.5 14h.01M10 5l2-2 2 2'],
  bowl: ['#6a3512', '#ff9a62', 'M4 11h16a8 8 0 0 1-16 0zM9 8c0-2 1.5-2 1.5-4M13.5 8c0-2 1.5-2 1.5-4M9 20h6'],
  cat: ['#46246b', '#a98bff', 'M6 20v-9L5 5l4 3h6l4-3-1 6v9zM9.5 12.5h.01M14.5 12.5h.01M12 15v1'],
  pen: ['#5c1a3a', '#ff4f9a', 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3'],
  moon: ['#1f3a2e', '#5fe3a1', 'M15 4a8 8 0 1 0 5 12 7 7 0 0 1-5-12z'],
  pin: ['#4a3a10', '#ffd65a', 'M12 21s6-5.2 6-10a6 6 0 0 0-12 0c0 4.8 6 10 6 10zM10 11h4'],
  citywire: ['#1d3d7a', '#8fb8ff', 'M4 12h3l2-6 4 12 2-6h5'],
};

// Every copy gets its own gradient id: two faces sharing one lose it when the first is hidden.
let uid = 0;
export function face(id) {
  const wrap = document.createElement('span');
  wrap.className = 'phone-face';
  wrap.setAttribute('aria-hidden', 'true');
  const sign = SIGNS[id];
  const [back, rim, skin, hair, front, tint = '#0b0d18'] = sign ?? FACES[id] ?? FACES.you;
  const gradient = 'phone-face-' + (uid++);
  const svg = make('svg', { viewBox: '0 0 64 64', focusable: 'false' });
  const defs = make('defs');
  const light = make('radialGradient', { id: gradient, cx: '.3', cy: '.2', r: '1' });
  light.append(make('stop', { offset: '0', 'stop-color': rim, 'stop-opacity': '.75' }),
    make('stop', { offset: '.6', 'stop-color': back }), make('stop', { offset: '1', 'stop-color': '#0a0d18' }));
  defs.append(light);
  svg.append(defs, make('rect', { width: '64', height: '64', fill: `url(#${gradient})` }));
  if (sign) {
    // The third value of a sign is its drawing.
    svg.append(make('path', { d: skin, transform: 'translate(13 13) scale(1.6)', fill: 'none', stroke: '#eef2ff', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    wrap.append(svg);
    return wrap;
  }
  if (hair) svg.append(make('path', { d: hair, fill: tint }));
  svg.append(
    make('path', { d: 'M27 38h10v9H27z', fill: skin }),
    make('path', { d: 'M27 38h10v9H27z', fill: '#000', 'fill-opacity': '.3' }),
    make('ellipse', { cx: '32', cy: '29', rx: '11.5', ry: '14', fill: skin }),
    make('path', { d: 'M32 15c6.5 0 11.5 6 11.5 14S38.5 43 32 43c5-3 7-8 7-14s-2-11-7-14z', fill: '#000', 'fill-opacity': '.45' }),
    make('path', { d: 'M8 66c1-13 9-20 19-21 3 3 7 3 10 0 10 1 18 8 19 21z', fill: '#0b0f1d', stroke: rim, 'stroke-width': '1.6' }),
    make('path', { d: front, fill: tint, stroke: rim, 'stroke-width': '1', 'stroke-opacity': '.8' }));
  wrap.append(svg);
  return wrap;
}
