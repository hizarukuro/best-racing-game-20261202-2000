// render.js — draws the night market and everything in it: the plaza ground,
// the lantern-lit circuit with its kerbs and finish gate, the stalls, the
// strings of paper lanterns, the tuk-tuks themselves, and the short-lived
// effects (dust, sparks, skid marks) that make speed visible in a still frame.

import { SAMPLES, ROAD_HALF, STALLS, LANTERN_STRINGS, START, pointAt } from './track.js';

const LANTERN_COLORS = ['#ffd166', '#ff8fa3', '#ffb703', '#ff6b35', '#f4f1de'];

// Deterministic little RNG so the market dressing is the same every load.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plaza dressing scattered where it can never touch the road: rugs, crates,
// clay pots and parked bicycles as flat shapes in the dusk.
const DECOR = (() => {
  const rnd = mulberry32(20261202);
  const items = [];
  let guard = 0;
  while (items.length < 110 && guard++ < 3000) {
    const x = 60 + rnd() * 2560;
    const y = 60 + rnd() * 1720;
    const p = pointAt(0);
    void p;
    let clear = true;
    for (let i = 0; i < SAMPLES.length; i += 7) {
      const dx = SAMPLES[i].x - x;
      const dy = SAMPLES[i].y - y;
      if (dx * dx + dy * dy < (ROAD_HALF + 46) * (ROAD_HALF + 46)) { clear = false; break; }
    }
    if (!clear) continue;
    for (const s of STALLS) {
      const dx = s.x - x;
      const dy = s.y - y;
      if (dx * dx + dy * dy < 90 * 90) { clear = false; break; }
    }
    if (!clear) continue;
    items.push({ x, y, a: rnd() * Math.PI, kind: Math.floor(rnd() * 3), hue: rnd() });
  }
  return items;
})();

let roadPath = null;
function getRoadPath() {
  if (roadPath) return roadPath;
  roadPath = new Path2D();
  roadPath.moveTo(SAMPLES[0].x, SAMPLES[0].y);
  for (let i = 1; i < SAMPLES.length; i++) roadPath.lineTo(SAMPLES[i].x, SAMPLES[i].y);
  roadPath.closePath();
  return roadPath;
}

export class Effects {
  constructor() {
    this.particles = [];
    this.skids = [];
  }

