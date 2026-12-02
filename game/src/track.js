// track.js — the mountain switchback loop: control points, spline samples,
// distance along the loop, and the lap / finish-line logic. One job only:
// describe the road. Physics and drawing live in car.js / render.js.

// Hand-placed loop, clockwise, y grows downwards: four stacked legs joined
// by hairpins, a real mountain switchback. Leg 1 is the start/finish
// straight along the bottom; each hairpin doubles the road back on itself.
export const CONTROL_POINTS = [
  [400, 1900], [1400, 1900], [2400, 1900], [2900, 1860],
  [3080, 1700], [2980, 1560], [2400, 1540], [1400, 1550],
  [700, 1560], [520, 1510], [470, 1350], [650, 1230],
  [1200, 1200], [1900, 1230], [2400, 1180], [2680, 1120],
  [2720, 980], [2520, 880], [1800, 850], [1000, 860],
  [520, 880], [280, 980], [180, 1300], [200, 1680],
];

export const ROAD_HALF_WIDTH = 85; // road is 170 units wide
export const SAMPLE_COUNT = 900; // samples around the closed loop

// Catmull-Rom through the control points, closed loop, evenly sampled.
function sampleSpline(points, count) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * n;
    const seg = Math.floor(t) % n;
    const u = t - Math.floor(t);
    const p0 = points[(seg - 1 + n) % n];
    const p1 = points[seg];
    const p2 = points[(seg + 1) % n];
    const p3 = points[(seg + 2) % n];
    const u2 = u * u;
    const u3 = u2 * u;
    out.push({
      x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
      y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
    });
  }
  return out;
}

export function buildTrack() {
  const pts = sampleSpline(CONTROL_POINTS, SAMPLE_COUNT);
  // Cumulative distance along the loop, plus heading at each sample.
  const cum = new Array(SAMPLE_COUNT + 1).fill(0);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % SAMPLE_COUNT];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[SAMPLE_COUNT];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % SAMPLE_COUNT];
    pts[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
    pts[i].dist = cum[i];
  }
  // Curvature: heading change over a 12-sample window, per unit distance.
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = pts[(i - 6 + SAMPLE_COUNT) % SAMPLE_COUNT].angle;
    const b = pts[(i + 6) % SAMPLE_COUNT].angle;
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    pts[i].curve = d;
  }
  // Start/finish: sample closest to the middle of the bottom straight.
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const d = Math.hypot(pts[i].x - 1400, pts[i].y - 1900);
    if (d < best) { best = d; start = i; }
  }
  return { pts, total, start, sampleCount: SAMPLE_COUNT };
}

// Nearest sample to (x, y), searching a window around the last known index.
// Cars move continuously, so the window never needs to be wide.
export function nearestSample(track, x, y, last) {
  const n = track.sampleCount;
  const W = 40;
  let bi = last;
  let bd = Infinity;
  for (let k = -W; k <= W; k++) {
    const i = (((last + k) % n) + n) % n;
    const p = track.pts[i];
    const dd = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (dd < bd) { bd = dd; bi = i; }
  }
  return bi;
}

// Signed distance from the centreline: positive = left of travel direction.
export function lateralOffset(track, idx, x, y) {
  const p = track.pts[idx];
  const dx = x - p.x;
  const dy = y - p.y;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return dx * nx + dy * ny;
}

// Progress along the loop in distance units, from the start line.
export function progressOf(track, idx) {
  const p = track.pts[idx];
  let d = p.dist - track.pts[track.start].dist;
  if (d < 0) d += track.total;
  return d;
}

// Did the car just cross the start/finish line? prevIdx -> idx wrapped past start.
export function crossedLine(track, prevIdx, idx) {
  const n = track.sampleCount;
  const s = track.start;
  // Crossing means moving from just before the line to just after it.
  const before = (((prevIdx - s) % n) + n) % n;
  const after = (((idx - s) % n) + n) % n;
  return before > n - 30 && after < 30;
}

export function sampleAt(track, idx) {
  return track.pts[(((idx % track.sampleCount) + track.sampleCount) % track.sampleCount)];
}
