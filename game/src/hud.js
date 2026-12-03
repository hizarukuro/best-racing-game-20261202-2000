// hud.js — everything drawn over the world: the fixed HUD anatomy (lap and
// time top left, position top right, speed bottom right, the track minimap
// bottom left), the centre banners, and the title, countdown and results
// screens. Every element maps to a system the game really runs.

import { SAMPLES, TOTAL_LAPS } from './track.js';

export function formatTime(sec) {
  if (!isFinite(sec) || sec <= 0) return '0:00.0';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(10, 10, 26, 0.74)';
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function label(ctx, x, y, text, size, color = '#ffe9b0', align = 'left', bold = true) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Minimap geometry, fitted from the centreline once.
const MAP = (() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of SAMPLES) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, w: maxX - minX, h: maxY - minY };
})();

function drawMinimap(ctx, x, y, w, h, racers, player) {
  panel(ctx, x, y, w, h);
  const pad = 12;
  const scale = Math.min((w - pad * 2) / MAP.w, (h - pad * 2 - 14) / MAP.h);
  const ox = x + (w - MAP.w * scale) / 2;
  const oy = y + 16 + (h - 16 - MAP.h * scale) / 2;
  label(ctx, x + pad, y + 15, 'LANTERN CIRCUIT', 10, '#ffd166');
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 241, 222, 0.75)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES.length; i += 4) {
    const p = SAMPLES[i % SAMPLES.length];
    const px = ox + (p.x - MAP.minX) * scale;
    const py = oy + (p.y - MAP.minY) * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  for (const r of racers) {
    const px = ox + (r.x - MAP.minX) * scale;
    const py = oy + (r.y - MAP.minY) * scale;
    ctx.fillStyle = r.color;
    ctx.strokeStyle = '#0a0a1a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, r === player ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (r === player) {
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 7.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawHUD(ctx, W, H, g) {
  const player = g.player;
  // Top left: lap and clocks.
  panel(ctx, 16, 16, 196, 86);
  label(ctx, 30, 52, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, '#ffffff');
  label(ctx, 30, 78, `TIME ${formatTime(g.time)}`, 15, '#ffe9b0');
  label(ctx, 198, 78, `BEST ${formatTime(player.bestLap)}`, 15, '#9be7c4', 'right');
  // Top right: race position and the gap to the tuk-tuk ahead.
  panel(ctx, W - 212, 16, 196, 86);
  label(ctx, W - 30, 52, `POS ${g.playerPos}/${racers(g).length}`, 30, '#ffffff', 'right');
  const ahead = g.standings[g.playerPos - 2];
  if (ahead && !player.finished) {
    const gap = ((ahead.progress - player.progress) / Math.max(60, player.speed)) || 0;
    label(ctx, W - 30, 78, `GAP +${gap.toFixed(1)}s`, 16, '#ffb3c6', 'right');
  } else {
    label(ctx, W - 30, 78, player.finished ? 'FINISHED' : 'IN THE LEAD', 16, '#9be7c4', 'right');
  }
  // Bottom right: speed, the number big enough to read at a glance.
  panel(ctx, W - 212, H - 118, 196, 102);
  label(ctx, W - 30, H - 62, `${player.speedKmh}`, 54, '#ffffff', 'right');
  label(ctx, W - 196, H - 30, 'km/h', 15, '#ffd166');
  const frac = Math.min(1, player.speed / 430);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(W - 196, H - 52, 164, 8);
  ctx.fillStyle = player.sliding > 0.4 ? '#ef476f' : '#ffb703';
  ctx.fillRect(W - 196, H - 52, 164 * frac, 8);
  ctx.restore();
  // State tags sit at the panel's top left, clear of the big number.
  if (player.sliding > 0.4) label(ctx, W - 196, H - 88, 'DRIFT!', 15, '#ef476f');
  else if (player.offRoad > 0) label(ctx, W - 196, H - 88, 'OFF ROAD', 15, '#ff9f1c');
  // Bottom left: the circuit minimap with every racer on it.
  drawMinimap(ctx, 16, H - 168, 208, 152, g.racers, player);
  // Centre banner: lap calls, warnings, the finish.
  if (g.banner && g.time < g.banner.until) {
    const remain = g.banner.until - g.time;
    const alpha = Math.min(1, remain * 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    label(ctx, W / 2, 128, g.banner.title, 44, '#ffffff', 'center');
    if (g.banner.sub) label(ctx, W / 2, 158, g.banner.sub, 19, '#ffd166', 'center');
    ctx.restore();
  }
}

function racers(g) { return g.racers; }

export function drawTitle(ctx, W, H, t) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 6, 20, 0.45)';
  ctx.fillRect(0, 0, W, H);
  label(ctx, W / 2, H * 0.30, 'LANTERN GP', 92, '#ffd166', 'center');
  label(ctx, W / 2, H * 0.30 + 44, 'TUK-TUK NIGHT MARKET GRAND PRIX', 26, '#f4f1de', 'center');
  label(ctx, W / 2, H * 0.30 + 84, 'Three laps of the lantern-lit market circuit · six tuk-tuks · one festival gate', 18, '#ffb3c6', 'center');
  panel(ctx, W / 2 - 265, H * 0.58, 530, 108);
  label(ctx, W / 2, H * 0.58 + 36, '↑ / W  accelerate      ↓ / S  brake & reverse', 18, '#ffffff', 'center', false);
  label(ctx, W / 2, H * 0.58 + 64, '← → / A D  steer      SPACE  drift the corners', 18, '#ffffff', 'center', false);
  label(ctx, W / 2, H * 0.58 + 92, 'Brake early for the hairpin — the stalls bite.', 16, '#ffd166', 'center', false);
  const pulse = 0.65 + Math.sin(t * 4) * 0.35;
  ctx.globalAlpha = pulse;
  label(ctx, W / 2, H * 0.82, 'PRESS ENTER OR CLICK TO RACE', 24, '#ffffff', 'center');
  ctx.restore();
}

export function drawCountdown(ctx, W, H, stage, t) {
  // Three lanterns over the gate: they light one by one, then all green.
  const colors = ['#3a0d18', '#3a0d18', '#3a0d18'];
  for (let i = 0; i < stage && i < 3; i++) colors[i] = '#ef476f';
  if (stage >= 4) colors[0] = colors[1] = colors[2] = '#06d6a0';
  ctx.save();
  panel(ctx, W / 2 - 110, 24, 220, 84);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = colors[i];
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2 - 62 + i * 62, 66, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  if (stage >= 1 && stage <= 3) {
    label(ctx, W / 2, H * 0.44, `${4 - stage}`, 120, '#ffffff', 'center');
  } else if (stage >= 4) {
    const a = Math.max(0, 1 - (t * 1.4));
    ctx.save();
    ctx.globalAlpha = a;
    label(ctx, W / 2, H * 0.44, 'GO!', 120, '#06d6a0', 'center');
    ctx.restore();
  }
}

export function drawResults(ctx, W, H, g) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 6, 20, 0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = 520;
  const ph = 348;
  const px = (W - pw) / 2;
  const py = H * 0.20;
  panel(ctx, px, py, pw, ph);
  const place = g.playerPos;
  const word = ['1st', '2nd', '3rd', '4th', '5th', '6th'][place - 1] || `${place}th`;
  label(ctx, W / 2, py + 52, place === 1 ? '🏆 YOU WIN THE LANTERN GP' : `YOU FINISH ${word.toUpperCase()}`, 30, place === 1 ? '#ffd166' : '#ffffff', 'center');
  label(ctx, W / 2, py + 80, `Your time ${formatTime(g.player.finishTime)} · best lap ${formatTime(g.player.bestLap)}`, 16, '#ffe9b0', 'center');
  g.standings.forEach((r, i) => {
    const y = py + 122 + i * 32;
    if (r === g.player) {
      ctx.fillStyle = 'rgba(255, 183, 3, 0.18)';
      ctx.fillRect(px + 14, y - 20, pw - 28, 28);
    }
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(px + 44, y - 6, 8, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, px + 66, y, `${i + 1}.  ${r.name}`, 19, '#ffffff');
    label(ctx, px + pw - 30, y, r.finished ? formatTime(r.finishTime) : 'on track', 17, '#9be7c4', 'right');
  });
  const pulse = 0.65 + Math.sin(g.wallTime * 4) * 0.35;
  ctx.globalAlpha = pulse;
  label(ctx, W / 2, py + ph - 18, 'PRESS ENTER TO RACE AGAIN', 17, '#ffffff', 'center');
  ctx.restore();
}