  dust(x, y, vx, vy, n = 2) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 420) return;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: vx * 0.25 + (Math.random() - 0.5) * 40,
        vy: vy * 0.25 + (Math.random() - 0.5) * 40,
        life: 0, max: 0.5 + Math.random() * 0.5,
        size: 5 + Math.random() * 9,
        spark: false,
      });
    }
  }

  scrape(x, y) {
    for (let i = 0; i < 10; i++) {
      if (this.particles.length > 420) return;
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 170;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0, max: 0.25 + Math.random() * 0.3,
        size: 1.6 + Math.random() * 1.8,
        spark: true,
      });
    }
  }

  skid(x, y, angle) {
    this.skids.push({ x, y, angle, life: 1 });
    if (this.skids.length > 500) this.skids.shift();
  }

  update(dt) {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.2 * dt);
      p.vy *= Math.exp(-2.2 * dt);
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const s of this.skids) s.life = Math.max(0, s.life - dt * 0.05);
    this.skids = this.skids.filter((s) => s.life > 0);
  }

  drawSkids(ctx) {
    ctx.save();
    ctx.strokeStyle = '#0a0a12';
    ctx.lineCap = 'round';
    for (const s of this.skids) {
      ctx.globalAlpha = 0.34 * s.life;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(s.angle) * 7, s.y - Math.sin(s.angle) * 7);
      ctx.lineTo(s.x + Math.cos(s.angle) * 7, s.y + Math.sin(s.angle) * 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawParticles(ctx) {
    ctx.save();
    for (const p of this.particles) {
      const t = 1 - p.life / p.max;
      if (p.spark) {
        ctx.globalAlpha = t;
        ctx.fillStyle = '#ffc300';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * t + 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.16 * t;
        ctx.fillStyle = '#d9c9a3';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawGround(ctx, view) {
  ctx.fillStyle = '#17142b';
  ctx.fillRect(view.left, view.top, view.w, view.h);
  // Plaza paving: a faint tile grid.
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const step = 92;
  for (let x = Math.floor(view.left / step) * step; x < view.left + view.w; x += step) {
    ctx.moveTo(x, view.top); ctx.lineTo(x, view.top + view.h);
  }
  for (let y = Math.floor(view.top / step) * step; y < view.top + view.h; y += step) {
    ctx.moveTo(view.left, y); ctx.lineTo(view.left + view.w, y);
  }
  ctx.stroke();
  // Dressing.
  for (const d of DECOR) {
    if (d.x < view.left - 60 || d.x > view.left + view.w + 60 || d.y < view.top - 60 || d.y > view.top + view.h + 60) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.a);
    if (d.kind === 0) { // rug
      ctx.fillStyle = d.hue > 0.5 ? '#5b2a4a' : '#274156';
      ctx.fillRect(-26, -16, 52, 32);
      ctx.strokeStyle = '#ffd16688';
      ctx.lineWidth = 2;
      ctx.strokeRect(-20, -11, 40, 22);
    } else if (d.kind === 1) { // crates
      ctx.fillStyle = '#4a3421';
      ctx.fillRect(-13, -13, 26, 26);
      ctx.fillStyle = '#5d422a';
      ctx.fillRect(2, -6, 20, 20);
      ctx.strokeStyle = '#2c1e12';
      ctx.strokeRect(-13, -13, 26, 26);
    } else { // clay pots
      ctx.fillStyle = '#8a4b2a';
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a35d33';
      ctx.beginPath(); ctx.arc(11, 7, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2e7d4f';
      ctx.beginPath(); ctx.arc(0, -2, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawRoad(ctx) {
  const path = getRoadPath();
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Kerbs: red and white dashes under the asphalt edge.
  ctx.strokeStyle = '#e8e3d8';
  ctx.lineWidth = ROAD_HALF * 2 + 14;
  ctx.setLineDash([30, 30]);
  ctx.lineDashOffset = 0;
  ctx.stroke(path);
  ctx.strokeStyle = '#d90429';
  ctx.lineDashOffset = 30;
  ctx.stroke(path);
  ctx.setLineDash([]);
  // Asphalt.
  ctx.strokeStyle = '#2c2c3e';
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke(path);
  ctx.strokeStyle = '#34344a';
  ctx.lineWidth = ROAD_HALF * 2 - 16;
  ctx.stroke(path);
  // Centre dashes, warm in the lantern light.
  ctx.strokeStyle = 'rgba(255, 225, 160, 0.4)';
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 46]);
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.restore();
}

function drawStartGate(ctx, time) {
  const { x, y, angle } = START;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Chequered start/finish band across the road.
  const sq = 16;
  const cols = Math.floor((ROAD_HALF * 2) / sq);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f1de' : '#14141f';
      ctx.fillRect(-8 + r * sq, -ROAD_HALF + c * sq, sq, sq);
    }
  }
  ctx.restore();
  // The festival gantry: two poles and a banner over the gate.
  const nx = Math.cos(angle + Math.PI / 2);
  const ny = Math.sin(angle + Math.PI / 2);
  const reach = ROAD_HALF + 16;
  const x1 = x - nx * reach;
  const y1 = y - ny * reach;
  const x2 = x + nx * reach;
  const y2 = y + ny * reach;
  ctx.save();
  ctx.strokeStyle = '#6b4226';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.fillStyle = '#6b4226';
  ctx.beginPath(); ctx.arc(x1, y1, 10, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x2, y2, 10, 0, Math.PI * 2); ctx.fill();
  // Banner.
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  ctx.translate(mx, my);
  ctx.rotate(angle + Math.PI / 2);
  const pulse = 1 + Math.sin(time * 2.4) * 0.02;
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#7c1d38';
  ctx.fillRect(-86, -17, 172, 34);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.strokeRect(-86, -17, 172, 34);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ FINISH ★', 0, 1);
  ctx.restore();
}

function drawStalls(ctx) {
  for (const s of STALLS) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    // Warm pool of light under the stall.
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 74);
    glow.addColorStop(0, 'rgba(255, 190, 90, 0.20)');
    glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-74, -74, 148, 148);
    // Body and counter.
    ctx.fillStyle = '#3a2b1e';
    ctx.fillRect(-36, -26, 72, 52);
    ctx.fillStyle = '#54402a';
    ctx.fillRect(-36, 8, 72, 18);
    // Goods on the counter.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = LANTERN_COLORS[(i + s.name.length) % LANTERN_COLORS.length];
      ctx.beginPath();
      ctx.arc(-26 + i * 13, 16, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Striped awning.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? s.c1 : s.c2;
      ctx.beginPath();
      ctx.moveTo(-40 + i * 13.4, -26);
      ctx.lineTo(-26.6 + i * 13.4, -26);
      ctx.lineTo(-30 + i * 13.4, -8);
      ctx.lineTo(-44 + i * 13.4, -8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // The stall's name is lettered screen-upright, so it reads from the
    // camera whichever way the stall faces the road.
    ctx.save();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.name, s.x, s.y - 2);
    ctx.restore();
  }
}

function drawTukTuk(ctx, r, time) {
  ctx.save();
  ctx.translate(r.x, r.y);
  // Speed streaks behind a fast tuk-tuk: motion you can see in a still.
  const speed = r.speed;
  if (speed > 250) {
    ctx.save();
    ctx.rotate(Math.atan2(r.vy, r.vx));
    ctx.strokeStyle = 'rgba(220, 230, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const len = (speed - 250) * 0.16;
    for (const off of [-13, 0, 13]) {
      ctx.beginPath();
      ctx.moveTo(-24 - len * (0.7 + Math.abs(off) * 0.012), off);
      ctx.lineTo(-24, off);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.rotate(r.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Headlight glow on the road ahead.
  const beam = ctx.createLinearGradient(20, 0, 92, 0);
  beam.addColorStop(0, 'rgba(255, 240, 190, 0.20)');
  beam.addColorStop(1, 'rgba(255, 240, 190, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(18, -7);
  ctx.lineTo(92, -24);
  ctx.lineTo(92, 24);
  ctx.lineTo(18, 7);
  ctx.closePath();
  ctx.fill();
  // Rear wheels and the single front wheel.
  ctx.fillStyle = '#101018';
  ctx.fillRect(-19, -16, 10, 6);
  ctx.fillRect(-19, 10, 10, 6);
  ctx.fillRect(15, -3, 11, 6);
  // Body: bench box at the back, cowl tapering to the front wheel.
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.roundRect(-23, -13, 34, 26, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(9, -10);
  ctx.lineTo(24, -4.5);
  ctx.lineTo(24, 4.5);
  ctx.lineTo(9, 10);
  ctx.closePath();
  ctx.fill();
  // Canopy: the silhouette that says tuk-tuk.
  ctx.fillStyle = r.trim;
  ctx.beginPath();
  ctx.roundRect(-21, -11.5, 27, 23, 9);
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.roundRect(-19, -9.5, 23, 19, 7);
  ctx.fill();
  // Driver: shoulders and a helmet, told apart by colour.
  ctx.fillStyle = '#26324a';
  ctx.beginPath();
  ctx.arc(-1, 0, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f1de';
  ctx.beginPath();
  ctx.arc(0.5, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.arc(0.5, 0, 3.1, 0, Math.PI * 2);
  ctx.fill();
  // Headlight and tail light.
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(23.4, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff3355';
  ctx.fillRect(-24.4, -8, 2.6, 5);
  ctx.fillRect(-24.4, 3, 2.6, 5);
  ctx.restore();

  // The player's marker: a bobbing chevron so the hero reads at a glance.
  if (r.isPlayer) {
    const bob = Math.sin(time * 5) * 3;
    ctx.save();
    ctx.translate(r.x, r.y - 34 + bob);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#14141f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-8, -4);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawLanterns(ctx, time) {
  ctx.save();
  for (const s of LANTERN_STRINGS) {
    // Poles at both ends.
    ctx.fillStyle = '#54382a';
    ctx.fillRect(s.x1 - 3, s.y1 - 3, 6, 6);
    ctx.fillRect(s.x2 - 3, s.y2 - 3, 6, 6);
    ctx.strokeStyle = 'rgba(20, 16, 30, 0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = s.x1 + (s.x2 - s.x1) * t;
      const y = s.y1 + (s.y2 - s.y1) * t + Math.sin(t * Math.PI) * s.sag;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // The lanterns themselves, glowing and gently swelling.
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const x = s.x1 + (s.x2 - s.x1) * t;
      const y = s.y1 + (s.y2 - s.y1) * t + Math.sin(t * Math.PI) * s.sag;
      const color = LANTERN_COLORS[(i + Math.floor(s.phase * 3)) % LANTERN_COLORS.length];
      const glowR = 17 + Math.sin(time * 2 + s.phase + i) * 2.5;
      const glow = ctx.createRadialGradient(x, y, 1, x, y, glowR);
      glow.addColorStop(0, 'rgba(255, 205, 110, 0.28)');
      glow.addColorStop(1, 'rgba(255, 205, 110, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - glowR, y - glowR, glowR * 2, glowR * 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, 5.4, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90, 40, 10, 0.85)';
      ctx.fillRect(x - 2.4, y - 8.6, 4.8, 2.6);
      ctx.fillRect(x - 2.4, y + 6, 4.8, 2.6);
    }
  }
  ctx.restore();
}

// view = { left, top, w, h } in world coordinates.
export function drawWorld(ctx, view, racers, effects, time) {
  drawGround(ctx, view);
  effects.drawSkids(ctx);
  drawRoad(ctx);
  drawStartGate(ctx, time);
  drawStalls(ctx);
  for (const r of racers) drawTukTuk(ctx, r, time);
  drawLanterns(ctx, time);
  effects.drawParticles(ctx);
}
