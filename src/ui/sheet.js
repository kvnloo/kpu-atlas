// Music Glide / Sound Atlas unified spring bottom sheet physics & gesture controller.
// Pure physics functions exported for Node unit tests; zero layout reads inside rAF!
import { haptic } from './haptics.js'

export const SPRING_K = 520
export const SPRING_ZETA = 0.92
export const SPRING_C = 2 * Math.sqrt(SPRING_K) * SPRING_ZETA
const MAX_STEP = 1 / 60
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)

export function stepSpring(sh, goal, dt, reduce = false) {
  if (reduce) {
    sh.y = goal
    sh.v = 0
    return false
  }
  let rem = Math.min(0.05, Math.max(0, dt))
  while (rem > 1e-6) {
    const h = Math.min(rem, MAX_STEP)
    const a = -SPRING_K * (sh.y - goal) - SPRING_C * sh.v
    sh.v += a * h
    sh.y += sh.v * h
    rem -= h
  }
  if (Math.abs(sh.y - goal) <= 0.35 && Math.abs(sh.v) <= 3.5) {
    sh.y = goal
    sh.v = 0
    return false
  }
  return true
}

export function rubberBand(over, dim = 220) {
  const abs = Math.abs(over)
  return Math.sign(over) * ((0.28 * abs * dim) / (dim + 0.28 * abs))
}

export function pickSnap(y, v, snaps) {
  const proj = y + clamp(v, -2800, 2800) * 0.18
  return Object.entries(snaps).sort((a, b) => Math.abs(a[1] - proj) - Math.abs(b[1] - proj))[0][0]
}

const SNAP_ORDER = ['peek', 'half', 'full']

// Directional swipe-aware detent picker: short decisive flicks (>42px or >380px/s) ALWAYS step cleanly
// instead of stubbornly snapping back, while long/fast flicks can skip straight from peek <-> full!
export function chooseSwipeSnap({ y, s0, v, snaps, current = 'peek' }) {
  const nearest = pickSnap(y, v, snaps)
  if (nearest !== current) return nearest
  const dy = y - s0
  const idx = SNAP_ORDER.indexOf(current)
  if (idx < 0) return nearest
  if ((dy < -42 || v < -380) && idx < SNAP_ORDER.length - 1) return SNAP_ORDER[idx + 1]
  if ((dy > 42 || v > 380) && idx > 0) return SNAP_ORDER[idx - 1]
  return nearest
}

export function computeSnaps({ H, W, peekH = 112, sat = 0, sab = 0, topLimit = 72 }) {
  const wide = W >= 851
  const safePeek = Math.min(Math.max(84, peekH), Math.round(H * 0.36))
  const peek = Math.max(topLimit + 80, H - safePeek - (wide ? 0 : sab))
  if (wide) {
    const halfH = Math.round(clamp(H * 0.45, 340, 430))
    const fullH = Math.round(clamp(H * 0.74, 480, H - Math.max(116, topLimit + 44)))
    return {
      peek,
      half: Math.min(peek - 60, Math.max(topLimit + 64, H - halfH)),
      full: Math.max(topLimit + 48, H - fullH),
    }
  }
  return {
    peek,
    half: Math.min(peek - 60, Math.round(H * 0.46)),
    full: Math.max(66 + sat, topLimit),
  }
}

export function snapOnSelect(currentSnap) {
  if (currentSnap === 'peek') return 'half'
  return currentSnap
}

