// shots.js — staged, deterministic scenes for the entry's screenshots.
// Loaded only when the page URL carries ?shot=<name>: each scene places the
// field by hand (a drifting pack at the hairpin for the cover, the grid under
// the countdown lanterns, the results at the gate) so the maker's screenshots
// show real states of the game, rendered by the game's own code.

import { TRACK_LENGTH, pointAt, SAMPLES } from './track.js';

// Put one racer at an arc distance with a lateral offset, a heading offset
// (the drift angle, for the cover) and a speed along the road.
export function placeRacer(r, progress, lat, angOff, speed) {
  const p = pointAt(progress);
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  r.x = p.x + nx * lat;
  r.y = p.y + ny * lat;
  r.angle = p.angle + angOff;
  r.vx = Math.cos(p.angle) * speed;
  r.vy = Math.sin(p.angle) * speed;
  r.progress = progress;
  r.sampleHint = p.index;
  r.lap = Math.max(1, Math.floor(progress / TRACK_LENGTH) + 1);
  r.sliding = Math.min(1, Math.abs(angOff) * 1.6);
}

// The hairpin: the sharpest sample in the right-hand third of the lap.
function hairpinS() {
  let best = 0;
  let bestCurve = 0;
  for (const p of SAMPLES) {
    const f = p.s / TRACK_LENGTH;
    if (f > 0.24 && f < 0.48 && p.curve > bestCurve) {
      bestCurve = p.curve;
      best = p.s;
    }
  }
  return best;
}

export function stageShot(g, name) {
  const byName = Object.fromEntries(g.racers.map((r) => [r.name, r]));
  const player = g.player;
  if (name === 'title') {
    g.state = 'title';
    const p = pointAt(240);
    g.camera.x = p.x;
    g.camera.y = p.y - 60;
    return;
  }
  if (name === 'start') {
    g.state = 'countdown';
    g.countStage = 2;
    g.countT = 1.7;
    const p = pointAt(-150);
    g.camera.x = p.x;
    g.camera.y = p.y;
    return;
  }
  if (name === 'cover') {
    g.state = 'race';
    const s = hairpinS();
    const lapBase = TRACK_LENGTH; // lap 2
    placeRacer(byName.BOON, lapBase + s + 205, -20, -0.22, 330);
    placeRacer(byName.NOK, lapBase + s + 118, 16, -0.3, 345);
    placeRacer(player, lapBase + s, -6, -0.46, 352);
    placeRacer(byName.SOM, lapBase + s - 52, 26, -0.18, 338);
    placeRacer(byName.KAI, lapBase + s - 118, -24, -0.1, 322);
    placeRacer(byName.MALI, lapBase + s - 190, 8, 0, 310);
    g.time = 74.3;
    player.bestLap = 61.8;
    // Dust and a fan of skid marks behind the player's drift.
    for (let i = 0; i < 16; i++) {
      const back = pointAt(s - i * 9);
      g.effects.skid(back.x, back.y, back.angle);
    }
    for (let i = 0; i < 12; i++) {
      g.effects.dust(player.x - Math.cos(player.angle) * 20, player.y - Math.sin(player.angle) * 20, -player.vx * 0.2, -player.vy * 0.2, 2);
    }
    g.effects.update(0.12);
    g.camera.x = player.x + player.vx * 0.30;
    g.camera.y = player.y + player.vy * 0.30;
    return;
  }
  if (name === 'finish') {
    g.state = 'finish';
    placeRacer(byName.NOK, TOTAL_FINISH() + 90, -14, 0, 240);
    placeRacer(player, TOTAL_FINISH() + 26, 10, 0, 265);
    placeRacer(byName.SOM, TOTAL_FINISH() - 130, 20, 0, 330);
    placeRacer(byName.KAI, TOTAL_FINISH() - 420, -18, 0, 300);
    placeRacer(byName.MALI, TOTAL_FINISH() - 900, 12, 0, 280);
    placeRacer(byName.BOON, TOTAL_FINISH() - 1500, -8, 0, 260);
    byName.NOK.finished = true;
    byName.NOK.finishTime = 182.4;
    player.finished = true;
    player.finishTime = 184.7;
    player.bestLap = 59.3;
    byName.SOM.finished = true;
    byName.SOM.finishTime = 191.2;
    g.time = 184.7;
    const p = pointAt(60);
    g.camera.x = p.x;
    g.camera.y = p.y;
  }
}

function TOTAL_FINISH() {
  return TRACK_LENGTH * 3;
}
