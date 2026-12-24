// Tensor Atlas-style Discovery Coach: quiet, non-blocking tactile step pill
// that advances on real user gestures and remembers dismissal in localStorage.

const STORAGE_KEY = 'kpu-atlas-coach-v1';

export const COACH_STEPS = [
  {
    id: 'play',
    text: 'Press Play or drag the timeline to watch a real 2×2 KPU matmul run cycle by cycle.',
    actionLabel: 'Next tip',
  },
  {
    id: 'inspect',
    text: 'Click any tile on the 3D die — or hit Lift layers — to inspect what each unit does.',
    actionLabel: 'Next tip',
  },
  {
    id: 'learn',
    text: 'Open Learn to explore credit backpressure, Posit+Quire bits, and the energy wall.',
    actionLabel: 'Go to Learn',
    route: '#learn/von-neumann',
  },
  {
    id: 'apps',
    text: 'Try Applications to see why a custom ASIC buys flight time on battery-limited drones.',
    actionLabel: 'Open Drone Lab',
    route: '#apps/drone',
  },
];

export function createCoach() {
  let state = { step: 0, dismissed: false };
  try {
    const saved = JSON.parse(window.localStorage?.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved.step === 'number') {
      state = {
        step: Math.max(0, Math.min(COACH_STEPS.length - 1, saved.step)),
        dismissed: Boolean(saved.dismissed),
      };
    }
  } catch {
    // ignore
  }

  const listeners = new Set();

  function save() {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    for (const fn of listeners) fn(getCurrent());
  }

  function getCurrent() {
    if (state.dismissed) return null;
    const item = COACH_STEPS[state.step];
    if (!item) return null;
    return {
      ...item,
      index: state.step,
      total: COACH_STEPS.length,
    };
  }

  return {
    getCurrent,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    advance(expectedId = null) {
      if (state.dismissed) return;
      if (expectedId && COACH_STEPS[state.step]?.id !== expectedId) return;
      if (state.step < COACH_STEPS.length - 1) {
        state.step += 1;
      } else {
        state.dismissed = true;
      }
      save();
    },
    dismiss() {
      state.dismissed = true;
      save();
    },
  };
}
