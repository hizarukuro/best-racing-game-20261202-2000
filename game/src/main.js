// main.js — Lantern GP: the game loop and the race itself. States run
// title → countdown → race → finish; this file owns the clock, the camera,
// lap timing, the standings and the banners, and leaves the driving to
// racer.js, the world to render.js and the overlays to hud.js.

import { TOTAL_LAPS, TRACK_LENGTH, STALLS, pointAt } from './track.js';
import { Racer, DRIVERS, aiControl, resolveCollisions } from './racer.js';
import { Effects, drawWorld } from './render.js';
import { drawHUD, drawTitle, drawCountdown, drawResults } from './hud.js';
import { Input } from './input.js';
import { SoundBox } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

let W = 0;
let H = 0;
function resize() {
  W = canvas.width = innerWidth;
  H = canvas.height = innerHeight;
}
addEventListener('resize', resize);
resize();

const input = new Input();
const sound = new SoundBox();
const effects = new Effects();
const racers = DRIVERS.map((d, i) => new Racer(d, i));
const player = racers[0];

const game = {
  state: 'title',
  time: 0,          // the race clock
  wallTime: 0,      // always-running clock for pulses and twinkles
  racers,
  player,
  effects,
  standings: [...racers],
  playerPos: 1,
  banner: null,
  countT: 0,
  countStage: 0,
  finishT: 0,
  camera: { x: pointAt(240).x, y: pointAt(240).y },
};
window.__game = game;
window.__track = { pointAt, TRACK_LENGTH };

function computeStandings() {
  game.standings = [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  game.playerPos = game.standings.indexOf(player) + 1;
}

function startCountdown() {
  for (const r of racers) r.reset();
  game.time = 0;
  game.banner = null;
  game.countT = 0;
  game.countStage = 0;
  game.finishT = 0;
  player.bestLap = Infinity;
  player.lapStart = 0;
  for (const r of racers) { r.bestLap = Infinity; r.lapStart = 0; }
  computeStandings();
  game.state = 'countdown';
}

function setBanner(title, sub, dur = 2.2) {
  game.banner = { title, sub, until: game.time + dur };
}

function stepRace(dt) {
  game.time += dt;
  const fx = {
    scrape: (x, y) => { effects.scrape(x, y); sound.scrape(); },
  };
  for (const r of racers) {
    const prevLap = Math.floor(Math.max(0, r.progress) / TRACK_LENGTH);
    if (r === player) {
      r.step(dt, {
        throttle: input.throttle,
        brake: input.brake,
        steer: input.steer,
        drift: input.drift,
      });
    } else {
      r.step(dt, aiControl(r, racers, player.progress));
    }
    const newLap = Math.floor(Math.max(0, r.progress) / TRACK_LENGTH);
    if (newLap > prevLap && !r.finished) {
      const lapTime = game.time - r.lapStart;
      r.lapStart = game.time;
      if (lapTime > 5 && lapTime < r.bestLap) r.bestLap = lapTime;
      r.lap = newLap + 1;
      if (r.progress >= TOTAL_LAPS * TRACK_LENGTH) {
        r.finished = true;
        r.finishTime = game.time;
        if (r === player) {
          setBanner('FINISH!', `You placed ${ordinal(game.playerPos)}`, 2.4);
          sound.jingle();
          game.finishT = game.time + 2.4;
        }
      } else if (r === player) {
        if (r.lap === TOTAL_LAPS) setBanner('FINAL LAP', 'Bring it home');
        else setBanner(`LAP ${r.lap}`, `Lap time ${lapTime.toFixed(1)}s`);
      }
    }
  }
  resolveCollisions(racers, STALLS, fx);
  // Dust and skid marks: the visible trace of speed and sliding.
  for (const r of racers) {
    if (r.sliding > 0.45 && r.speed > 150) {
      const bx = r.x - Math.cos(r.angle) * 16;
      const by = r.y - Math.sin(r.angle) * 16;
      effects.skid(bx - Math.cos(r.angle + Math.PI / 2) * 11, by - Math.sin(r.angle + Math.PI / 2) * 11, r.angle);
      effects.skid(bx + Math.cos(r.angle + Math.PI / 2) * 11, by + Math.sin(r.angle + Math.PI / 2) * 11, r.angle);
      if (Math.random() < 0.6) effects.dust(bx, by, -r.vx * 0.1, -r.vy * 0.1, 1);
    }
    if (r.offRoad > 0 && r.speed > 90 && Math.random() < 0.5) {
      effects.dust(r.x, r.y, -r.vx * 0.1, -r.vy * 0.1, 2);
    }
  }
  computeStandings();
  if (player.finished && game.time >= game.finishT) game.state = 'finish';
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] || `${n}th`;
}

