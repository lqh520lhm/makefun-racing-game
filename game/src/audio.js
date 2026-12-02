// audio.js — tiny WebAudio bleeps only: countdown beeps, the go tone, a
// finish arpeggio, and a short scrape hiss. No audio files, no network,
// and everything is guarded so a missing AudioContext never breaks play.

export function makeAudio() {
  let ctx = null;
  const ensure = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch { return null; }
    return ctx;
  };
  const tone = (freq, dur, type, vol, when) => {
    const c = ensure();
    if (!c) return;
    try {
      const t = c.currentTime + (when || 0);
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch { /* sound is decoration, never fatal */ }
  };
  return {
    beep: () => tone(440, 0.14, 'square', 0.07),
    go: () => tone(880, 0.35, 'square', 0.09),
    finish: () => { tone(523, 0.16, 'triangle', 0.08, 0); tone(659, 0.16, 'triangle', 0.08, 0.14); tone(784, 0.3, 'triangle', 0.09, 0.28); },
    scrape: () => tone(190, 0.08, 'sawtooth', 0.03),
    click: () => tone(660, 0.05, 'square', 0.04),
  };
}
