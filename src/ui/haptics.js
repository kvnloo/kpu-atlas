// Sound Atlas multisensory tactile engine, native S25 Ultra / iOS Core Haptics bridge,
// iOS 18 switch fallback, growing finger press-ring, and opt-in <8ms Web Audio micro-foley.
// Pure core + browser dispatchers (zero external dependencies; Node-testable).

export const ANDROID_CONSTANTS = Object.freeze({
  CLOCK_TICK: 4,
  CONTEXT_CLICK: 6,
  GESTURE_START: 12,
  GESTURE_END: 13,
  CONFIRM: 16,
  REJECT: 17,
  TOGGLE_ON: 21,
  TOGGLE_OFF: 22,
  GESTURE_THRESHOLD_ACTIVATE: 23,
  GESTURE_THRESHOLD_DEACTIVATE: 24,
  DRAG_START: 25,
  SEGMENT_TICK: 26,
  SEGMENT_FREQUENT_TICK: 27,
})

export const SEM_HINTS = Object.freeze({
  TAP: 50025,
  MICRO: 50062,
  DETENT: 50065,
  SELECTION: 50037,
  PRESS: 50075,
  SETTLE: 50029,
})

export const HOLD_MS = 420
export const ARM_DELAY_MS = 110
export const ARM_HAPTIC_DELAY_MS = 130
export const TOUCH_SLOP_PX = 8
export const FORCE_DELTA = 0.22

