// shots.js — the screenshot driver: ?shot=start|race|hairpin|finish builds
// one frozen, deterministic frame of the game (fixed seed, fixed car
// places) and renders it once. The shots are real renders of the game's
// own code — no compositing, no borrowed pixels.

import { sampleAt } from './track.js';
import { raceDistance } from './car.js';
import { addTyreMark } from './render.js';

// Mulberry32: a tiny seeded RNG so every shot is identical every run.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function placeAt(game, car, distAlong, lateral) {
  const { track } = game;
  const startDist = track.pts[track.start].dist;
  let want = startDist + distAlong;
  want = ((want % track.total) + track.total) % track.total;
  let idx = 0;
  let best = Infinity;
  for (let i = 0; i < track.sampleCount; i++) {
    let d = track.pts[i].dist - want;
    if (d < 0) d += track.total;
    if (d < best) { best = d; idx = i; }
  }
  const p = track.pts[idx];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.sample = idx;
  car.speed = 0;
  car.vx = 0;
  car.vy = 0;
  car.distance = raceDistance(car, track);
}

// Lay a drift arc of tyre marks through a corner, car by car.
function driftArc(game, car, fromIdx, steps, tight) {
  const { track, fx } = game;
  let prev = null;
  for (let i = 0; i < steps; i++) {
    const idx = fromIdx + i * 2;
    const p = sampleAt(track, idx);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    // Drift line sits wide of the centreline, tightening through the turn.
    const lat = 20 + Math.sin((i / steps) * Math.PI) * tight;
    const x = p.x + nx * lat;
    const y = p.y + ny * lat;
    if (prev) {
      addTyreMark(fx, prev.x, prev.y, x, y);
      addTyreMark(fx, prev.x + 16, prev.y + 16, x + 16, y + 16);
    }
    prev = { x, y };
  }
}

export function applyShot(game, name, seed) {
  const { track, fx, state, camera } = game;
  const rand = rng(seed || 1);
  void rand;
  fx.marks.length = 0;
  fx.sparks.length = 0;
  const player = state.player;
  const ais = state.opponents;
  const total = track.total;
  let camScale = 0.8;
  let camDx = 0; // shift the camera ahead so the player sits left of centre

  if (name === 'start') {
    // The grid under red lights, first corner ahead.
    state.mode = 'countdown';
    state.countdownLit = 2;
    state.countdownT = 1.4;
    state.raceTime = 0;
    state.position = 6;
    camScale = 0.72;
  } else if (name === 'hairpin') {
    // Lap 2, the player mid-drift through the right hairpin, tyre marks
    // arcing behind, two rivals closing in.
    state.mode = 'race';
    state.raceTime = 74.213;
    player.lap = 2;
    player.lapStart = 38.4;
    player.bestLap = 35.912;
    // Right hairpin apex: the sharpest-curvature sample on the loop.
    let apex = 0;
    let worst = 0;
    for (let i = 0; i < track.sampleCount; i++) {
      const c = Math.abs(track.pts[i].curve);
      if (c > worst) { worst = c; apex = i; }
    }
    const apexDist = track.pts[apex].dist - track.pts[track.start].dist;
    const d = apexDist < 0 ? apexDist + total : apexDist;
    placeAt(game, player, d - 40, 30);
    player.angle = track.pts[player.sample].angle + 0.5; // rotated: mid-drift
    player.speed = 210;
    player.drifting = true;
    driftArc(game, player, player.sample - 60, 30, 34);
    placeAt(game, ais[0], d - 190, -25);
    ais[0].speed = 235;
    placeAt(game, ais[1], d - 320, 35);
    ais[1].speed = 240;
    for (let i = 2; i < ais.length; i++) placeAt(game, ais[i], d - 700 - i * 160, (i % 2 ? -30 : 30));
    player.distance = raceDistance(player, track);
    for (const ai of ais) ai.distance = raceDistance(ai, track);
    state.position = 3;
    camScale = 0.85;
  } else if (name === 'finish') {
    // The player takes the chequered flag on lap 3; the results table is up.
    state.mode = 'race';
    state.raceTime = 118.462;
    player.lap = 3;
    player.lapStart = 82.1;
    player.bestLap = 34.872;
    player.lapTimes = [36.341, 35.912, 34.872];
    placeAt(game, player, total - 5, 0);
    player.angle = track.pts[player.sample].angle;
    player.speed = 505;
    placeAt(game, ais[0], total - 220, -30);
    ais[0].speed = 480;
    placeAt(game, ais[1], total - 430, 30);
    ais[1].speed = 470;
    for (let i = 2; i < ais.length; i++) placeAt(game, ais[i], total - 800 - i * 200, (i % 2 ? -30 : 30));
    player.distance = raceDistance(player, track);
    for (const ai of ais) ai.distance = raceDistance(ai, track);
    state.position = 1;
    // Show the finish table as the real game does.
    player.finished = true;
    player.finishTime = 118.462;
    player.lap = 4;
    state.mode = 'finished';
    state.results = [
      { name: 'YOU', number: 7, color: '#ffb400', time: 118.462, bestLap: 34.872, isPlayer: true },
      { name: 'Rae', number: 3, color: '#e5484d', time: 119.104, bestLap: 35.201, isPlayer: false },
      { name: 'Kito', number: 12, color: '#3b82f6', time: 121.877, bestLap: 35.940, isPlayer: false },
      { name: 'Mara', number: 21, color: '#22c55e', time: null, bestLap: 36.112, isPlayer: false },
      { name: 'Dune', number: 44, color: '#a855f7', time: null, bestLap: 36.804, isPlayer: false },
      { name: 'Pip', number: 88, color: '#e5e7eb', time: null, bestLap: 37.255, isPlayer: false },
    ];
    camScale = 0.8;
    camDx = 620; // player sits left of the results table, not behind it
  } else {
    // Default 'race': lap 2, pack racing down the start straight at speed,
    // the gantry ahead of them.
    state.mode = 'race';
    state.raceTime = 52.847;
    player.lap = 2;
    player.lapStart = 17.2;
    player.bestLap = 35.647;
    const base = total - 550;
    placeAt(game, player, base, -20);
    player.angle = track.pts[player.sample].angle;
    player.speed = 445; // ~187 km/h on the straight
    player.vx = Math.cos(player.angle) * 445;
    player.vy = Math.sin(player.angle) * 445;
    // The pack, placed relative to the player so they share one frame.
    placeAt(game, ais[0], base + 160, 35);
    ais[0].speed = 450;
    placeAt(game, ais[1], base + 60, 30);
    ais[1].speed = 440;
    placeAt(game, ais[2], base - 70, -35);
    ais[2].speed = 430;
    placeAt(game, ais[3], base - 180, 25);
    ais[3].speed = 425;
    placeAt(game, ais[4], base - 300, -25);
    ais[4].speed = 420;
    // A few drift marks left from the last corner, for texture.
    driftArc(game, player, player.sample - 60, 30, 18);
    player.distance = raceDistance(player, track);
    for (const ai of ais) ai.distance = raceDistance(ai, track);
    state.position = 3;
    camScale = 0.8;
  }
  // Camera: on the player (shifted ahead for the finish table).
  camera.scale = camScale;
  camera.x = player.x + camDx * Math.cos(player.angle);
  camera.y = player.y + camDx * Math.sin(player.angle);
  return name;
}
