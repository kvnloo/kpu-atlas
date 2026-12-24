// Subtle optional WebAudio tactile cues inspired by Tensor Atlas.
// Off by default until toggled or unlocked cleanly on user interaction.

const STORAGE_KEY = 'kpu-atlas-sound-v1';

let ctx = null;
let enabled = false;

try {
  enabled = window.localStorage?.getItem(STORAGE_KEY) === 'on';
} catch {
  enabled = false;
}

function ensureContext() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(freq, duration = 0.055, gainPeak = 0.035, type = 'sine', endFreq = null) {
  if (!enabled) return;
  const audio = ensureContext();
  if (!audio) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq != null) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export const sound = {
  isEnabled() {
    return enabled;
  },
  setEnabled(next) {
    enabled = Boolean(next);
    try {
      window.localStorage?.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }
    if (enabled) tone(520, 0.07, 0.035, 'triangle', 680);
    return enabled;
  },
  toggle() {
    return this.setEnabled(!enabled);
  },
  tick() {
    tone(420, 0.04, 0.025, 'sine', 460);
  },
  switchMode() {
    tone(360, 0.065, 0.03, 'triangle', 510);
  },
  step() {
    tone(580, 0.05, 0.028, 'sine', 640);
  },
  select() {
    tone(480, 0.06, 0.032, 'triangle', 600);
  },
};