export const HAPTIC_VOCAB = Object.freeze({
  micro: {
    rank: 0,
    minGapMs: 26,
    web: 8,
    androidConstant: ANDROID_CONSTANTS.SEGMENT_FREQUENT_TICK,
    semHint: SEM_HINTS.MICRO,
    composition: [{ p: 'LOW_TICK', s: 0.28, d: 0 }],
    ios: { intensity: 0.3, sharpness: 0.74 },
    foley: { freq: 2450, dur: 0.005, q: 12, gain: 0.02 },
  },
  detent: {
    rank: 1,
    minGapMs: 32,
    web: 11,
    androidConstant: ANDROID_CONSTANTS.SEGMENT_TICK,
    semHint: SEM_HINTS.DETENT,
    composition: [{ p: 'TICK', s: 0.56, d: 0 }],
    ios: { intensity: 0.52, sharpness: 0.84 },
    foley: { freq: 1850, dur: 0.007, q: 14, gain: 0.03 },
  },
  touch: {
    rank: 1,
    minGapMs: 36,
    web: 12,
    androidConstant: ANDROID_CONSTANTS.CLOCK_TICK,
    semHint: SEM_HINTS.TAP,
    composition: [{ p: 'LOW_TICK', s: 0.46, d: 0 }],
    ios: { intensity: 0.44, sharpness: 0.65 },
    foley: { freq: 1420, dur: 0.008, q: 10, gain: 0.026 },
  },
  arm: {
    rank: 2,
    minGapMs: 120,
    web: [8, 36, 10],
    androidConstant: ANDROID_CONSTANTS.DRAG_START,
    semHint: SEM_HINTS.SELECTION,
    composition: [{ p: 'QUICK_RISE', s: 0.36, d: 0 }],
    ios: { intensity: 0.38, sharpness: 0.34, continuous: true, durMs: 150 },
    foley: { freq: 380, freqTo: 720, dur: 0.05, q: 6, gain: 0.022 },
  },
  boundary: {
    rank: 3,
    minGapMs: 75,
    web: 16,
    androidConstant: ANDROID_CONSTANTS.GESTURE_START,
    semHint: SEM_HINTS.SETTLE,
    composition: [
      { p: 'LOW_TICK', s: 0.3, d: 0 },
      { p: 'THUD', s: 0.48, d: 12 },
    ],
    ios: { intensity: 0.58, sharpness: 0.28 },
    foley: { freq: 240, dur: 0.018, q: 5, gain: 0.034 },
  },
  drillIn: {
    rank: 3,
    minGapMs: 55,
    web: [10, 32, 16],
    androidConstant: ANDROID_CONSTANTS.TOGGLE_ON,
    semHint: SEM_HINTS.SELECTION,
    composition: [
      { p: 'LOW_TICK', s: 0.34, d: 0 },
      { p: 'TICK', s: 0.62, d: 28 },
    ],
    ios: { intensity: 0.56, sharpness: 0.78 },
    foley: { freq: 1120, freqTo: 1680, dur: 0.022, q: 10, gain: 0.036, harmonic: 1.5 },
  },
  drillOut: {
    rank: 3,
    minGapMs: 55,
    web: [16, 32, 10],
    androidConstant: ANDROID_CONSTANTS.TOGGLE_OFF,
    semHint: SEM_HINTS.MICRO,
    composition: [
      { p: 'TICK', s: 0.52, d: 0 },
      { p: 'LOW_TICK', s: 0.26, d: 28 },
    ],
    ios: { intensity: 0.44, sharpness: 0.52 },
    foley: { freq: 1520, freqTo: 980, dur: 0.022, q: 9, gain: 0.032, harmonic: 0.75 },
  },
  wave: {
    rank: 3,
    minGapMs: 180,
    web: [10, 40, 16],
    androidConstant: ANDROID_CONSTANTS.GESTURE_START,
    semHint: SEM_HINTS.SETTLE,
    composition: [
      { p: 'QUICK_RISE', s: 0.44, d: 0 },
      { p: 'LOW_TICK', s: 0.28, d: 18 },
    ],
    ios: { intensity: 0.48, sharpness: 0.32, continuous: true, durMs: 180 },
    foley: { freq: 320, freqTo: 640, dur: 0.08, q: 5, gain: 0.026 },
  },
  land: {
    rank: 4,
    minGapMs: 90,
    web: 22,
    androidConstant: ANDROID_CONSTANTS.GESTURE_END,
    semHint: SEM_HINTS.SETTLE,
    composition: [
      { p: 'TICK', s: 0.5, d: 0 },
      { p: 'THUD', s: 0.62, d: 12 },
    ],
    ios: { intensity: 0.66, sharpness: 0.46 },
    foley: { freq: 520, freqTo: 880, dur: 0.024, q: 8, gain: 0.032 },
  },
  release: {
    rank: 4,
    minGapMs: 80,
    web: [24, 60, 12],
    androidConstant: ANDROID_CONSTANTS.GESTURE_THRESHOLD_DEACTIVATE,
    semHint: SEM_HINTS.MICRO,
    composition: [
      { p: 'QUICK_FALL', s: 0.56, d: 0 },
      { p: 'LOW_TICK', s: 0.26, d: 24 },
    ],
    ios: { intensity: 0.52, sharpness: 0.36 },
    foley: { freq: 920, freqTo: 420, dur: 0.022, q: 7, gain: 0.03 },
  },
  press: {
    rank: 5,
    minGapMs: 100,
    web: 35,
    androidConstant: ANDROID_CONSTANTS.GESTURE_THRESHOLD_ACTIVATE,
    semHint: SEM_HINTS.PRESS,
    composition: [
      { p: 'CLICK', s: 0.86, d: 0 },
      { p: 'THUD', s: 0.44, d: 14 },
    ],
    ios: { intensity: 0.82, sharpness: 0.74 },
    foley: { freq: 680, freqTo: 1280, dur: 0.02, q: 10, gain: 0.04 },
  },
  keep: {
    rank: 6,
    minGapMs: 100,
    web: [16, 60, 30],
    androidConstant: ANDROID_CONSTANTS.CONFIRM,
    semHint: SEM_HINTS.PRESS,
    composition: [
      { p: 'CLICK', s: 0.56, d: 0 },
      { p: 'CLICK', s: 0.92, d: 48 },
    ],
    ios: { intensity: 0.88, sharpness: 0.86 },
    foley: { freq: 880, freqTo: 1320, dur: 0.028, q: 12, gain: 0.038 },
  },
  error: {
    rank: 6,
    minGapMs: 120,
    web: [12, 40, 12, 40, 12],
    androidConstant: ANDROID_CONSTANTS.REJECT,
    semHint: SEM_HINTS.PRESS,
    composition: [
      { p: 'CLICK', s: 0.72, d: 0 },
      { p: 'CLICK', s: 0.72, d: 36 },
      { p: 'THUD', s: 0.86, d: 36 },
    ],
    ios: { intensity: 0.9, sharpness: 0.62 },
    foley: { freq: 210, freqTo: 165, dur: 0.045, q: 4, gain: 0.042 },
  },
})

