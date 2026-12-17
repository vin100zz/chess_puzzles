// Sons générés (aucun fichier) et vibration.
import { settings } from './store';

let ctx: AudioContext | null = null;

function tones(list: [number, number, number?][], type: OscillatorType = 'triangle', vol = 0.16) {
  if (!settings.sound) return;
  try {
    ctx = ctx || new AudioContext();
    const t = ctx.currentTime;
    for (const [f, dt, len = 0.11] of list) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t + dt);
      if (type === 'triangle') o.frequency.exponentialRampToValueAtTime(f / 2, t + dt + 0.08);
      g.gain.setValueAtTime(vol, t + dt);
      g.gain.exponentialRampToValueAtTime(0.001, t + dt + len);
      o.connect(g).connect(ctx.destination);
      o.start(t + dt);
      o.stop(t + dt + len + 0.02);
    }
  } catch { /* pas de son */ }
}

export const sound = {
  move: () => tones([[330, 0]]),
  capture: () => tones([[520, 0], [300, 0.05]]),
  success: () => tones([[523, 0, 0.14], [659, 0.09, 0.14], [784, 0.18, 0.26]], 'sine', 0.13),
  error: () => {
    tones([[180, 0, 0.22], [140, 0.1, 0.24]], 'sawtooth', 0.05);
    if (settings.vib && 'vibrate' in navigator) navigator.vibrate(160);
  },
};
