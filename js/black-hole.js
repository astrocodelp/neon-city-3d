// Interstellar-style black hole renderer for the galaxy ending overlay.
// Canvas 2D keeps the scene self-contained: no extra assets, works on mobile WebViews,
// and pauses when the overlay closes.
const TAU = Math.PI * 2;

export function blackHoleLayout(width, height) {
  const portrait = height > width * 1.15;
  const radius = Math.max(24, Math.min(width * 0.28, height * (portrait ? 0.16 : 0.23)));
  const cx = width / 2;
  const cy = height * (portrait ? 0.31 : 0.34);
  const diskRx = Math.min(radius * 2.35, width * 0.45);
  const diskRy = diskRx * 0.26;
  const tilt = -0.16;
  return { width, height, portrait, cx, cy, radius, diskRx, diskRy, tilt };
}

function makeStars(width, height) {
  let seed = (0x9e3779b9 ^ Math.round(width * 13 + height * 7)) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = Math.max(120, Math.min(420, Math.round((width * height) / 4800)));
  return Array.from({ length: count }, () => {
    const tint = rand();
    return {
      x: rand() * width,
      y: rand() * height,
      r: 0.45 + rand() * 1.5,
      a: 0.25 + rand() * 0.75,
      phase: rand() * TAU,
      speed: 0.4 + rand() * 1.5,
      color: tint < 0.12 ? '160,210,255' : tint < 0.24 ? '255,190,240' : '255,255,255',
    };
  });
}

function drawBackground(ctx, width, height, layout) {
  const { cx, cy } = layout;
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.82);
  bg.addColorStop(0, '#17112f');
  bg.addColorStop(0.36, '#080818');
  bg.addColorStop(1, '#010108');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const nebulaA = ctx.createRadialGradient(width * 0.14, height * 0.2, 0, width * 0.14, height * 0.2, width * 0.46);
  nebulaA.addColorStop(0, 'rgba(72, 36, 128, 0.22)');
  nebulaA.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = nebulaA;
  ctx.fillRect(0, 0, width, height);
  const nebulaB = ctx.createRadialGradient(width * 0.86, height * 0.72, 0, width * 0.86, height * 0.72, width * 0.42);
  nebulaB.addColorStop(0, 'rgba(0, 92, 150, 0.16)');
  nebulaB.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = nebulaB;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawStars(ctx, stars, t, motion) {
  for (const star of stars) {
    const twinkle = motion ? 0.7 + 0.3 * Math.sin(t * star.speed + star.phase) : 0.85;
    ctx.fillStyle = `rgba(${star.color},${(star.a * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, TAU);
    ctx.fill();
  }
}

function drawOuterGlow(ctx, layout, t, motion) {
  const { cx, cy, radius: R, diskRx } = layout;
  const reach = diskRx * 1.22;
  const pulse = motion ? 0.92 + 0.08 * Math.sin(t * 0.7) : 1;
  const glow = ctx.createRadialGradient(cx, cy, R * 0.45, cx, cy, reach);
  glow.addColorStop(0, 'rgba(255, 170, 70, 0)');
  glow.addColorStop(0.42, `rgba(255, 132, 48, ${(0.14 * pulse).toFixed(3)})`);
  glow.addColorStop(0.68, 'rgba(255, 88, 28, 0.055)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, reach, 0, TAU);
  ctx.fill();
}

function drawHalo(ctx, layout, t, motion) {
  const { cx, cy, radius: R } = layout;
  const segments = 64;
  const rings = [
    { radius: R * 1.12, width: R * 0.038, alpha: 0.5 },
    { radius: R * 1.24, width: R * 0.03, alpha: 0.28 },
    { radius: R * 1.37, width: R * 0.022, alpha: 0.15 },
  ];
  for (let ringIndex = 0; ringIndex < rings.length; ringIndex++) {
    const ring = rings[ringIndex];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU;
      const a1 = a0 + (TAU / segments) * 1.15;
      const vertical = Math.abs(Math.sin(a0));
      const bright = 0.35 + 0.65 * Math.pow(vertical, 1.4);
      const shimmer = motion ? 0.86 + 0.14 * Math.sin(t * 0.7 + i * 0.6 + ringIndex) : 0.9;
      const alpha = ring.alpha * bright * shimmer;
      const green = Math.round(190 + 45 * bright);
      const blue = Math.round(100 + 70 * (1 - bright));
      ctx.strokeStyle = `rgba(255, ${green}, ${blue}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = ring.width * (0.7 + 0.5 * bright);
      ctx.beginPath();
      ctx.arc(cx, cy, ring.radius + Math.sin(a0 * 2 + t * 0.25) * R * 0.012, a0, a1);
      ctx.stroke();
    }
  }
}