const ALIAS = Object.freeze({ tick: 'micro', select: 'touch', cancel: 'release' })
const PRIM_MS = Object.freeze({
  CLICK: 20,
  TICK: 20,
  LOW_TICK: 20,
  QUICK_FALL: 100,
  SPIN: 130,
  QUICK_RISE: 150,
  THUD: 300,
  SLOW_RISE: 500,
})
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
const spanOf = p => (Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p) + 20
const nativeSpanOf = comp => comp.reduce((t, s) => t + (PRIM_MS[s.primitive] ?? 20) + s.delayMs, 0) + 16

export function buildHapticEvent(kind = 'touch', opts = {}) {
  const k = ALIAS[kind] ?? (HAPTIC_VOCAB[kind] ? kind : 'touch')
  const spec = HAPTIC_VOCAB[k]
  const velocity = clamp(Number(opts.velocity) || 0, 0, 1)
  const intensity = clamp(
    (Number.isFinite(opts.intensity) ? opts.intensity : 1) * (1 + 0.18 * velocity),
    0.15,
    1.35,
  )
  const pitch = clamp((Number.isFinite(opts.pitch) ? opts.pitch : 1) * (1 + 0.22 * velocity), 0.6, 1.8)
  const composition = spec.composition.slice(0, 10).map(step => ({
    primitive: step.p,
    scale: +clamp(step.s * intensity, 0.05, 1).toFixed(3),
    delayMs: Math.max(0, Math.min(1000, Math.round(step.d * (1 - 0.18 * velocity)))),
  }))
  const ios = {
    ...spec.ios,
    intensity: +clamp(spec.ios.intensity * intensity, 0.05, 1).toFixed(3),
    sharpness: +clamp(spec.ios.sharpness * (1 + 0.14 * velocity), 0.05, 1).toFixed(3),
  }
  const foley = spec.foley
    ? {
        ...spec.foley,
        freq: Math.round(spec.foley.freq * pitch),
        ...(spec.foley.freqTo ? { freqTo: Math.round(spec.foley.freqTo * pitch) } : {}),
        gain: +(spec.foley.gain * clamp(intensity, 0.35, 1.2)).toFixed(4),
      }
    : null
  return {
    kind: k,
    rank: spec.rank,
    minGapMs: spec.minGapMs,
    spanMs: spanOf(spec.web),
    nativeSpanMs: nativeSpanOf(composition),
    velocity: +velocity.toFixed(3),
    intensity: +clamp(intensity, 0.05, 1).toFixed(3),
    androidConstant: spec.androidConstant,
    semHint: spec.semHint,
    composition,
    ios,
    web: spec.web,
    foley,
  }
}

// Magnetic sticky-notch snap for timeline/chapter sliders (pointer drag only; never traps keyboard).
export function stickySnap(raw, notches = [0, 21.8, 178.4, 348.4, 516.1, 727.0], radius = 8.5) {
  for (const n of notches) {
    if (Math.abs(raw - n) <= radius) return { value: n, snapped: true, notch: n }
  }
  return { value: raw, snapped: false, notch: null }
}

export const SOUND_STORAGE_KEY = 'atlas-sound'

