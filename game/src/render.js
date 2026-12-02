// render.js — everything the eye sees: the camera that follows the player,
// the grass and the road, kerbs on the tight corners, the chequered start
// line, tyre marks that stay on the road, the six cars, sparks and dust,
// and speed lines when the car is flat out. No game logic lives here.

import { ROAD_HALF_WIDTH } from './track.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';

export function makeCamera() {
  return { x: 0, y: 0, scale: 0.62, shake: 0 };
}

export function makeFx() {
  return {
    marks: [], // {x1,y1,x2,y2,a} tyre marks, oldest dropped
    sparks: [], // {x,y,vx,vy,life}
    dust: [],
  };
}

export function addTyreMark(fx, x1, y1, x2, y2) {
  fx.marks.push({ x1, y1, x2, y2, a: 0.55 });
  if (fx.marks.length > 700) fx.marks.splice(0, fx.marks.length - 700);
}

export function addSparks(fx, x, y, angle) {
  for (let i = 0; i < 6; i++) {
    const a = angle + Math.PI + (Math.random() - 0.5) * 1.6;
    const sp = 120 + Math.random() * 180;
    fx.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 });
  }
}

function roadPath(ctx, track) {
  ctx.beginPath();
  const pts = track.pts;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const L = CAR_LENGTH;
  const W = CAR_WIDTH;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.roundRect(-L / 2 + 2, -W / 2 + 3, L, W, 7);
  ctx.fill();
  // Body: rounded rectangle, nose to the right.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-L / 2, -W / 2, L, W, 7);
  ctx.fill();
  ctx.strokeStyle = isPlayer ? '#fff' : 'rgba(0,0,0,0.45)';
  ctx.lineWidth = isPlayer ? 2.5 : 1.5;
  ctx.stroke();
  // Nose stripe + cockpit + rear wing.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(L / 2 - 10, -W / 2 + 3, 4, W - 6);
  ctx.fillStyle = '#101418';
  ctx.beginPath();
  ctx.roundRect(-4, -W / 2 + 5, 12, W - 10, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(-L / 2 - 2, -W / 2 - 1, 5, W + 2);
  // Number on the roof, readable at a glance.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 2, 0.5);
  ctx.restore();
  // Player marker: a small white triangle above the car.
  if (isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - CAR_WIDTH);
    ctx.fillStyle = '#ffd60a';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 10); ctx.lineTo(-8, -4); ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

export function render(ctx, view, state) {
  const { track, cars, player, fx, camera, countdown, message } = state;
  const W = view.width;
  const H = view.height;
  // Camera: follow the player, with a shake that grows with drift speed.
  const target = player;
  camera.x += (target.x - camera.x) * 0.12;
  camera.y += (target.y - camera.y) * 0.12;
  const shakeAmp = player.drifting ? 3 : (Math.abs(player.speed) > 460 ? 1.2 : 0);
  const sx = (Math.random() - 0.5) * shakeAmp;
  const sy = (Math.random() - 0.5) * shakeAmp;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Grass: deep green with a subtle checker of mowing strips.
  ctx.fillStyle = '#2f6b2f';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x + sx, -camera.y + sy);

  // Mowing strips: wide alternating bands across the world, cheap and calm.
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let x = -400; x < 3800; x += 320) ctx.fillRect(x, -400, 160, 3200);

  // Road bed: dark asphalt, then a lighter inner stroke for the surface.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  roadPath(ctx, track);
  ctx.strokeStyle = '#3a3f46';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 + 14;
  ctx.stroke();
  roadPath(ctx, track);
  ctx.strokeStyle = '#4a4f57';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  ctx.stroke();

  // Kerbs: red/white dashes where the road bends hard (the hairpins).
  for (let i = 0; i < track.sampleCount; i += 2) {
    if (Math.abs(track.pts[i].curve) < 0.45) continue;
    const p = track.pts[i];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const seg = Math.floor(i / 6) % 2 === 0;
    ctx.strokeStyle = seg ? '#d33' : '#f2f2f2';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(p.x + nx * (ROAD_HALF_WIDTH + 4), p.y + ny * (ROAD_HALF_WIDTH + 4));
    ctx.lineTo(p.x + nx * (ROAD_HALF_WIDTH + 4) + Math.cos(p.angle) * 12, p.y + ny * (ROAD_HALF_WIDTH + 4) + Math.sin(p.angle) * 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - nx * (ROAD_HALF_WIDTH + 4), p.y - ny * (ROAD_HALF_WIDTH + 4));
    ctx.lineTo(p.x - nx * (ROAD_HALF_WIDTH + 4) + Math.cos(p.angle) * 12, p.y - ny * (ROAD_HALF_WIDTH + 4) + Math.sin(p.angle) * 12);
    ctx.stroke();
  }

  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  roadPath(ctx, track);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish: a chequered band across the road at the line.
  const s = track.pts[track.start];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const fx0 = Math.cos(s.angle);
  const fy = Math.sin(s.angle);
  for (let r = -2; r < 2; r++) {
    for (let c = -6; c < 6; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(
        s.x + fx0 * r * 9 - 18 + nx * c * 14,
        s.y + fy * r * 9 - 18 + ny * c * 14,
        9, 14,
      );
    }
  }
  // Gantry posts + banner text above the line.
  ctx.fillStyle = '#e8b23a';
  ctx.fillRect(s.x + nx * (ROAD_HALF_WIDTH + 8) - 4, s.y + ny * (ROAD_HALF_WIDTH + 8) - 4, 8, 8);
  ctx.fillRect(s.x - nx * (ROAD_HALF_WIDTH + 8) - 4, s.y - ny * (ROAD_HALF_WIDTH + 8) - 4, 8, 8);

  // Tyre marks: dark arcs left by drifting cars, fading slowly.
  ctx.strokeStyle = 'rgba(12,12,12,0.62)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const m of fx.marks) {
    ctx.globalAlpha = Math.max(0, m.a);
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Cars, slowest first so the leader draws on top.
  const ordered = [...cars].sort((a, b) => (a.distance || 0) - (b.distance || 0));
  for (const car of ordered) drawCar(ctx, car, car.isPlayer);

  // Sparks.
  ctx.fillStyle = '#ffb703';
  for (const p of fx.sparks) {
    ctx.globalAlpha = Math.max(0, p.life / 0.35);
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // Countdown lights + centre messages live in screen space.
  if (countdown !== null && countdown !== undefined) {
    const cx = W / 2;
    const cy = H * 0.3;
    for (let i = 0; i < 3; i++) {
      const lit = countdown.lit > i;
      ctx.beginPath();
      ctx.arc(cx + (i - 1) * 64, cy, 24, 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ff2e2e' : '#3a0d0d';
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (countdown.go) {
      ctx.fillStyle = '#37d67a';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', cx, cy + 110);
    }
  }
  if (message) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const tw = ctx.measureText(message).width + 48;
    ctx.fillRect(W / 2 - tw / 2, H * 0.42 - 34, tw, 68);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, W / 2, H * 0.42);
    ctx.textBaseline = 'alphabetic';
  }
}
