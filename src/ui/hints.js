// Discovery Coach for KPU Atlas: zero-clutter progressive gesture onboarding.
export const HINTS_STORAGE_KEY = "kpu-atlas-hints-v2";

export const HINT_STEPS = Object.freeze([
  {
    id: "orbit",
    desktopText: "Drag to orbit the 3D KPU pipeline, or click any stage to unfold",
    touchText: "Drag to orbit · hold & glide stages to peek",
    actionLabel: "Unfold S02",
    actionKind: "unfold",
    anchor: null,
  },
  {
    id: "unfold",
    desktopText: "Click a silicon stage or scrub the depth reel to open its internals",
    touchText: "Tap a stage or drag the depth reel to unfold",
    actionLabel: "Open stage",
    actionKind: "unfold",
    anchor: "#depth-reel",
  },
  {
    id: "component",
    desktopText: "Click any plate to X-ray its live weights, PE matrix & 3D Bars",
    touchText: "Tap any plate to inspect matrix & 3D Bars",
    actionLabel: "X-ray plate",
    actionKind: "component",
    anchor: null,
  },
  {
    id: "sheet",
    desktopText: "Drag the bottom deck for Trace, Drone/Edge Missions & 115 Notes",
    touchText: "Swipe up anywhere on the bottom deck",
    actionLabel: "Expand deck",
    actionKind: "sheet",
    anchor: "#sheet-grab",
  },
  {
    id: "models",
    desktopText: "Open Filter to switch custom ASICs (Drone, Glasses, Rover, CubeSat)",
    touchText: "Tap Filter at the bottom for Drone & Edge ASICs",
    actionLabel: "Filter ASICs",
    actionKind: "models",
    anchor: "#btn-filter",
  },
]);

export function defaultHintsState() {
  return { dismissed: false, done: {} };
}

export function loadHintsState(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    const raw = storage?.getItem?.(HINTS_STORAGE_KEY);
    if (!raw) return defaultHintsState();
    const parsed = JSON.parse(raw);
    return {
      dismissed: !!parsed?.dismissed,
      done: parsed?.done && typeof parsed.done === "object" ? { ...parsed.done } : {},
    };
  } catch {
    return defaultHintsState();
  }
}

export function saveHintsState(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    storage?.setItem?.(
      HINTS_STORAGE_KEY,
      JSON.stringify({ dismissed: !!state.dismissed, done: state.done || {} }),
    );
  } catch {}
  return state;
}

export function markHintDone(
  state,
  stepId,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
) {
  if (!state || !stepId || !HINT_STEPS.some((s) => s.id === stepId)) return { state, changed: false };
  if (state.done?.[stepId]) return { state, changed: false };
  const next = {
    dismissed: !!state.dismissed,
    done: { ...(state.done || {}), [stepId]: 1 },
  };
  saveHintsState(next, storage);
  return { state: next, changed: true };
}

export function dismissHints(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const next = { dismissed: true, done: { ...(state?.done || {}) } };
  saveHintsState(next, storage);
  return next;
}

export function resetHints(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const next = defaultHintsState();
  saveHintsState(next, storage);
  return next;
}

export function hintsProgress(state) {
  const done = state?.done || {};
  const completed = HINT_STEPS.filter((s) => !!done[s.id]).length;
  return {
    completed,
    total: HINT_STEPS.length,
    allDone: completed >= HINT_STEPS.length,
    active: !state?.dismissed && completed < HINT_STEPS.length,
  };
}

export function selectActiveHint(
  state,
  { view = "model", sheetSnap = "peek", hasPart = false, isTouch = false } = {},
) {
  if (!state || state.dismissed) return null;
  if (sheetSnap === "full") return null;

  const done = state.done || {};
  const prog = hintsProgress(state);
  if (prog.allDone) return null;

  if (view === "layer" && !hasPart) {
    const compStep = HINT_STEPS.find((s) => s.id === "component");
    if (compStep && !done.component) {
      return {
        ...compStep,
        text: isTouch ? compStep.touchText : compStep.desktopText,
        progress: prog,
      };
    }
    return null;
  }

  if (hasPart || sheetSnap !== "peek") return null;

  for (const id of ["orbit", "unfold", "sheet", "models", "component"]) {
    if (done[id]) continue;
    if (id === "component" && view !== "layer") continue;
    const step = HINT_STEPS.find((s) => s.id === id);
    if (step) {
      return {
        ...step,
        text: isTouch ? step.touchText : step.desktopText,
        progress: prog,
      };
    }
  }
  return null;
}