// Default sound is ON in the browser unless the user explicitly persisted '0' (muted).
export function defaultBrowserSound(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    return storage?.getItem?.(SOUND_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

// Zero-asset Web Audio psychoacoustic micro-foley (<25ms damped resonant clicks + gentle fifth shimmer).
function createFoleySynth(win) {
  let ctx = null
  const ensure = () => {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      return ctx
    }
    const AC = win?.AudioContext || win?.webkitAudioContext
    if (!AC) return null
    try {
      ctx = new AC({ latencyHint: 'interactive' })
    } catch {
      try {
        ctx = new AC()
      } catch {
        return null
      }
    }
    return ctx
  }
  const unlock = () => {
    const ac = ensure()
    if (ac?.state === 'suspended') ac.resume().catch(() => {})
  }
  if (win?.addEventListener) {
    win.addEventListener('pointerdown', unlock, { capture: true, passive: true })
    win.addEventListener('keydown', unlock, { capture: true, passive: true })
  }
  if (win?.document?.addEventListener) {
    win.document.addEventListener('visibilitychange', () => {
      if (win.document.hidden && ctx?.state === 'running') ctx.suspend().catch(() => {})
    })
  }
  const schedule = (ac, f) => {
    const t0 = ac.currentTime
    const dur = Math.max(0.005, f.dur)
    const peakGain = clamp((f.gain || 0.03) * 1.45, 0.01, 0.072)
    const osc = ac.createOscillator()
    const filter = ac.createBiquadFilter()
    const g = ac.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(f.freq, t0)
    if (f.freqTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f.freqTo), t0 + dur)
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(f.freqTo ? (f.freq + f.freqTo) * 0.5 : f.freq, t0)
    filter.Q.setValueAtTime(f.q ?? 8, t0)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.linearRampToValueAtTime(peakGain, t0 + 0.0014)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(filter)
    filter.connect(g)
    g.connect(ac.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.005)
    if (f.harmonic) {
      const hOsc = ac.createOscillator()
      const hG = ac.createGain()
      hOsc.type = 'sine'
      hOsc.frequency.setValueAtTime(f.freq * f.harmonic, t0)
      if (f.freqTo) {
        hOsc.frequency.exponentialRampToValueAtTime(Math.max(60, f.freqTo * f.harmonic), t0 + dur)
      }
      hG.gain.setValueAtTime(0.0001, t0)
      hG.gain.linearRampToValueAtTime(peakGain * 0.34, t0 + 0.002)
      hG.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 1.15)
      hOsc.connect(hG)
      hG.connect(ac.destination)
      hOsc.start(t0)
      hOsc.stop(t0 + dur * 1.15 + 0.005)
    }
    return true
  }
  return {
    play(f) {
      if (!f) return false
      const ac = ensure()
      if (!ac) return false
      if (ac.state === 'running') return schedule(ac, f)
      if (ac.state === 'suspended') {
        ac.resume()
          .then(() => {
            if (ac.state === 'running') schedule(ac, f)
          })
          .catch(() => {})
        return true
      }
      return false
    },
  }
}

export function createHapticEngine({
  now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null,
  iosTick = null,
  soundFeel = false,
  foleySynth = null,
} = {}) {
  let lastT = -1e9,
    lastR = -1,
    lastS = 0
  const lastByKind = new Map()
  let soundOn = !!soundFeel
  const synth = foleySynth ?? (win ? createFoleySynth(win) : null)

  function dispatchNative(ev) {
    if (!win) return null
    try {
      if (typeof win.__atlasHaptics?.play === 'function') {
        win.__atlasHaptics.play(ev)
        return 'atlasBridge'
      }
      if (typeof win.AndroidHaptics?.play === 'function') {
        win.AndroidHaptics.play(JSON.stringify(ev))
        return 'androidBridge'
      }
      if (typeof win.webkit?.messageHandlers?.haptics?.postMessage === 'function') {
        win.webkit.messageHandlers.haptics.postMessage(ev)
        return 'iosBridge'
      }
    } catch {}
    return null
  }

  function trigger(kind = 'touch', opts = {}) {
    const ev = buildHapticEvent(kind, opts)
    const t = now()
    if (t - lastT < lastS && ev.rank <= lastR) return { played: false, reason: 'preempted', event: ev }
    const prevK = lastByKind.get(ev.kind) ?? -1e9
    const minGap = opts.velocity
      ? Math.max(18, Math.round(ev.minGapMs * (1 - 0.28 * ev.velocity)))
      : ev.minGapMs
    if (t - prevK < minGap) return { played: false, reason: 'refractory', event: ev }

    lastT = t
    lastR = ev.rank
    lastByKind.set(ev.kind, t)

    let foleyPlayed = false
    if (soundOn && ev.foley && (!nav?.userActivation || nav.userActivation.hasBeenActive)) {
      foleyPlayed = !!synth?.play(ev.foley)
    }

    const bridge = dispatchNative(ev)
    lastS = bridge ? ev.nativeSpanMs : ev.spanMs
    if (bridge) return { played: true, channel: bridge, foley: foleyPlayed, event: ev }

    if (nav?.userActivation && !nav.userActivation.hasBeenActive) {
      return {
        played: foleyPlayed,
        channel: foleyPlayed ? 'foley' : 'blocked-activation',
        foley: foleyPlayed,
        event: ev,
      }
    }
    if (typeof nav?.vibrate === 'function') {
      try {
        nav.vibrate(ev.web)
      } catch {}
      return { played: true, channel: 'web-vibrate', foley: foleyPlayed, event: ev }
    }
    if (iosTick) {
      try {
        iosTick()
      } catch {}
      return { played: true, channel: 'ios-switch', foley: foleyPlayed, event: ev }
    }
    return { played: foleyPlayed, channel: foleyPlayed ? 'foley' : 'noop', foley: foleyPlayed, event: ev }
  }

  return {
    trigger,
    get soundFeel() {
      return soundOn
    },
    setSoundFeel(on) {
      soundOn = !!on
    },
  }
}

