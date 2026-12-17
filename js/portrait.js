export function drawPortrait(canvas, {hair, beard}) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(canvas.width / 256, canvas.height / 256);
  const backdrop = ctx.createLinearGradient(0, 0, 256, 256);
  backdrop.addColorStop(0, '#25304f');
  backdrop.addColorStop(1, '#531f47');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 256, 256);

  function ellipse(x, y, rx, ry, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ellipse(128, 259, 93, 56, '#172131');
  ellipse(128, 205, 23, 35, '#ac715b');
  ellipse(77, 141, 11, 15, '#ba8067');
  ellipse(179, 141, 11, 15, '#ba8067');
  ellipse(128, 125, 53, 74, '#d7a287');

  if (hair === 'sweep') {
    ctx.fillStyle = '#a85435';
    ctx.beginPath();
    ctx.moveTo(72, 125);
    ctx.quadraticCurveTo(56, 32, 154, 49);
    ctx.quadraticCurveTo(205, 45, 179, 129);
    ctx.quadraticCurveTo(158, 108, 156, 83);
    ctx.quadraticCurveTo(111, 122, 72, 125);
    ctx.fill();
    ellipse(130, 66, 31, 10, '#c3744f');
  } else if (hair === 'curls') {
    for (const [x, y, r] of [[82,88,25], [102,62,26], [124,58,25], [148,62,23], [171,80,26], [168,101,20], [137,88,21], [102,89,24]]) {
      ellipse(x, y, r, r, '#241d30');
      ellipse(x - 4, y - 6, r * .63, r * .55, '#352844');
    }
  } else if (hair === 'braids') {
    ellipse(129, 76, 54, 37, '#24213e');
    for (let i = 0; i < 5; i++) {
      ellipse(84 + i * 8, 122 - i * 10, 5, 39, '#393465');
      ellipse(173 - i * 8, 122 - i * 10, 5, 39, '#38315a');
    }
  } else {
    ctx.fillStyle = '#282431';
    ctx.beginPath();
    ctx.moveTo(74, 116);
    ctx.quadraticCurveTo(66, 44, 127, 46);
    ctx.quadraticCurveTo(188, 42, 182, 114);
    ctx.lineTo(167, 87);
    ctx.quadraticCurveTo(122, 99, 88, 85);
    ctx.closePath();
    ctx.fill();
  }

  for (const x of [102, 155]) {
    ellipse(x, 129, 8, 2, '#62483e');
    ellipse(x, 138, 4.5, 3.5, '#252a33');
  }
  ctx.strokeStyle = '#ad705d';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(129, 143);
  ctx.lineTo(123, 158);
  ctx.lineTo(133, 158);
  ctx.stroke();

  if (beard === 'beard' || beard === 'stubble') {
    ctx.fillStyle = beard === 'beard' ? '#342b34' : '#826760b3';
    ctx.beginPath();
    ctx.moveTo(79, 147);
    ctx.quadraticCurveTo(98, 172, 112, 164);
    ctx.quadraticCurveTo(128, 156, 145, 165);
    ctx.quadraticCurveTo(160, 170, 177, 146);
    ctx.quadraticCurveTo(168, beard === 'beard' ? 224 : 206, 127, beard === 'beard' ? 212 : 198);
    ctx.quadraticCurveTo(92, 197, 79, 147);
    ctx.fill();
  } else if (beard === 'goatee') {
    ellipse(128, 184, 16, 15, '#342b34');
    ellipse(128, 165, 15, 4, '#342b34');
  }
  ellipse(128, 174, 11, 2, '#7a4a46');
  ctx.restore();
}
