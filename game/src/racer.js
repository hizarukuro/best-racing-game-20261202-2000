// racer.js — one tuk-tuk: arcade physics (throttle, brake, steering, a drift
// that trades grip for turn rate), progress tracking along the centreline,
// the AI drivers who follow the line and brake for curvature, and the
// collisions between racers and against the market stalls.

import { SAMPLES, TRACK_LENGTH, nearestIndex, offRoadAmount, pointAt } from './track.js';

const ACCEL = 340;          // engine push, px/s^2
const BRAKE = 560;          // brake decel, px/s^2
const REVERSE_TOP = 130;    // px/s backwards
const TURN_RATE = 2.75;     // rad/s at full lock
const GRIP = 9.5;           // lateral velocity killed per second, gripping
const GRIP_DRIFT = 2.1;     // ... and while drifting
const AI_LAT_ACC = 235;     // the AI's cornering budget: v = sqrt(acc / curve)
const BODY_R = 17;          // collision radius of one tuk-tuk

export const DRIVERS = [
  { name: 'YOU', color: '#ffb703', trim: '#7a4d00', skill: 1.0, lat: 0 },
  { name: 'NOK', color: '#2ec4b6', trim: '#0d5a52', skill: 0.985, lat: -26 },
  { name: 'SOM', color: '#ef476f', trim: '#7c1d38', skill: 0.975, lat: 26 },
  { name: 'KAI', color: '#4cc9f0', trim: '#1d5f7c', skill: 0.955, lat: -30 },
  { name: 'MALI', color: '#8ac926', trim: '#44660f', skill: 0.94, lat: 30 },
  { name: 'BOON', color: '#9b5de5', trim: '#4a2578', skill: 0.925, lat: 0 },
];

export class Racer {
  constructor(def, gridSlot) {
    this.name = def.name;
    this.color = def.color;
    this.trim = def.trim;
    this.skill = def.skill;
    this.isPlayer = def.name === 'YOU';
    // Grid: two columns behind the start line, rows stepping back.
    const row = Math.floor(gridSlot / 2);
    const col = gridSlot % 2;
    this.gridProgress = -46 - row * 54;
    this.lateralPref = def.lat + (col === 0 ? -6 : 6);
    this.reset();
  }

  reset() {
    const at = pointAt(this.gridProgress);
    const nx = Math.cos(at.angle + Math.PI / 2);
    const ny = Math.sin(at.angle + Math.PI / 2);
    this.x = at.x + nx * this.lateralPref;
    this.y = at.y + ny * this.lateralPref;
    this.angle = at.angle;
    this.vx = 0;
    this.vy = 0;
    this.progress = this.gridProgress;
    this.sampleHint = at.index;
    this.lap = 1;
    this.finished = false;
    this.finishTime = 0;
    this.sliding = 0; // 0..1, how sideways the tuk-tuk is travelling
    this.offRoad = 0;
    this.scrapeCooldown = 0;
    this.wanderPhase = Math.random() * Math.PI * 2;
  }

  get speed() { return Math.hypot(this.vx, this.vy); }
  get speedKmh() { return Math.round(this.speed * 0.34); }
  get forwardSpeed() { return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle); }

  // Advance one step under a control of { throttle, brake, steer, drift }.
  step(dt, control) {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    let vf = this.vx * cos + this.vy * sin;
    let vl = -this.vx * sin + this.vy * cos;

    if (control.throttle) vf += ACCEL * dt;
    if (control.brake) {
      if (vf > 12) vf -= BRAKE * dt;
      else vf = Math.max(-REVERSE_TOP, vf - ACCEL * 0.55 * dt);
    }
    // Drag: linear plus quadratic, which together set the top speed.
    vf -= (vf * 0.35 + vf * Math.abs(vf) * 0.00115) * dt;
    if (this.offRoad > 0) vf -= vf * 1.5 * dt; // market ground drags hard

    const steerAuthority = Math.max(-1, Math.min(1, vf / 130));
    this.angle += control.steer * TURN_RATE * steerAuthority * (control.drift ? 1.4 : 1) * dt;

    const grip = control.drift && Math.abs(vf) > 60 ? GRIP_DRIFT : GRIP;
    vl *= Math.exp(-grip * dt);
    this.sliding = Math.min(1, Math.abs(vl) / 130);

    const nc = Math.cos(this.angle);
    const ns = Math.sin(this.angle);
    this.vx = nc * vf - ns * vl;
    this.vy = ns * vf + nc * vl;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Progress: unwrap the nearest sample's arc position against the last.
    const idx = nearestIndex(this.x, this.y, this.sampleHint);
    let ds = SAMPLES[idx].s - SAMPLES[this.sampleHint].s;
    if (ds > TRACK_LENGTH / 2) ds -= TRACK_LENGTH;
    if (ds < -TRACK_LENGTH / 2) ds += TRACK_LENGTH;
    this.progress += ds;
    this.sampleHint = idx;
    this.offRoad = offRoadAmount(this.x, this.y, idx);
    this.scrapeCooldown = Math.max(0, this.scrapeCooldown - dt);
  }
}