// Fly a glowing layer-tinted dot from a projected 3D plate right into the bottom deck header dot!
export function flyDotToHeader(screenPt, color, targetEl, reduce = false) {
  if (reduce || !screenPt || !targetEl || typeof document === 'undefined') return
  const r = targetEl.getBoundingClientRect()
  if (!r.width && !r.height) return
  const dot = document.createElement('div')
  dot.className = 'sheet-fly-dot'
  dot.setAttribute('aria-hidden', 'true')
  dot.style.setProperty('--c', color || '#46f5de')
  const sx = screenPt.x,
    sy = screenPt.y
  const ex = r.left + r.width / 2,
    ey = r.top + r.height / 2
  document.body.append(dot)
  const anim = dot.animate(
    [
      { transform: `translate3d(${sx}px, ${sy}px, 0) scale(1.4)`, opacity: 0.95 },
      { transform: `translate3d(${ex}px, ${ey}px, 0) scale(0.85)`, opacity: 1 },
    ],
    { duration: 360, easing: 'cubic-bezier(0.22, 1.18, 0.36, 1)', fill: 'forwards' },
  )
  anim.onfinish = () => dot.remove()
  anim.oncancel = () => dot.remove()
}

export function createGlideSheet({
  sheetEl,
  chromeEl,
  grabEl,
  headerEl,
  bodyEl,
  viewportEl,
  onOcclusion,
  onSnapChange,
  onSwipe,
  isReduced = () => false,
}) {
  const geo = {
    H: window.innerHeight,
    W: window.innerWidth,
    peekH: 112,
    sat: 0,
    sab: 0,
    vpBottom: window.innerHeight,
    topLimit: 72,
  }
  const sh = {
    y: window.innerHeight,
    v: 0,
    target: 'peek',
    active: false,
    drag: null,
    wall: 0,
    near: 'peek',
    committed: 'peek',
  }

  const insetProbe = document.createElement('div')
  insetProbe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;top:0;height:env(safe-area-inset-top,0px);width:env(safe-area-inset-bottom,0px)'
  document.body.append(insetProbe)

  function snaps() {
    return computeSnaps(geo)
  }

  function syncBodyHeight(targetY) {
    if (!bodyEl) return
    const avail = Math.max(0, Math.round(geo.H - targetY - geo.peekH))
    bodyEl.style.maxHeight = avail + 'px'
  }

  function applyTransform(y, settle = false) {
    sheetEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`
    const occ = Math.max(0, geo.vpBottom - y)
    onOcclusion?.(occ, settle)
  }

  function measure(snapImmediate = false) {
    geo.H = window.innerHeight
    geo.W = window.innerWidth
    geo.sat = insetProbe.offsetHeight || 0
    geo.sab = insetProbe.offsetWidth || 0
    const navH = document.querySelector('.navbar')?.offsetHeight || 60
    geo.topLimit = navH + 8
    const vpRect = viewportEl?.getBoundingClientRect()
    geo.vpBottom = vpRect && vpRect.height > 0 ? vpRect.bottom : geo.H
    const chromeH = chromeEl?.offsetHeight || bodyEl?.offsetTop || 112
    if (chromeH >= 72 && chromeH <= geo.H * 0.42) geo.peekH = chromeH
    const S = snaps()
    syncBodyHeight(S[sh.target])
    if (snapImmediate || !sh.drag) {
      sh.y = S[sh.target]
      sh.v = 0
      sh.active = false
      applyTransform(sh.y, true)
    }
  }

  function to(name, velocity = 0, { silent = false } = {}) {
    if (!['peek', 'half', 'full'].includes(name)) return
    const changed = sh.committed !== name
    sh.target = name
    sh.v = velocity
    sh.near = name
    sh.committed = name
    sheetEl.dataset.snap = name
    document.querySelector('#app')?.setAttribute('data-sheet', name)
    const S = snaps()
    syncBodyHeight(S[name])
    if (changed) {
      if (!silent) haptic('touch')
      onSnapChange?.(name)
    }
    if (isReduced()) {
      sh.y = S[name]
      sh.v = 0
      sh.active = false
      sheetEl.classList.remove('animating')
      applyTransform(sh.y, true)
    } else {
      sh.active = true
      sheetEl.classList.add('animating')
    }
  }

  function tick(dt) {
    if (sh.drag || !sh.active) return
    const goal = snaps()[sh.target]
    const stillMoving = stepSpring(sh, goal, dt, isReduced())
    applyTransform(sh.y, !stillMoving)
    if (!stillMoving) {
      sh.active = false
      sheetEl.classList.remove('animating')
    }
  }

  function eatNextClick() {
    const fn = e => {
      e.stopPropagation()
      e.preventDefault()
    }
    window.addEventListener('click', fn, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', fn, { capture: true }), 80)
  }

  function updateLiveDrag(d, clientY, now) {
    const dy = clientY - d.y0
    if (Math.abs(dy) > 4) d.moved = true
    const instV = clamp(((clientY - d.y) / Math.max(4, now - d.t)) * 1000, -3200, 3200)
    d.v = d.v * 0.45 + instV * 0.55
    d.y = clientY
    d.t = now

    const S = snaps()
    let y = d.s0 + dy
    let wall = 0
    if (y < S.full) {
      wall = -1
      y = S.full - rubberBand(S.full - y)
    } else if (y > S.peek) {
      wall = 1
      y = S.peek + rubberBand(y - S.peek)
    }
    if (wall !== 0 && wall !== d.wall) {
      haptic('boundary', { velocity: Math.min(1, Math.abs(d.v) / 1400) })
    }
    d.wall = wall
    sh.y = y
    applyTransform(y, false)

    const near = y > (S.peek + S.half) / 2 ? 'peek' : y > (S.half + S.full) / 2 ? 'half' : 'full'
    if (near !== sh.near) {
      sh.near = near
      sheetEl.dataset.snap = near
      document.querySelector('#app')?.setAttribute('data-sheet', near)
      haptic('detent', { velocity: Math.min(1, Math.abs(d.v) / 1200) })
    }
  }

  function settleLiveDrag(d) {
    const releaseV = performance.now() - d.t > 95 ? 0 : d.v
    const chosen = chooseSwipeSnap({
      y: sh.y,
      s0: d.s0,
      v: releaseV,
      snaps: snaps(),
      current: d.startTarget || sh.target,
    })
    to(chosen, releaseV, { silent: chosen === sh.near })
  }

  const EXCLUDED = 'input, select, textarea, .timeline, [data-no-sheet-drag]'
  const HSCROLL_SEL = '[data-hscroll], .sequence, .trace-chapters, .exp-link-row'

  // Full-pane vertical drag across ALL of .sheet-chrome (pill, title bar, tabs, status pill, padding!)
  // Taps (<8px move) pass straight through to underlying buttons; vertical swipes (>=8px) drag smoothly!
  function bindChromeDrag(el) {
    if (!el) return
    el.addEventListener('pointerdown', e => {
      if (e.button > 0 || sh.drag) return
      if (e.target.closest(EXCLUDED)) return
      const isDirectGrab = !!e.target.closest('.sheet-grab')
      const inHeaderBar = !!headerEl && (e.target === headerEl || headerEl.contains(e.target))
      const now = performance.now()
      sh.drag = {
        id: e.pointerId,
        el,
        x0: e.clientX,
        y0: e.clientY,
        y: e.clientY,
        s0: sh.y,
        startTarget: sh.target,
        t: now,
        v: 0,
        moved: false,
        pending: true,
        isGrab: isDirectGrab,
        allowSwipe: inHeaderBar && !isDirectGrab,
        wall: 0,
      }
    })

    el.addEventListener('pointermove', e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== el) return
      const now = performance.now()
      const ax = Math.abs(e.clientX - d.x0)
      const ay = Math.abs(e.clientY - d.y0)
      if (d.pending) {
        if (d.allowSwipe && ax > 22 && ax > ay * 1.45) {
          return // wait for pointerup to trigger horizontal chapter/layer swipe
        }
        const slop = d.isGrab ? 4 : 8
        if (ay < slop || (!d.isGrab && ay <= ax * 1.05)) return
        d.pending = false
        d.moved = true
        d.y0 = d.y = e.clientY
        d.s0 = sh.y
        d.t = now
        sh.active = false
        sheetEl.classList.add('dragging')
        el.setPointerCapture?.(e.pointerId)
        eatNextClick()
      }
      updateLiveDrag(d, e.clientY, now)
    })

    const finishDrag = e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== el) return
      sh.drag = null
      sheetEl.classList.remove('dragging')
      const dx = e.clientX - d.x0
      const dy = e.clientY - d.y0
      if (d.pending) {
        if (d.allowSwipe && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.45) {
          eatNextClick()
          haptic('detent')
          onSwipe?.(dx < 0 ? 1 : -1)
        }
        return
      }
      if (!d.moved) return
      settleLiveDrag(d)
    }
    const cancelDrag = e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== el) return
      sh.drag = null
      sheetEl.classList.remove('dragging')
      to(sh.target, 0, { silent: true })
    }
    el.addEventListener('pointerup', finishDrag)
    el.addEventListener('pointercancel', cancelDrag)
  }

  bindChromeDrag(chromeEl || grabEl)

  // Desktop trackpad/mouse wheel over .sheet-chrome opens/closes the deck effortlessly!
  let lastWheelSnapAt = 0
  ;(chromeEl || grabEl)?.addEventListener(
    'wheel',
    e => {
      if (e.target.closest(EXCLUDED)) return
      const ax = Math.abs(e.deltaX)
      const ay = Math.abs(e.deltaY)
      if (ay < 16 || ay <= ax * 1.35) return
      const now = performance.now()
      if (now - lastWheelSnapAt < 360) {
        e.preventDefault()
        return
      }
      // Natural scroll up on sheet chrome -> expand; scroll down -> collapse
      const idx = SNAP_ORDER.indexOf(sh.target)
      const nextIdx = e.deltaY > 0 ? Math.min(2, idx + 1) : Math.max(0, idx - 1)
      if (nextIdx !== idx) {
        e.preventDefault()
        lastWheelSnapAt = now
        to(SNAP_ORDER[nextIdx])
      }
    },
    { passive: false },
  )

  // Tap or Enter/Space on the grab handle cycles cleanly peek -> half -> full -> peek
  const cycleGrab = () => {
    const next = sh.target === 'peek' ? 'half' : sh.target === 'half' ? 'full' : 'peek'
    to(next)
  }
  grabEl?.addEventListener('click', cycleGrab)
  grabEl?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      cycleGrab()
    }
  })

  // Full-area Apple Maps / iOS UISheetPresentationController gesture inside #sheet-body!
  // Handles BOTH touch (mobile/tablet, with passive:false scroll handoff) AND mouse/pen vertical drag!
  if (bodyEl) {
    let tDrag = null
    bodyEl.addEventListener(
      'touchstart',
      e => {
        if (e.touches.length !== 1 || sh.drag) {
          tDrag = null
          return
        }
        if (e.target.closest(EXCLUDED)) {
          tDrag = null
          return
        }
        const t = e.touches[0]
        tDrag = {
          id: t.identifier,
          x0: t.clientX,
          y0: t.clientY,
          y: t.clientY,
          s0: sh.y,
          startTarget: sh.target,
          t: performance.now(),
          v: 0,
          moved: false,
          mode: 'pending', // 'pending' | 'sheet' | 'native'
          inHScroll: !!e.target.closest(HSCROLL_SEL),
          wall: 0,
        }
      },
      { passive: true },
    )
    bodyEl.addEventListener(
      'touchmove',
      e => {
        if (!tDrag) return
        if (e.touches.length !== 1) {
          if (tDrag.mode === 'sheet') {
            sheetEl.classList.remove('dragging')
            sh.drag = null
            to(sh.target, 0, { silent: true })
          }
          tDrag = null
          return
        }
        const t = [...e.touches].find(pt => pt.identifier === tDrag.id) || e.touches[0]
        const now = performance.now()
        if (tDrag.mode === 'native') return
        if (tDrag.mode === 'pending') {
          const dx = t.clientX - tDrag.x0
          const dy = t.clientY - tDrag.y0
          if (Math.hypot(dx, dy) < 7) return
          if (Math.abs(dx) > Math.abs(dy) * 1.1 || (tDrag.inHScroll && Math.abs(dx) > Math.abs(dy) * 0.8)) {
            tDrag.mode = 'native'
            return
          }
          const atTop = bodyEl.scrollTop <= 1
          const canScroll = bodyEl.scrollHeight > bodyEl.clientHeight + 2
          const pullDown = dy > 0 && atTop
          const pullUp = dy < 0 && (sh.target !== 'full' || !canScroll)
          if (pullDown || pullUp) {
            tDrag.mode = 'sheet'
            tDrag.y0 = tDrag.y = t.clientY
            tDrag.s0 = sh.y
            tDrag.t = now
            sh.active = false
            sh.drag = tDrag
            sheetEl.classList.add('dragging')
            e.preventDefault()
          } else {
            tDrag.mode = 'native'
            return
          }
        }
        if (tDrag.mode === 'sheet') {
          e.preventDefault()
          updateLiveDrag(tDrag, t.clientY, now)
        }
      },
      { passive: false },
    )
    const endBodyTouch = cancel => {
      if (!tDrag) return
      const d = tDrag
      tDrag = null
      if (d.mode !== 'sheet') return
      sh.drag = null
      sheetEl.classList.remove('dragging')
      if (cancel) {
        to(sh.target, 0, { silent: true })
        return
      }
      eatNextClick()
      settleLiveDrag(d)
    }
    bodyEl.addEventListener('touchend', () => endBodyTouch(false), { passive: true })
    bodyEl.addEventListener('touchcancel', () => endBodyTouch(true), { passive: true })

    // Mouse / pen drag inside #sheet-body (e.g. desktop drag up/down anywhere in the bottom pane!)
    bodyEl.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.button > 0 || sh.drag) return
      if (e.target.closest(EXCLUDED + ', code, pre, a')) return
      sh.drag = {
        id: e.pointerId,
        el: bodyEl,
        x0: e.clientX,
        y0: e.clientY,
        y: e.clientY,
        s0: sh.y,
        startTarget: sh.target,
        t: performance.now(),
        v: 0,
        moved: false,
        pending: true,
        wall: 0,
      }
    })
    bodyEl.addEventListener('pointermove', e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== bodyEl) return
      const now = performance.now()
      const ax = Math.abs(e.clientX - d.x0)
      const ay = Math.abs(e.clientY - d.y0)
      if (d.pending) {
        if (ax >= 10 && ax >= ay) {
          sh.drag = null
          return
        }
        if (ay < 12) return
        const dy = e.clientY - d.y0
        const atTop = bodyEl.scrollTop <= 1
        const canScroll = bodyEl.scrollHeight > bodyEl.clientHeight + 2
        if ((dy > 0 && atTop) || (dy < 0 && (sh.target !== 'full' || !canScroll))) {
          d.pending = false
          d.moved = true
          d.y0 = d.y = e.clientY
          d.s0 = sh.y
          d.t = now
          sh.active = false
          sheetEl.classList.add('dragging')
          bodyEl.setPointerCapture?.(e.pointerId)
          eatNextClick()
        } else {
          sh.drag = null
          return
        }
      }
      updateLiveDrag(d, e.clientY, now)
    })
    const finishBodyMouse = e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== bodyEl) return
      sh.drag = null
      sheetEl.classList.remove('dragging')
      if (d.pending) return
      settleLiveDrag(d)
    }
    bodyEl.addEventListener('pointerup', finishBodyMouse)
    bodyEl.addEventListener('pointercancel', e => {
      const d = sh.drag
      if (!d || d.id !== e.pointerId || d.el !== bodyEl) return
      sh.drag = null
      sheetEl.classList.remove('dragging')
      to(sh.target, 0, { silent: true })
    })
  }

  const ro = new ResizeObserver(() => measure(true))
  if (viewportEl) ro.observe(viewportEl)
  window.addEventListener('resize', () => measure(true))

  return {
    measure,
    to,
    tick,
    get snap() {
      return sh.target
    },
    get y() {
      return sh.y
    },
    get wide() {
      return geo.W >= 851
    },
    snaps,
  }
}
