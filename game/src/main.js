// main.js — the loop and the race itself: title -> countdown -> racing ->
// results. Owns the clock, the grid, lap bookkeeping, positions and the
// tyre marks; physics lives in car.js / opponents.js, drawing in render.js.

import { buildTrack, progressOf } from './track.js';
import { makePlayerCar, placeOnGrid, stepPlayer, checkLap, raceDistance } from './car.js';
import { makeOpponents, stepOpponent, rankCars } from './opponents.js';
import { makeInput, bindInput } from './input.js';
import { makeCamera, makeFx, render, addTyreMark, addSparks } from './render.js';
import { makeHud, updateHud, setMessage } from './hud.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';

const TOTAL_LAPS = 3;

export function startGame() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const track = buildTrack();
  const input = makeInput();
  const audio = makeAudio();
  const fx = makeFx();
  const camera = makeCamera();
  const hud = makeHud();

  const state = {
    mode: 'title', // title | countdown | race | finished
    raceTime: 0,
    countdownT: 0,
    countdownLit: 0,
    goShownUntil: 0,
    message: '',
    messageUntil: 0,
    player: null,
    opponents: [],
    cars: [],
    position: 6,
    results: null,
  };

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  function buildGrid() {
    state.player = makePlayerCar(track);
    state.player.number = 7;
    state.player.color = '#ffb400';
    state.opponents = makeOpponents(track);
    // Player starts last (row 5) so the race is a fight through the field.
    const grid = [
      [state.opponents[0], 0, 0], [state.opponents[1], 0, 1],
      [state.opponents[2], 1, 0], [state.opponents[3], 1, 1],
      [state.opponents[4], 2, 0], [state.player, 2, 1],
    ];
    for (const [car, row, lane] of grid) placeOnGrid(car, track, row, lane);
    state.cars = [state.player, ...state.opponents];
    for (const car of state.cars) {
      car.lap = 1;
      car.lapStart = 0;
      car.lapTimes = [];
      car.bestLap = null;
      car.finished = false;
      car.finishTime = null;
      car.distance = raceDistance(car, track);
    }
    state.raceTime = 0;
    state.position = 6;
    state.results = null;
    fx.marks.length = 0;
    fx.sparks.length = 0;
    // Camera starts on the grid, not on the player alone.
    camera.x = state.player.x;
    camera.y = state.player.y;
  }

  function startCountdown() {
    buildGrid();
    state.mode = 'countdown';
    state.countdownT = 0;
    state.countdownLit = 0;
    state.goShownUntil = 0;
    setMessage(hud, '');
    audio.beep();
  }

  function finishRace() {
    state.mode = 'finished';
    state.results = rankCars(state.cars, track).map((car) => ({
      name: car.isPlayer ? 'YOU' : car.name,
      number: car.number,
      color: car.color,
      time: car.finishTime,
      bestLap: car.bestLap,
      isPlayer: car.isPlayer,
    }));
    audio.finish();
    showResults();
  }

  function showResults() {
    const panel = document.getElementById('results');
    const rows = state.results.map((r, i) => {
      const t = r.time === null || r.time === undefined ? 'DNF' : formatClock(r.time);
      return `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="swatch" style="background:${r.color}"></span>#${r.number} ${r.name}</td><td>${t}</td><td>${r.bestLap ? formatClock(r.bestLap) : '--'}</td></tr>`;
    }).join('');
    panel.innerHTML = `<h2>FINISH — SWITCHBACK GP</h2>
      <table><tr><th>POS</th><th>DRIVER</th><th>TIME</th><th>BEST LAP</th></tr>${rows}</table>
      <p>Press R to race again</p>`;
    panel.style.display = 'block';
  }

  function formatClock(t) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
  }

  bindInput(input, () => {
    if (state.mode === 'title') { audio.click(); startCountdown(); }
  });
  document.getElementById('title').addEventListener('click', () => {
    if (state.mode === 'title') { audio.click(); startCountdown(); }
  });

  buildGrid();

  let last = performance.now();
  let prevSample = state.player.sample;
  let lastScrapeBeep = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05; // tab-switch clamp

    if (input.restart) {
      input.restart = false;
      document.getElementById('results').style.display = 'none';
      startCountdown();
    }
    if (input.paused) {
      render(ctx, { width: canvas.width, height: canvas.height }, renderState('PAUSED'));
      updateHud(hud, hudState());
      return;
    }

    if (state.mode === 'countdown') {
      state.countdownT += dt;
      const lit = Math.min(3, Math.floor(state.countdownT / 0.7) + 1);
      if (lit !== state.countdownLit && lit <= 3) { state.countdownLit = lit; audio.beep(); }
      if (state.countdownT >= 2.1) {
        state.mode = 'race';
        state.raceTime = 0;
        state.goShownUntil = 0.9;
        audio.go();
        for (const car of state.cars) { car.lapStart = 0; }
      }
    } else if (state.mode === 'race') {
      state.raceTime += dt;
      if (state.goShownUntil > 0) state.goShownUntil -= dt;
      prevSample = state.player.sample;
      const fxHooks = { sparks: (x, y, a) => addSparks(fx, x, y, a) };
      stepPlayer(state.player, input, dt, track, state.raceTime, fxHooks);
      const lapEvent = checkLap(state.player, track, prevSample, state.raceTime);
      if (lapEvent === 'lap') {
        if (state.player.lap === 3) {
          setMessage(hud, 'FINAL LAP');
          state.messageUntil = 2.5;
        } else {
          setMessage(hud, `LAP ${state.player.lap}/3`);
          state.messageUntil = 1.6;
        }
        audio.beep();
      } else if (lapEvent === 'finish') {
        finishRace();
      }
      for (const ai of state.opponents) {
        const aiPrev = ai.sample;
        stepOpponent(ai, dt, track, state.raceTime, state.player.distance);
        checkLap(ai, track, aiPrev, state.raceTime);
        ai.distance = raceDistance(ai, track);
      }
      state.player.distance = raceDistance(state.player, track);
      state.position = rankCars(state.cars, track).findIndex((c) => c.isPlayer) + 1;

      // Tyre marks: two per rear wheel while drifting, plus a scrape beep.
      if (state.player.drifting) {
        const px = Math.cos(state.player.angle);
        const py = Math.sin(state.player.angle);
        const nx = -py;
        const ny = px;
        const bx = state.player.x - px * 14;
        const by = state.player.y - py * 14;
        for (const side of [-9, 9]) {
          addTyreMark(fx, bx + nx * side, by + ny * side, bx + nx * side - state.player.vx * dt, by + ny * side - state.player.vy * dt);
        }
      }
      if (state.player.scraping && state.raceTime - lastScrapeBeep > 0.25) {
        lastScrapeBeep = state.raceTime;
        audio.scrape();
      }
      if (state.messageUntil > 0) {
        state.messageUntil -= dt;
        if (state.messageUntil <= 0) setMessage(hud, '');
      }
      // Fade old marks a touch each frame so the road never goes black.
      if (fx.marks.length > 0 && Math.random() < 0.02) {
        for (const m of fx.marks) m.a *= 0.999;
      }
    }

    // Sparks decay.
    for (let i = fx.sparks.length - 1; i >= 0; i--) {
      const p = fx.sparks[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) fx.sparks.splice(i, 1);
    }

    render(ctx, { width: canvas.width, height: canvas.height }, renderState(null));
    updateHud(hud, hudState());
  }

  function renderState(pausedMsg) {
    const countdown = state.mode === 'countdown'
      ? { lit: state.countdownLit, go: false }
      : (state.mode === 'race' && state.goShownUntil > 0 ? { lit: 3, go: true } : null);
    return {
      track, cars: state.cars, player: state.player, fx, camera,
      countdown,
      message: pausedMsg || (state.mode === 'title' ? '' : null),
    };
  }

  function hudState() {
    return {
      player: state.player, cars: state.cars, track,
      raceTime: state.raceTime, position: state.position,
    };
  }

  // Test hooks: the playtest driver reads these, never the player.
  window.__game = {
    state, track, input,
    start: startCountdown,
    progressOf: (car) => progressOf(track, car.sample),
  };

  // Screenshot mode: ?shot=start|race|hairpin|finish&seed=N renders one
  // frozen frame and stops — the shot script waits for __shotReady.
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  if (shotName) {
    document.getElementById('title').style.display = 'none';
    const seed = Number(params.get('seed') || '1');
    applyShot({ track, fx, state, camera }, shotName, seed);
    if (shotName === 'finish') showResults();
    render(ctx, { width: canvas.width, height: canvas.height }, renderState(null));
    updateHud(hud, hudState());
    window.__shotReady = true;
    return;
  }

  document.getElementById('title').style.display = 'block';
  requestAnimationFrame(frame);
}

startGame();