function stepCountdown(dt) {
  game.countT += dt;
  const stage = game.countT < 0.8 ? 1 : game.countT < 1.6 ? 2 : game.countT < 2.4 ? 3 : 4;
  if (stage !== game.countStage) {
    game.countStage = stage;
    sound.pip(stage >= 4);
  }
  if (game.countT >= 2.4) {
    game.state = 'race';
    game.time = 0;
    for (const r of racers) r.lapStart = 0;
  }
}

function updateCamera(dt) {
  let tx;
  let ty;
  if (game.state === 'title') {
    const p = pointAt(240 + Math.sin(game.wallTime * 0.05) * 120);
    tx = p.x;
    ty = p.y - 40;
  } else {
    tx = player.x + player.vx * 0.34;
    ty = player.y + player.vy * 0.34;
  }
  const k = Math.min(1, dt * 3.6);
  game.camera.x += (tx - game.camera.x) * k;
  game.camera.y += (ty - game.camera.y) * k;
}

function draw() {
  const scale = H / 940;
  const view = {
    left: game.camera.x - W / 2 / scale,
    top: game.camera.y - H / 2 / scale,
    w: W / scale,
    h: H / scale,
  };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d0b1e';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(scale, 0, 0, scale, W / 2 - game.camera.x * scale, H / 2 - game.camera.y * scale);
  drawWorld(ctx, view, racers, effects, game.wallTime);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (game.state === 'title') {
    drawHUD(ctx, W, H, game);
    drawTitle(ctx, W, H, game.wallTime);
  } else if (game.state === 'countdown') {
    drawHUD(ctx, W, H, game);
    drawCountdown(ctx, W, H, game.countStage, game.countT);
  } else if (game.state === 'race') {
    drawHUD(ctx, W, H, game);
  } else if (game.state === 'finish') {
    drawResults(ctx, W, H, game);
  }
  status.textContent = `Lantern GP: lap ${Math.min(player.lap, TOTAL_LAPS)} of ${TOTAL_LAPS}, position ${game.playerPos} of ${racers.length}, ${player.speedKmh} kilometres per hour.`;
}

// Screenshot staging: ?shot=cover|title|start|finish freezes the physics and
// presents one staged state of the game for the maker's screenshots.
const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) {
  stageShot(game, shotName);
  computeStandings();
  game.wallTime = 2.0;
  // Redraw on every frame: a single draw can be wiped by a resize clearing
  // the canvas, and the maker's screenshot must find the scene in place.
  const drawStaged = () => {
    draw();
    window.__shotReady = true;
    requestAnimationFrame(drawStaged);
  };
  requestAnimationFrame(drawStaged);
} else {
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    game.wallTime += dt;
    if (game.state === 'title') {
      if (input.takePress('Enter', 'Space') || clicked) { sound.unlock(); startCountdown(); }
    } else if (game.state === 'countdown') {
      stepCountdown(dt);
    } else if (game.state === 'race') {
      stepRace(dt);
      if (input.takePress('KeyR')) startCountdown();
    } else if (game.state === 'finish') {
      if (input.takePress('Enter', 'Space')) startCountdown();
    }
    clicked = false;
    effects.update(dt);
    updateCamera(dt);
    draw();
    input.endFrame();
    requestAnimationFrame(frame);
  }
  let clicked = false;
  addEventListener('pointerdown', () => { clicked = true; sound.unlock(); });
  computeStandings();
  requestAnimationFrame(frame);
}
