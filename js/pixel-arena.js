const SHIP_Y = 245;
const MIN_X = 25;
const MAX_X = 487;

const overlaps = (a, b, reach) => Math.abs(a.x - b.x) < reach && Math.abs(a.y - b.y) < reach;

export function createPixelArena(random = Math.random, shields = 3) {
  const run = {
    ship: {x: 256, y: SHIP_Y}, drops: [{x: 256, y: 78, kind: 'core', dx: 0}],
    shots: [], elapsed: 0, score: 0, shields, wave: 1, flash: 0,
  };
  let nextDrop = .55, cooldown = 0, spawnCount = 0;

  function tick(dt, {left = false, right = false, fire = false} = {}) {
    if (!run.shields || dt <= 0) return;
    dt = Math.min(dt, .1);
    run.elapsed += dt;
    run.wave = 1 + Math.floor(run.elapsed / 14);
    run.flash = Math.max(0, run.flash - dt);
    cooldown -= dt;
    const steer = Number(right) - Number(left);
    run.ship.x = Math.max(MIN_X, Math.min(MAX_X, run.ship.x + steer * 248 * dt));
    if (fire && cooldown <= 0) {
      run.shots.push({x: run.ship.x, y: SHIP_Y - 13});
      cooldown = .24;
    }
    for (const shot of run.shots) shot.y -= 310 * dt;
    run.shots = run.shots.filter(shot => shot.y >= 65);

    nextDrop -= dt;
    if (nextDrop <= 0) {
      const core = ++spawnCount % 4 === 0;
      run.drops.push({
        x: 36 + random() * 440, y: 62, kind: core ? 'core' : 'drone',
        dx: (random() - .5) * (core ? 42 : 83),
      });
      nextDrop = Math.max(.27, .82 - run.wave * .078);
    }
    const fall = Math.min(166, 56 + run.wave * 13);
    for (const drop of run.drops) {
      drop.y += dt * (drop.kind === 'core' ? fall * .82 : fall);
      drop.x += drop.dx * dt;
      if (drop.x < MIN_X || drop.x > MAX_X) {
        drop.x = Math.max(MIN_X, Math.min(MAX_X, drop.x));
        drop.dx *= -1;
      }
      if (drop.kind === 'drone') {
        const shot = run.shots.find(beam => !beam.used && overlaps(beam, drop, 16));
        if (shot) {
          shot.used = drop.used = true;
          run.score += 25;
          continue;
        }
      }
      if (!overlaps(run.ship, drop, 21)) continue;
      drop.used = true;
      if (drop.kind === 'core') run.score += 50;
      else if (run.flash <= 0 && run.shields > 0) {
        run.shields--;
        run.flash = .95;
      }
    }
    run.shots = run.shots.filter(shot => !shot.used);
    run.drops = run.drops.filter(drop => !drop.used && drop.y < 291);
  }
  return {run, tick};
}

export function drawPixelArena(ctx, now, game) {
  const {run, best, paused} = game;
  ctx.fillStyle = '#160f2b';
  ctx.fillRect(0, 42, 512, 246);
  ctx.fillStyle = '#504066';
  for (let i = 0; i < 30; i++) {
    ctx.fillRect((i * 67) % 512, 66 + (i * 43 + now / 43) % 204, 2, 2);
  }
  ctx.strokeStyle = '#4e376c';
  ctx.lineWidth = 1;
  ctx.strokeRect(14, 64, 484, 204);
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#94faea';
  ctx.textAlign = 'left';
  ctx.fillText('SCORE ' + run.score, 17, 58);
  ctx.textAlign = 'center';
  ctx.fillText('WAVE ' + run.wave, 256, 58);
  ctx.textAlign = 'right';
  ctx.fillText('SHIELDS ' + run.shields, 494, 58);
  ctx.textAlign = 'left';

  for (const drop of run.drops) {
    ctx.save();
    ctx.translate(drop.x, drop.y);
    if (drop.kind === 'core') {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#75f2ca';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = '#d3fff3';
      ctx.fillRect(-3, -3, 6, 6);
    } else {
      ctx.fillStyle = '#fe6e94';
      ctx.fillRect(-14, -6, 28, 12);
      ctx.fillRect(-8, -10, 16, 20);
      ctx.fillStyle = '#291633';
      ctx.fillRect(-5, -3, 10, 6);
    }
    ctx.restore();
  }
  ctx.fillStyle = '#faf08e';
  for (const shot of run.shots) ctx.fillRect(shot.x - 2, shot.y - 5, 4, 10);
  ctx.fillStyle = run.flash > 0 && Math.floor(run.flash * 15) % 2 ? '#fd8da8' : '#b9adff';
  ctx.beginPath();
  ctx.moveTo(run.ship.x, SHIP_Y - 13);
  ctx.lineTo(run.ship.x + 16, SHIP_Y + 10);
  ctx.lineTo(run.ship.x, SHIP_Y + 5);
  ctx.lineTo(run.ship.x - 16, SHIP_Y + 10);
  ctx.closePath();
  ctx.fill();

  if (!run.shields || paused) {
    ctx.fillStyle = '#130e23e8';
    ctx.fillRect(126, 104, 260, 93);
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#f9e3ff';
    ctx.fillText(paused && run.shields ? 'PAUSED' : 'RUN OVER', 256, 142);
    ctx.font = 'bold 15px monospace';
    ctx.fillText('BEST ' + best + (run.shields ? '' : '  ·  G TO RETRY'), 256, 174);
    ctx.textAlign = 'left';
  }
}
