import * as THREE from './three.module.js';

import { drawPixelArena } from './pixel-arena.js';
import { TV_CHANNELS } from './tv-channels.js';

function drawDrive(ctx, now) {
  const horizon = 129;
  const dusk = ctx.createLinearGradient(0, 42, 0, horizon);
  dusk.addColorStop(0, '#241043');
  dusk.addColorStop(1, '#cc5680');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 42, 512, horizon - 42);
  ctx.fillStyle = '#ffad86';
  ctx.beginPath();
  ctx.arc(258, 102, 38, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#161932';
  ctx.fillRect(0, horizon, 512, 159);
  const drift = Math.sin(now / 2400) * 34;
  ctx.fillStyle = '#292346';
  ctx.beginPath();
  ctx.moveTo(247 + drift, horizon);
  ctx.lineTo(273 + drift, horizon);
  ctx.lineTo(487, 288);
  ctx.lineTo(42, 288);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const depth = ((i / 9 + now / 1600) % 1) ** 2;
    const y = horizon + depth * 153;
    const mid = 260 + drift * (1 - depth);
    ctx.fillStyle = '#ffeaa5';
    ctx.fillRect(mid - 2.5 * depth, y, 3 + 3 * depth, 2 + 13 * depth);
    ctx.fillStyle = '#75f3f8';
    const edge = 13 + depth * 196;
    ctx.fillRect(mid - edge, y, 7 * depth + 1, 4 * depth + 1);
    ctx.fillStyle = '#ff719d';
    ctx.fillRect(mid + edge, y, 7 * depth + 1, 4 * depth + 1);
  }
}

function drawArcade(ctx, now) {
  ctx.fillStyle = '#140f2d';
  ctx.fillRect(0, 42, 512, 246);
  ctx.fillStyle = '#a488d3';
  for (let i = 0; i < 42; i++) ctx.fillRect((i * 67) % 512, 45 + (i * 43 + now / 29) % 229, 2, 2);
  ctx.fillStyle = '#65edf0';
  for (let i = 0; i < 15; i++) {
    const x = 116 + i % 5 * 63 + Math.sin(now / 640) * 29;
    const y = 81 + Math.floor(i / 5) * 32;
    ctx.fillRect(x, y, 27, 11);
    ctx.fillRect(x + 4, y - 5, 19, 21);
    ctx.clearRect(x + 7, y + 4, 4, 4);
    ctx.clearRect(x + 17, y + 4, 4, 4);
  }
  const ship = 255 + Math.sin(now / 530) * 137;
  ctx.fillStyle = '#ff9a8d';
  ctx.fillRect(ship - 14, 224, 28, 8);
  ctx.fillRect(ship - 4, 216, 8, 8);
  ctx.fillStyle = '#f2e892';
  ctx.fillRect(ship - 1, 204 - (now / 4 % 130), 3, 12);
  ctx.font = 'bold 15px monospace';
  ctx.fillText('DEMO MODE', 24, 267);
}

function drawTraffic(ctx, cars, time) {
  ctx.fillStyle = '#122a35';
  ctx.fillRect(0, 42, 512, 246);
  ctx.strokeStyle = '#436578';
  ctx.lineWidth = 4;
  for (const lane of [-84, -28, 28, 84]) {
    ctx.beginPath();
    ctx.moveTo(255 + lane, 54);
    ctx.lineTo(255 + lane, 270);
    ctx.moveTo(143, 161 + lane);
    ctx.lineTo(367, 161 + lane);
    ctx.stroke();
  }
  ctx.fillStyle = '#6ff1c0';
  for (const car of cars) {
    if (Math.abs(car.x) <= 112 && Math.abs(car.z) <= 110) ctx.fillRect(254 + car.x, 160 + car.z, 3, 3);
  }
  ctx.font = 'bold 16px system-ui';
  ctx.fillText('CITY GRID', 21, 82);
  ctx.font = '13px system-ui';
  ctx.fillText(cars.length + ' vehicles', 21, 105);
  ctx.fillText(time, 21, 271);
}

export function createApartmentBroadcast(channel) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastFrame = -Infinity;

  function draw(now, headline, time, cars, arcade) {
    if (now - lastFrame < (arcade ? 1000 / 30 : 125)) return;
    lastFrame = now;
    if (channel) {
      if (channel === 1) drawDrive(ctx, now);
      if (channel === 2 && !arcade) drawArcade(ctx, now);
      if (channel === 2 && arcade) drawPixelArena(ctx, now, arcade);
      if (channel === 3) drawTraffic(ctx, cars, time);
      ctx.fillStyle = '#10223e';
      ctx.fillRect(0, 0, 512, 43);
      ctx.fillStyle = '#85e8f3';
      ctx.font = 'bold 21px system-ui';
      ctx.fillText('CH ' + (channel + 1) + ' · ' + TV_CHANNELS[channel].toUpperCase(), 19, 29);
      texture.needsUpdate = true;
      return;
    }
    const sky = ctx.createLinearGradient(0, 0, 512, 210);
    sky.addColorStop(0, '#101e4a');
    sky.addColorStop(1, '#583165');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 288);

    for (let i = 0; i < 18; i++) {
      const height = 52 + (i * 37 % 112);
      const x = i * 29 - 7;
      ctx.fillStyle = i % 3 === 0 ? '#152447' : '#111939';
      ctx.fillRect(x, 208 - height, 23, height);
      for (let row = 1; row * 13 < height - 10; row++) {
        ctx.fillStyle = (row + i) % 3 === 0 ? '#6ce1eb' : '#6b486f';
        ctx.fillRect(x + 6, 208 - height + row * 13, 3, 6);
        if (row % 2 === 0) ctx.fillRect(x + 14, 208 - height + row * 13, 3, 6);
      }
    }

    ctx.fillStyle = '#10223e';
    ctx.fillRect(0, 0, 512, 48);
    ctx.fillStyle = '#85e8f3';
    ctx.font = 'bold 23px system-ui';
    ctx.fillText('NEON CITY WIRE', 23, 32);
    ctx.fillStyle = '#f28d96';
    ctx.beginPath();
    ctx.arc(469, 23, 5 + Math.sin(now / 440), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f1e36';
    ctx.fillRect(0, 187, 512, 101);
    ctx.fillStyle = '#82eaf1';
    ctx.fillRect(22, 202, 3, 56);
    ctx.fillStyle = '#eff8ff';
    ctx.font = 'bold 25px system-ui';
    let line = '', y = 225;
    for (const word of headline.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > 446) {
        ctx.fillText(line, 34, y, 446);
        line = word;
        y += 28;
        if (y > 257) break;
      } else line = next;
    }
    if (line && y <= 257) ctx.fillText(line, 34, y, 446);
    ctx.fillStyle = '#9ec7e5';
    ctx.font = '13px system-ui';
    ctx.fillText(time, 34, 277);
    texture.needsUpdate = true;
  }

  return {texture, draw};
}
