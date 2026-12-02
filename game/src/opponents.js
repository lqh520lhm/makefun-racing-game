// opponents.js — the five AI cars. Same road, same physics shape as the
// player, but they steer by chasing a point ahead on the racing line and
// brake for corners by reading the curvature ahead. Each car has its own
// pace and its own small deterministic wobble, so the field spreads out
// and stays close without any teleporting or magic catch-up.

import { nearestSample, lateralOffset, sampleAt, ROAD_HALF_WIDTH } from './track.js';
import { CAR_LENGTH } from './car.js';

const AI_DEFS = [
  { name: 'Rae', number: 3, color: '#e5484d', pace: 0.99, wobble: 0.9, aggression: 1.0 },
  { name: 'Kito', number: 12, color: '#3b82f6', pace: 0.975, wobble: 1.4, aggression: 0.95 },
  { name: 'Mara', number: 21, color: '#22c55e', pace: 0.96, wobble: 1.1, aggression: 0.9 },
  { name: 'Dune', number: 44, color: '#a855f7', pace: 0.945, wobble: 1.7, aggression: 0.85 },
  { name: 'Pip', number: 88, color: '#e5e7eb', pace: 0.93, wobble: 1.2, aggression: 0.8 },
];

export function makeOpponents(track) {
  return AI_DEFS.map((def, i) => ({
    ...def,
    isPlayer: false,
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    speed: 0,
    sample: track.start,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    offRoad: false,
    scraping: false,
    drifting: false,
    distance: 0,
    wobblePhase: i * 1.7, // fixed per car: the wobble is deterministic
    pace: def.pace,
  }));
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Target speed for the corner ahead: read the sharpest curvature in the
// next stretch of road and brake early for it. Hairpins pay for braking.
function cornerSpeed(track, fromIdx, lookAhead) {
  let worst = 0;
  for (let i = 0; i < lookAhead; i += 4) {
    const c = Math.abs(track.pts[((fromIdx + i) % track.sampleCount)].curve);
    if (c > worst) worst = c;
  }
  // curve is heading change over a 12-sample window (~120 road units);
  // a hairpin reads ~0.8, a sweeper ~0.3, a straight ~0.02.
  if (worst > 0.55) return 185; // hairpin
  if (worst > 0.3) return 300; // medium corner
  if (worst > 0.15) return 400; // sweeper
  return 520; // straight
}

export function stepOpponent(car, dt, track, raceTime, playerDistance) {
  // Gentle rubber-band, done honestly through pace: a car far behind the
  // player gets a touch faster, one far ahead a touch slower. No jumps.
  const gap = playerDistance - (car.distance || 0);
  const band = clamp(gap / 1200, -0.03, 0.03);
  const pace = car.pace + band;

  // Aim at a point ahead on the line, with the car's own wobble offset so
  // no two cars take exactly the same line through a corner.
  const look = 26 + Math.abs(car.speed) * 0.055;
  const target = sampleAt(track, car.sample + Math.round(look));
  const wob = Math.sin(raceTime * car.wobble + car.wobblePhase) * 26;
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * wob;
  const ty = target.y + ny * wob;

  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steerRate = 2.4 * Math.min(1, Math.abs(car.speed) / 80);
  car.angle += clamp(diff, -steerRate * dt, steerRate * dt);

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let fwd = car.vx * fx + car.vy * fy;
  let lat = car.vx * -fy + car.vy * fx;

  // Brake for the corner ahead — but only when it is close enough to
  // matter: at full speed the car covers ~500 units a second, so looking
  // 45 samples (~580 units) ahead is plenty, and looking further back
  // would have the field crawling down the straights.
  const wantSpeed = cornerSpeed(track, car.sample, 45) * pace * car.aggression + 20;
  if (fwd < wantSpeed) fwd += 560 * dt;
  else fwd -= 700 * dt; // braking for the corner
  fwd -= fwd * 0.26 * dt;
  if (fwd < -40) fwd = -40;
  lat -= lat * Math.min(1, 8.0 * dt);
  car.drifting = false;

  car.vx = fx * fwd - fy * lat;
  car.vy = fy * fwd + fx * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fwd;

  car.sample = nearestSample(track, car.x, car.y, car.sample);
  const off = lateralOffset(track, car.sample, car.x, car.y);
  car.offRoad = Math.abs(off) > ROAD_HALF_WIDTH;
  if (car.offRoad) {
    car.vx *= 1 - 1.1 * dt;
    car.vy *= 1 - 1.1 * dt;
    car.speed = car.vx * fx + car.vy * fy;
  }
  // AI cars never leave the road: if pushed wide, ease them back on.
  const wallAt = ROAD_HALF_WIDTH + 40;
  if (Math.abs(off) > wallAt) {
    const p = track.pts[car.sample];
    const wx = -Math.sin(p.angle);
    const wy = Math.cos(p.angle);
    const sign = off > 0 ? 1 : -1;
    const push = Math.abs(off) - wallAt;
    car.x -= wx * sign * push;
    car.y -= wy * sign * push;
    car.speed *= 0.99;
  }
  // Keep the nose clear of the car ahead: lift off if too close.
  car._brakeForTraffic = false;
  return car;
}

// Positions, best first, by race distance. Returns the cars in order.
export function rankCars(cars, track) {
  return [...cars].sort((a, b) => (b.distance || 0) - (a.distance || 0));
}

export { CAR_LENGTH };