// The AI's control for one step: aim at a point ahead on the centreline,
// offset to the driver's preferred side, and pick a target speed from the
// sharpest curvature in the stretch ahead. A gentle rubber band on the gap
// to the player keeps the field close for the whole race.
export function aiControl(racer, racers, playerProgress) {
  const gap = playerProgress - racer.progress;
  const band = Math.max(0.93, Math.min(1.07, 1 + gap * 0.000045));
  const topSpeed = 408 * racer.skill * band;

  // Sharpest corner in the next stretch of road.
  let maxCurve = 0;
  for (let d = 0; d <= 300; d += 30) {
    const p = pointAt(racer.progress + d + racer.speed * 0.35);
    if (p.curve > maxCurve) maxCurve = p.curve;
  }
  const cornerSpeed = maxCurve > 0.0004 ? Math.sqrt((AI_LAT_ACC * racer.skill * band) / maxCurve) : topSpeed;
  const targetSpeed = Math.min(topSpeed, cornerSpeed);

  // Aim point: ahead by speed, on the driver's wandering line.
  const wander = Math.sin(racer.progress * 0.0016 + racer.wanderPhase) * 14;
  let lat = racer.lateralPref * 0.55 + wander;
  // Give a slower or sideways neighbour room: shift away and lift off.
  let lift = false;
  for (const other of racers) {
    if (other === racer) continue;
    const dx = other.x - racer.x;
    const dy = other.y - racer.y;
    const ahead = dx * Math.cos(racer.angle) + dy * Math.sin(racer.angle);
    const side = -dx * Math.sin(racer.angle) + dy * Math.cos(racer.angle);
    if (ahead > 0 && ahead < 74 && Math.abs(side) < 30) {
      lat += side > 0 ? -26 : 26;
      if (ahead < 44) lift = true;
    }
  }
  const aim = pointAt(racer.progress + 60 + racer.speed * 0.42);
  const tx = aim.x + Math.cos(aim.angle + Math.PI / 2) * lat;
  const ty = aim.y + Math.sin(aim.angle + Math.PI / 2) * lat;
  let diff = Math.atan2(ty - racer.y, tx - racer.x) - racer.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const speed = racer.forwardSpeed;
  return {
    throttle: !lift && speed < targetSpeed,
    brake: speed > targetSpeed * 1.12,
    steer,
    drift: Math.abs(diff) > 0.5 && speed > 250,
  };
}

// Bump-and-scrape resolution: racers against each other, then against the
// stalls. fx gets scrape(x, y) calls so the renderer can spark the contact.
export function resolveCollisions(racers, stalls, fx) {
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i];
      const b = racers[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < BODY_R * 2) {
        const nx = dx / d;
        const ny = dy / d;
        const push = (BODY_R * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const impulse = -rel * 0.45;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          if (rel < -70) fx.scrape((a.x + b.x) / 2, (a.y + b.y) / 2);
        }
      }
    }
  }
  for (const r of racers) {
    for (const s of stalls) {
      const dx = r.x - s.x;
      const dy = r.y - s.y;
      const d = Math.hypot(dx, dy);
      const min = s.r + BODY_R - 6;
      if (d > 0.01 && d < min) {
        const nx = dx / d;
        const ny = dy / d;
        r.x = s.x + nx * min;
        r.y = s.y + ny * min;
        const vn = r.vx * nx + r.vy * ny;
        if (vn < 0) {
          r.vx -= vn * nx * 1.35;
          r.vy -= vn * ny * 1.35;
          r.vx *= 0.62;
          r.vy *= 0.62;
          if (vn < -60 && r.scrapeCooldown <= 0) {
            fx.scrape(r.x, r.y);
            r.scrapeCooldown = 0.4;
          }
        }
      }
    }
  }
}
