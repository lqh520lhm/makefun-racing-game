// car.js — the player's car: arcade physics on a velocity vector.
// Throttle, brake/reverse, steering that only bites while moving, lateral
// grip that lets go under the handbrake (drift), off-road drag, and a wall
// scrape that costs speed instead of stopping the car dead.

import { nearestSample, lateralOffset, ROAD_HALF_WIDTH } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

export function makePlayerCar(track) {
  const s = track.pts[track.start];
  return {
    isPlayer: true,
    x: s.x, y: s.y, angle: s.angle,
    vx: 0, vy: 0,
    speed: 0, // signed forward speed, units / second
    sample: track.start,
    lap: 1,
    lapStart: 0, // race time when this lap began
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    offRoad: false,
    scraping: false,
    drifting: false,
    distance: 0, // total progress: (lap - 1) * track.total + progress
  };
}

// Place a car on the starting grid: row back from the line, lane left/right.
// The front row sits a few car lengths behind the line, as on a real grid.
export function placeOnGrid(car, track, row, lane) {
  const idx = track.start - 10 - row * 6;
  const p = track.pts[(((idx % track.sampleCount) + track.sampleCount) % track.sampleCount)];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const side = lane === 0 ? -42 : 42;
  car.x = p.x + nx * side;
  car.y = p.y + ny * side;
  car.angle = p.angle;
  car.vx = 0; car.vy = 0; car.speed = 0;
  car.sample = (((idx % track.sampleCount) + track.sampleCount) % track.sampleCount);
}

const ENGINE = 620; // forward accel, units / s^2
const BRAKE = 900;
const REVERSE_MAX = 140;
const TOP_SPEED = 530;
const DRAG = 0.28; // per second, proportional
const GRIP = 8.5; // lateral velocity damping per second
const DRIFT_GRIP = 2.2; // ...while the handbrake is held
const OFFROAD_DRAG = 2.8; // extra drag per second on the grass

export function stepPlayer(car, input, dt, track, raceTime, fx) {
  const fxOut = fx || {};
  // Steering: sharper at low speed, gentler flat-out; nothing at a standstill.
  const spd = car.speed;
  const steerAuthority = Math.min(1, Math.abs(spd) / 90) * (1 - Math.min(0.45, Math.abs(spd) / TOP_SPEED * 0.45));
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.angle += steer * 2.6 * steerAuthority * dt * Math.sign(spd || 1);

  const fx0 = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // Split velocity into forward / lateral parts.
  let fwd = car.vx * fx0 + car.vy * fy;
  let lat = car.vx * -fy + car.vy * fx0;

  if (input.up) fwd += ENGINE * dt;
  if (input.down) fwd -= (fwd > 20 ? BRAKE : ENGINE * 0.55) * dt;
  if (fwd < -REVERSE_MAX) fwd = -REVERSE_MAX;

  // Drag + rolling resistance; the handbrake also scrubs forward speed.
  fwd -= fwd * DRAG * dt;
  if (input.handbrake) fwd -= fwd * 0.9 * dt;
  if (fwd > TOP_SPEED) fwd = TOP_SPEED; // the engine cannot push past this

  // Grip: lateral velocity decays fast on tarmac, slowly while drifting.
  const grip = input.handbrake ? DRIFT_GRIP : GRIP;
  lat -= lat * Math.min(1, grip * dt);
  car.drifting = input.handbrake && Math.abs(lat) > 60 && Math.abs(fwd) > 120;

  car.vx = fx0 * fwd - fy * lat;
  car.vy = fy * fwd + fx0 * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fwd;

  // Where are we relative to the road?
  const prev = car.sample;
  car.sample = nearestSample(track, car.x, car.y, car.sample);
  const off = lateralOffset(track, car.sample, car.x, car.y);
  const absOff = Math.abs(off);
  car.offRoad = absOff > ROAD_HALF_WIDTH;
  if (car.offRoad) {
    // Grass drags the car down; deep grass drags harder. And the grass
    // caps speed outright: cutting a hairpin across the infield must be
    // slower than driving the road, or the shortcut is the whole race.
    const depth = Math.min(1, (absOff - ROAD_HALF_WIDTH) / 120);
    car.vx *= 1 - OFFROAD_DRAG * (0.4 + depth) * dt;
    car.vy *= 1 - OFFROAD_DRAG * (0.4 + depth) * dt;
    const sp = Math.hypot(car.vx, car.vy);
    if (sp > 230) { car.vx *= 230 / sp; car.vy *= 230 / sp; }
    car.speed = car.vx * fx0 + car.vy * fy;
  }
  // The wall: past the grass verge, push back onto the road and scrape.
  const wallAt = ROAD_HALF_WIDTH + 55;
  car.scraping = false;
  if (absOff > wallAt) {
    const p = track.pts[car.sample];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const push = absOff - wallAt;
    const sign = off > 0 ? 1 : -1;
    car.x -= nx * sign * push;
    car.y -= ny * sign * push;
    // Kill the outward velocity, keep the along-road part.
    const outward = car.vx * nx * sign + car.vy * ny * sign;
    if (outward > 0) {
      car.vx -= nx * sign * outward * 1.4;
      car.vy -= ny * sign * outward * 1.4;
    }
    car.speed *= 0.985;
    car.scraping = Math.abs(car.speed) > 80;
    if (car.scraping && fxOut.sparks) fxOut.sparks(car.x, car.y, car.angle);
  }

  return car;
}

// Lap bookkeeping, kept apart from physics so shots.js can drive it too.
// Returns 'lap' when a lap completes, 'finish' on the final lap, else null.
export function checkLap(car, track, prevSample, raceTime) {
  // Crossed the line only if we wrapped from just before the start index
  // to just after it, moving forward along the loop.
  const n = track.sampleCount;
  const s = track.start;
  const before = (((prevSample - s) % n) + n) % n;
  const after = (((car.sample - s) % n) + n) % n;
  if (!(before > n - 40 && after < 40)) return null;
  if (car.speed < 0) return null; // crossed backwards: does not count
  // The grid sits behind the line, so the first crossing just starts lap 1:
  // it is not a completed lap. (lapStart is 0 until the first crossing.)
  if (car.lap === 1 && car.lapTimes.length === 0 && car.lapStart === 0) {
    car.lapStart = raceTime;
    return null;
  }
  const lapTime = raceTime - car.lapStart;
  car.lapTimes.push(lapTime);
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lapStart = raceTime;
  car.lap += 1;
  if (car.lap > 3) {
    car.finished = true;
    car.finishTime = raceTime;
    return 'finish';
  }
  return 'lap';
}

// Race progress for ranking: laps completed plus distance along this lap.
export function raceDistance(car, track) {
  const p = track.pts[car.sample];
  let d = p.dist - track.pts[track.start].dist;
  if (d < 0) d += track.total;
  const lapsDone = Math.min(car.lap - 1, 3);
  return lapsDone * track.total + d;
}
