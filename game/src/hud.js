// hud.js — the heads-up display: lap, speed, position, race timer and the
// minimap. DOM text for the numbers (crisp at any size, readable when the
// screenshot shrinks) and a small canvas for the track map. One job: show
// the race state, never change it.

export function makeHud() {
  const root = document.getElementById('hud');
  const els = {};
  for (const id of ['lap', 'speed', 'pos', 'time', 'best', 'msg']) {
    els[id] = root.querySelector('#hud-' + id);
  }
  els.map = root.querySelector('#hud-map');
  els.mapCtx = els.map.getContext('2d');
  return els;
}

export function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

const KMH = 0.42; // world units/s -> km/h, so flat out reads ~220 km/h

export function updateHud(els, state) {
  const { player, cars, track, raceTime, position } = state;
  const lapShown = Math.min(player.lap, 3);
  els.lap.textContent = `LAP ${lapShown}/3`;
  els.speed.textContent = `${Math.max(0, Math.round(Math.abs(player.speed) * KMH))}`;
  els.pos.textContent = `P${position}/6`;
  els.time.textContent = formatTime(raceTime);
  els.best.textContent = player.bestLap ? `BEST ${formatTime(player.bestLap)}` : 'BEST --:--.---';
  // Position colour: green while leading, amber mid-pack, red at the back.
  els.pos.style.background = position === 1 ? '#1f9d4d' : position <= 3 ? '#b8860b' : '#b3261e';

  // Minimap: the whole loop, scaled into the box, with a dot per car.
  const ctx = els.mapCtx;
  const W = els.map.width;
  const H = els.map.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, H);
  // World bounds are 0..3400 x 0..2400; the map is 220x150.
  const sx = W / 3400;
  const sy = H / 2400;
  ctx.beginPath();
  for (let i = 0; i < track.sampleCount; i += 3) {
    const p = track.pts[i];
    if (i === 0) ctx.moveTo(p.x * sx, p.y * sy);
    else ctx.lineTo(p.x * sx, p.y * sy);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (const car of cars) {
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = car.color;
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

// Centre message banner (FINAL LAP, FINISH, ...). Empty string hides it.
export function setMessage(els, text) {
  els.msg.textContent = text || '';
  els.msg.style.display = text ? 'block' : 'none';
}