function drawDisk(ctx, layout, t, motion) {
  const { radius: R, diskRx } = layout;
  const inner = Math.min(0.92, (R * 1.04) / diskRx);
  const grad = ctx.createRadialGradient(0, 0, inner * 0.9, 0, 0, 1.02);
  grad.addColorStop(0, 'rgba(255, 160, 70, 0)');
  grad.addColorStop(Math.min(0.98, inner), 'rgba(255, 210, 140, 0.36)');
  grad.addColorStop(Math.min(0.99, inner + 0.06), 'rgba(255, 150, 60, 0.5)');
  grad.addColorStop(0.62, 'rgba(255, 110, 40, 0.24)');
  grad.addColorStop(0.84, 'rgba(190, 60, 25, 0.1)');
  grad.addColorStop(1, 'rgba(80, 10, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1.02, 0, TAU);
  ctx.fill();

  const rings = 9;
  for (let ring = 0; ring < rings; ring++) {
    const f = ring / (rings - 1);
    const radius = inner + (1 - inner) * (0.05 + f * 0.93);
    const width = 0.012 + 0.022 * (1 - f);
    const segments = 16;
    const spin = motion ? t * (0.16 + f * 0.12) : 0.4;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * TAU + spin + ring * 0.23;
      const a1 = a0 + (TAU / segments) * (0.62 + 0.18 * Math.sin(i * 1.7 + ring));
      const wave = 0.5 + 0.5 * Math.sin(a0 * 2 + ring * 0.8 + (motion ? t * 0.6 : 0));
      const alpha = (0.07 + 0.2 * wave) * (1 - f * 0.45);
      const green = Math.round(175 + 65 * (1 - f));
      const blue = Math.round(80 + 110 * (1 - f) * wave);
      ctx.strokeStyle = `rgba(255, ${green}, ${blue}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(0, 0, radius, a0, a1);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = 'rgba(255, 244, 220, 0.5)';
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.arc(0, 0, inner * 1.03, 0, TAU);
  ctx.stroke();
}

function drawShadow(ctx, layout) {
  const { cx, cy, radius: R } = layout;
  const shadow = ctx.createRadialGradient(cx - R * 0.16, cy - R * 0.14, R * 0.1, cx, cy, R * 1.04);
  shadow.addColorStop(0, '#000');
  shadow.addColorStop(0.72, '#000');
  shadow.addColorStop(0.9, 'rgba(2, 1, 8, 0.98)');
  shadow.addColorStop(1, 'rgba(20, 10, 20, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.04, 0, TAU);
  ctx.fill();
}

function drawPhotonRing(ctx, layout, t, motion) {
  const { cx, cy, radius: R } = layout;
  const segments = 72;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * TAU;
    const a1 = a0 + (TAU / segments) * 1.08;
    const shimmer = motion ? 0.82 + 0.18 * Math.sin(t * 1.1 + i * 0.5) : 0.9;
    ctx.strokeStyle = `rgba(255, 226, 178, ${(0.55 * shimmer).toFixed(3)})`;
    ctx.lineWidth = R * 0.035;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.045, a0, a1);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.75)';
  ctx.lineWidth = Math.max(1.2, R * 0.012);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.045, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 150, 70, 0.28)';
  ctx.lineWidth = R * 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.075, 0, TAU);
  ctx.stroke();
}

function drawSparks(ctx, layout, t, motion) {
  const { cx, cy, radius: R, diskRx, diskRy, tilt } = layout;
  const inner = Math.min(0.92, (R * 1.08) / diskRx);
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  for (let i = 0; i < 18; i++) {
    const f = (i * 0.6180339887) % 1;
    const radius = inner + (1 - inner) * (0.1 + f * 0.82);
    const speed = 0.35 + (i % 5) * 0.06;
    const angle = (motion ? t * speed : 0) + i * 2.39996;
    const localX = Math.cos(angle) * radius * diskRx;
    const localY = Math.sin(angle) * radius * diskRy;
    const x = cx + localX * cos - localY * sin;
    const y = cy + localX * sin + localY * cos;
    const alpha = Math.max(0.1, 0.35 + 0.4 * Math.sin(angle * 3 + i));
    ctx.fillStyle = `rgba(255, 236, 200, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + (i % 3) * 0.4, 0, TAU);
    ctx.fill();
  }
}

export function createBlackHoleScene(canvas, { reducedMotion = false, root = globalThis } = {}) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) {
    return { start() {}, stop() {}, resize() {}, draw() {}, get running() { return false; }, get layout() { return null; } };
  }
  const motion = !reducedMotion;
  let width = 0, height = 0, dpr = 1, layout = null, stars = [];
  let running = false, raf = 0, last = 0, time = 0;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || 1280));
    const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || 800));
    dpr = Math.min(2, root.devicePixelRatio || 1);
    const pixelWidth = Math.round(w * dpr);
    const pixelHeight = Math.round(h * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    width = w;
    height = h;
    layout = blackHoleLayout(w, h);
    stars = makeStars(w, h);
  };

  const render = (t = 0) => {
    if (!layout) resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    drawBackground(ctx, width, height, layout);
    drawStars(ctx, stars, t, motion);

    const { cx, cy, radius: R, diskRx, diskRy, tilt } = layout;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawOuterGlow(ctx, layout, t, motion);
    drawHalo(ctx, layout, t, motion);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(diskRx, diskRy);
    drawDisk(ctx, layout, t, motion);
    ctx.restore();
    ctx.restore();

    drawShadow(ctx, layout);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawPhotonRing(ctx, layout, t, motion);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, cy, width, height - cy + diskRy * 2 + R);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(diskRx, diskRy);
    drawDisk(ctx, layout, t, motion);
    ctx.restore();
    drawSparks(ctx, layout, t, motion);
    ctx.restore();

    const vignette = ctx.createRadialGradient(cx, cy, Math.min(width, height) * 0.35, cx, cy, Math.max(width, height) * 0.78);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 8, 0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  };

  const tick = ts => {
    if (!running) return;
    raf = root.requestAnimationFrame(tick);
    if (ts - last < 32) return;
    const dt = last ? Math.min(0.08, (ts - last) / 1000) : 0;
    last = ts;
    time += dt;
    render(time);
  };

  const onResize = () => {
    if (!running) return;
    resize();
    render(time);
  };
  root.addEventListener?.('resize', onResize);

  const start = () => {
    if (running) return;
    running = true;
    resize();
    if (!motion) {
      render(0);
      return;
    }
    last = 0;
    time = 0;
    raf = root.requestAnimationFrame(tick);
  };

  const stop = () => {
    running = false;
    if (raf) root.cancelAnimationFrame?.(raf);
    raf = 0;
  };

  return {
    start,
    stop,
    resize,
    draw: render,
    get running() { return running; },
    get layout() { return layout; },
  };
}