// Singleton browser runtime (lazy DOM creation so Node imports stay pure)
let singleton = null
let ringEl = null
let armHapticT = 0
const soundListeners = new Set()

function ensureEngine() {
  if (singleton) return singleton
  let iosLabel = null
  if (
    typeof document !== 'undefined' &&
    document.body &&
    !(typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
  ) {
    iosLabel = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    iosLabel.append(input)
    iosLabel.style.cssText =
      'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:0'
    document.body.append(iosLabel)
  }
  singleton = createHapticEngine({
    iosTick: iosLabel ? () => iosLabel.click() : null,
    soundFeel: defaultBrowserSound(),
  })
  return singleton
}

function ensureRing() {
  if (ringEl || typeof document === 'undefined' || !document.body) return ringEl
  ringEl = document.createElement('div')
  ringEl.className = 'atlas-press-ring'
  ringEl.setAttribute('aria-hidden', 'true')
  document.body.append(ringEl)
  return ringEl
}

let hapticsEnabled = true
export function setHapticsEnabled(on) { hapticsEnabled = !!on }
export function getHapticsEnabled() { return hapticsEnabled }

export function haptic(kind = 'touch', opts) {
  if (!hapticsEnabled) return { played: false, reason: 'disabled' }
  return ensureEngine().trigger(kind, opts)
}

export function setSoundFeel(on) {
  const next = !!on
  ensureEngine().setSoundFeel(next)
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SOUND_STORAGE_KEY, next ? '1' : '0')
  } catch {}
  for (const fn of soundListeners) {
    try {
      fn(next)
    } catch {}
  }
}

export function getSoundFeel() {
  return ensureEngine().soundFeel
}

export function onSoundChange(fn) {
  soundListeners.add(fn)
  return () => soundListeners.delete(fn)
}

export const pressRing = {
  arm(x, y, color) {
    const r = ensureRing()
    if (!r) return
    clearTimeout(armHapticT)
    r.style.translate = `${x}px ${y}px`
    if (color) r.style.setProperty('--c', color)
    r.classList.remove('on', 'out')
    void r.offsetWidth
    r.classList.add('arm')
    armHapticT = setTimeout(() => {
      armHapticT = 0
      haptic('arm', { intensity: 0.72 })
    }, ARM_HAPTIC_DELAY_MS)
  },
  fire(color) {
    clearTimeout(armHapticT)
    armHapticT = 0
    const r = ensureRing()
    if (!r) return
    if (color) r.style.setProperty('--c', color)
    r.classList.add('on')
  },
  move(x, y) {
    if (ringEl) ringEl.style.translate = `${x}px ${y}px`
  },
  hide() {
    clearTimeout(armHapticT)
    armHapticT = 0
    if (!ringEl) return
    ringEl.classList.remove('arm', 'on')
    ringEl.classList.add('out')
  },
}
