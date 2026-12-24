import { OrthographicCamera, Vector3 } from 'three'
import { Renderer, terrainGeom, terrainToWorld } from './gl.js'
import { CanvasRenderer } from './canvas.js'
import { makeFallbackGraph } from './adapter.js'
import { arrange, detailSize, ease, fitScale, mix, pickSheet, prepare } from './unfold.js'
import { Labels, HoverLabel } from './spatial-labels.js'
import { clamp, N } from './adapter.js'
import { haptic, pressRing, ARM_DELAY_MS, HOLD_MS, TOUCH_SLOP_PX, FORCE_DELTA } from '../ui/haptics.js'
import { terrainReadHtml } from '../ui/terrain-read.js'

const home = { yaw: 0.5, pitch: 0.265, magnification: 1, x: 0, y: 0 }
const layerHome = { ...home, pitch: 0.19, yaw: 0.52 }
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
const viewKeys = Object.keys(home)
const partNumber = id => (id?.startsWith('layer-') ? +id.slice(6) : 0)
const layerKind = l => (l === 2 ? 'ple' : l % 4 === 0 ? 'sparse' : 'delta')
const vec = new Vector3()
const zoomDamp = mag => (mag <= 1.05 ? 1 : Math.max(0, 1 - (mag - 1.05) / 0.85))

export class SceneView {
  constructor(element, onSelect) {
    this.el = element
    this.canvas = element.querySelector('canvas')
    this.onSelect = onSelect
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 240)
    this.view = { ...home }
    this.aim = { ...home }
    this.vel = { yaw: 0, pitch: 0, x: 0, y: 0 }
    this.driftTime = 0
    this.lastTapAt = 0
    this.lastTapPos = null
    this.lastHoverAt = 0
    this.loupeActive = false
    this.loupeLastId = null
    this.loupeLastKind = null
    this.homePose = { ...home }
    this.layerHomePose = { ...layerHome }
    this.detailFactory = null
    this.bottomOcc = 0
    this.insetFit = 0
    this.visH = 0
    this.selectedId = null
    this.spotlightIds = null
    this.spotlightLevel = 0
    this.spotlightTarget = 0
    this.spotlightPulse = 0
    this.spotlightT = null
    this.spotlightStrong = false
    this.focusAfterMotion = null
    this.onEmptyTap = null
    this.onOrbit = null
    this.points = new Map()
    this.variants = new Map()
    this.model = prepare(makeFallbackGraph())
    this.time = this.phase = this.current = this.lastDraw = 0
    this.open = this.solo = 0
    this.isolated = false
    this.focus = 1
    this.showLabels = true
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.labels = new Labels(element.querySelector('.labels'), this)
    this.tip = new HoverLabel(element.querySelector('.hover'), this)
    const ctx = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'low-power',
    })
    this.renderer = ctx ? new Renderer(this.canvas, ctx) : new CanvasRenderer(this.canvas)
    this.lowPower = !ctx
    this.canvas.dataset.backend = ctx ? 'webgl2' : 'canvas2d'
    this.renderer.load(this.model)
    this.labels.mount(this.model)
    this.invalidateLayout()
    this.listen()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(element)
    this.resize()
  }
  invalidateLayout() {
    this.layoutDirty = this.cameraDirty = this.dirty = true
  }
  resize(force = false) {
    const w = this.el.clientWidth,
      h = this.el.clientHeight
    if (!w || !h) return
    const dpr = Math.min(2, Math.max(1, devicePixelRatio), Math.sqrt(2800000 / (w * h)))
    // Assigning unchanged canvas dimensions would clear the previous frame
    // just as the user starts opening a sheet.
    if (!force && this.w === w && this.h === h && this.dpr === dpr) return
    if (this.w && (this.w !== w || this.h !== h)) this.clearHover()
    const stageTopH = document.querySelector('.stage-top')?.offsetHeight || (w < 650 ? 116 : 86)
    this.topSafe = clamp(stageTopH + 4, w < 650 ? 74 : 84, Math.round(h * 0.32))
    this.w = w
    this.h = h
    this.dpr = dpr
    this.renderer.size(w, h, dpr)
    this.cameraDirty = this.dirty = true
    if (this.mode) this.updateCamera()
  }
  reset(jump = false) {
    const end = this.mode === 'layer' ? this.layerHomePose : this.homePose
    this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
    if (this.motion) this.motion.to = { ...end }
    Object.assign(this.aim, end)
    if (jump || this.reduce) Object.assign(this.view, end)
    this.cameraDirty = this.dirty = true
    this.clearHover()
  }
  setGraph(modelGraph, { detailFactory = null, homePose = null, instant = true, preserveView = false } = {}) {
    const prevView = preserveView ? { ...this.view } : null
    const prevAim = preserveView ? { ...this.aim } : null
    this.variants.clear()
    this.detailFactory = detailFactory
    this.detail = null
    this.motion = null
    this.transfer = null
    this.isolation = null
    this.follow = false
    this.wheel = null
    this.open = 0
    this.solo = 0
    this.isolated = false
    this.focus = 1
    this.layer = 1
    this.current = 0
    this.selectedId = null
    this.spotlightIds = null
    this.spotlightLevel = 0
    this.spotlightTarget = 0
    this.spotlightPulse = 0
    this.spotlightT = null
    this.spotlightStrong = false
    this.focusAfterMotion = null
    this.clearHover()
    this.setPlanetSource(modelGraph.planetSource || null)
    this.model = prepare(modelGraph)
    this.homePose = homePose ? { ...home, ...homePose } : { ...home }
    this.renderer.load(this.model)
    this.labels.mount(this.model)
    if (this.model.hasCustomWeights) {
      this.renderer.update(this.model, this.pass, 1)
    } else if (this.pass) {
      this.renderer.update(this.model, this.pass, this.layer || 1)
    }
    this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
    if (preserveView && prevView && prevAim) {
      Object.assign(this.view, prevView)
      Object.assign(this.aim, prevAim)
    } else {
      Object.assign(this.aim, this.homePose)
      if (instant || this.reduce) Object.assign(this.view, this.homePose)
      else {
        // Gentle cinematic breath-in glide when switching models
        this.view.yaw = this.homePose.yaw - 0.14
        this.view.magnification = Math.max(0.84, this.homePose.magnification * 0.92)
      }
    }
    this.mode = 'model'
    this.el.dataset.state = 'model'
    this.invalidateLayout()
  }
  focusPart(id, { zoom = null, faceOn = false } = {}) {
    const part = this.detail?.byId?.get(id) || this.model?.byId?.get(id)
    if (!part || !this.w || !this.h) return
    const p = part.pose || part
    this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
    if (faceOn) {
      // Exact closed-form orthographic framing onto an expanded Level-3 component plate!
      // Detail plates extrude into Bars & Sinks at this depth: a 3/4 view shows
      // the sheet face and the signed relief along its normal at once.
      const relief = !!this.detail?.byId?.get(id)?.rows
      // Portrait turns the long tensor axis into depth so the terrain fills
      // the tall stage instead of a thin strip across it.
      const portrait = this.w < this.h * 0.8
      const targetYaw = relief ? (portrait ? 0.84 + Math.PI / 2 : 0.84) : 0.28
      // Low 3/4 over the landed zero-plane: high enough to read the grid,
      // low enough that bars read as a skyline and sinks hang visibly below.
      const targetPitch = relief ? (portrait ? 0.3 : 0.3) : 0.12
      const targetMag = clamp(zoom ?? 1.66, 1.15, 2.5)
      const topSafe = this.topSafe || (this.w < 650 ? 96 : 90)
      const fitH = Math.max(160, this.h - topSafe - this.insetFit * 0.88)
      const baseScale = this.model.fitScale
        ? this.model.fitScale(this.w, fitH, this.open, this.solo)
        : fitScale(this.w, fitH, this.open, this.solo)
      const targetScale = baseScale * targetMag
      const focus = this.model.byId.get('layer-' + this.focus)
      const track = focus && !this.model.staticLayout ? focus.x * Math.sin(this.open * Math.PI) * 0.18 : 0
      const px = p.x - track
      const py = p.y
      const pz = p.z
      const sxWorld = px * Math.cos(targetYaw) - pz * Math.sin(targetYaw)
      const syWorld =
        -px * Math.sin(targetYaw) * Math.sin(targetPitch) +
        py * Math.cos(targetPitch) -
        pz * Math.cos(targetYaw) * Math.sin(targetPitch)
      this.aim.yaw = targetYaw
      this.aim.pitch = targetPitch
      this.aim.magnification = targetMag
      this.aim.x = clamp(-sxWorld * targetScale, -this.w * 0.92, this.w * 0.92)
      this.aim.y = clamp(syWorld * targetScale, -this.h * 0.72, this.h * 0.72)
      if (relief) this.frameRelief(p, topSafe)
      if (this.reduce) Object.assign(this.view, this.aim)
      this.cameraDirty = this.dirty = true
      return
    }
    const visH = Math.max(150, this.visH || this.h)
    // Project relative to visible upper canvas center so tapped plates never hide behind the bottom deck
    const cur = this.screen(p.x, p.y, p.z)
    const topSafe = this.topSafe || 68
    const midY = (topSafe + visH) * 0.5
    const pullY = cur.y > visH - 44 || cur.y < topSafe + 24 ? 0.78 : 0.45
    const offsetX = (this.w / 2 - cur.x) * 0.48
    const offsetY = (midY - cur.y) * pullY
    this.aim.x = clamp(this.aim.x + offsetX, -this.w * 0.42, this.w * 0.42)
    this.aim.y = clamp(this.aim.y + offsetY, -this.h * 0.36, this.h * 0.36)
    if (zoom != null) this.aim.magnification = clamp(Math.max(this.aim.magnification, zoom), 0.7, 2.2)
    this.cameraDirty = this.dirty = true
  }
  // Solve the deep-zoom framing numerically from the real camera: size the
  // plate plus its full relief to ~60% of the visible stage, then center it.
  // The occlusion offset in updateCamera() keeps this centered as the sheet moves.
  frameRelief(p, topSafe) {
    const saved = { ...this.view }
    const savedInset = this.insetFit
    this.insetFit = Math.min(this.bottomOcc, (this.h || 900) * 0.46)
    this.reliefPending = { id: this.selectedId, topSafe }
    // Frame the landed (horizontal) terrain: zero-plane footprint plus the
    // tallest bar and deepest sink it can reach at full blend.
    const g = terrainGeom(p, 1, this.terrainDepth(), this.terrainLift())
    const corners = []
    for (const lx of [-g.height, g.height])
      for (const ly of [-0.5, 0.5])
        for (const lz of [-0.5, 0.5]) {
          const w = terrainToWorld(g, lx, ly * g.rowSpan, lz * g.colSpan)
          corners.push([w.x, w.y, w.z])
        }
    const measure = () => {
      this.updateCamera()
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity
      for (const c of corners) {
        const s = this.screen(...c)
        x0 = Math.min(x0, s.x)
        x1 = Math.max(x1, s.x)
        y0 = Math.min(y0, s.y)
        y1 = Math.max(y1, s.y)
      }
      return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
    }
    Object.assign(this.view, this.aim, { magnification: 1 })
    const one = measure()
    const occ = clamp(this.bottomOcc, 0, Math.max(0, this.h - topSafe - 140))
    // Reserve the provenance chip's band so it never sits on the relief.
    const band = this.w < 650 ? 34 : 0
    topSafe += band
    const visH = Math.max(120, this.h - topSafe - occ)
    const fit = Math.min(
      (visH * 0.9) / Math.max(1, one.y1 - one.y0),
      (this.w * (this.w < 650 ? 0.96 : 0.62)) / Math.max(1, one.x1 - one.x0),
    )
    // Stay under the wheel ceiling (4.8) so the first scroll never snaps.
    const mag = clamp(fit, 1.45, 4.6)
    // Scale about the screen center, then null the residual offset.
    this.aim.magnification = mag
    this.aim.x *= mag
    this.aim.y *= mag
    for (let i = 0; i < 2; i++) {
      Object.assign(this.view, this.aim)
      const m = measure()
      this.aim.x += this.w / 2 - m.cx
      this.aim.y += topSafe + visH / 2 - m.cy
    }
    this.terrainMag = mag
    Object.assign(this.view, saved)
    this.insetFit = savedInset
    this.updateCamera()
  }
  setBottomOcclusion(px, settle = false) {
    const next = Math.max(0, Number.isFinite(px) ? px : 0)
    if (Math.abs(next - this.bottomOcc) < 0.25 && !settle) return
    this.bottomOcc = next
    if (settle && this.reduce) this.insetFit = Math.min(next, (this.h || 900) * 0.34)
    this.cameraDirty = this.dirty = true
    this.reframeRelief()
  }
  // The sheet opening changes scale and occlusion after focusPart() ran, so a
  // pending relief framing is re-solved against the final inset until the user
  // takes the camera (pointerdown / wheel clears it).
  reframeRelief() {
    const r = this.reliefPending
    if (!r || this.selectedId !== r.id || this.mode !== 'layer') return
    const part = this.detail?.byId?.get(r.id)
    if (!part) return
    this.frameRelief(part.pose || part, r.topSafe)
    if (this.reduce) Object.assign(this.view, this.aim)
    this.cameraDirty = this.dirty = true
  }
  setPlanetSource() {
    this.planets = null
    this.lensOn = false
    this.lensBlend = 0
  }
  updateLens() {}
  lensState() {
    return null
  }
  planetAt() {
    return null
  }
  setPlanetHover() {}
  isTerrainActive() {
    return (this.terrainBlend || 0) > 0.45
  }
  setTerrainMode(on) {
    if (this.mode !== 'layer' || !this.selectedId) return false
    const part = this.detail?.byId?.get(this.selectedId)
    if (!part?.rows) return false
    if (on) {
      if (this.motion || this.open < 0.99) {
        this.motion = null
        this.open = 1
        this.el.dataset.state = 'layer'
        this.plan = arrange(this.model, this.detail, this.focus, 1, this.solo)
        this.layoutDirty = false
      }
      this.focusPart(this.selectedId, { faceOn: true })
      const tm = Math.max(1.45, this.terrainMag || 1.66)
      this.aim.magnification = Math.max(this.aim.magnification, tm * 1.06)
    } else {
      this.reliefPending = null
      this.aim.magnification = 1.04
      this.aim.x = 0
      this.aim.y = 0
      this.aim.pitch = this.layerHomePose.pitch
      this.aim.yaw = this.layerHomePose.yaw
    }
    this.cameraDirty = this.dirty = true
    return true
  }
  // Onion layer 5: an expanded detail plate extrudes in place into Bars & Sinks
  // once the camera is past the X-ray depth. Zooming back out flattens it.
  updateTerrain(dt) {
    const id = this.selectedId
    const part = this.mode === 'layer' && id ? this.detail?.byId?.get(id) : null
    const ready = part?.rows && this.open > 0.98 && !this.motion && this.renderer.syncTerrain
    // Extrusion window sits just below the solved deep-zoom depth, so the first
    // scroll-out flattens the terrain back to X-ray before the plate collapses.
    const tm = Math.max(1.45, this.terrainMag || 1.66)
    const goal = ready ? clamp((this.view.magnification - tm * 0.8) / (tm * 0.17), 0, 1) : 0
    const target = goal * goal * (3 - 2 * goal)
    if (ready) this.terrainId = id
    if (ready && !this._reliefReady) this.reframeRelief()
    this._reliefReady = !!ready
    const cur = this.terrainBlend || 0
    if (Math.abs(cur - target) > 0.002) {
      this.terrainBlend = this.reduce ? target : mix(cur, target, 1 - Math.exp(-dt * 7))
      this.dirty = true
    } else if (cur !== target) {
      this.terrainBlend = target
      this.dirty = true
    }
    if (this.terrainBlend < 0.5 && this.terrainHover) this.setTerrainHover(null)
    if (!this.terrainBlend) this.terrainId = ready ? id : null
  }
  terrainChipEl() {
    if (!this._terrainChip) {
      const chip = document.createElement('div')
      chip.className = 'terrain-chip'
      chip.hidden = true
      chip.setAttribute('aria-live', 'polite')
      const read = document.createElement('div')
      read.className = 'terrain-read'
      read.hidden = true
      this.el.append(chip, read)
      this._terrainChip = chip
      this._terrainRead = read
    }
    return this._terrainChip
  }
  // Landed terrain depth (columns axis) as a share of its width: a wide
  // skyline on landscape screens, a squarer field on portrait phones.
  // Portrait stages are width-bound, so the relief grows taller instead:
  // bars fill the height and read as a skyline, not a checkerboard.
  terrainLift() {
    return this.w < this.h * 0.8 ? 1.6 : 1
  }
  terrainDepth() {
    return this.w && this.w < this.h * 0.8 ? 0.85 : 0.32
  }
  positionTerrainChip() {
    const chip = this.terrainChipEl()
    const on = (this.terrainBlend || 0) > 0.5 && this.terrainId
    if (!on) {
      if (!chip.hidden) chip.hidden = true
      if (!this._terrainRead.hidden) this._terrainRead.hidden = true
      return
    }
    const part = this.detail?.byId?.get(this.terrainId)
    const prov = this.terrainProvenance?.(this.terrainId) || 'Spectral crop (synthetic)'
    const key = this.terrainId + '|' + prov
    if (chip.dataset.key !== key) {
      chip.dataset.key = key
      chip.style.setProperty('--tone', part?.color || '#8ff')
      chip.innerHTML =
        `<b>Bars &amp; Sinks</b><span>${part?.rows ?? ''}×${part?.cols ?? ''} cells · ` +
        `<i class="up">+w rise</i> <i class="dn">−w sink</i></span><em>${prov}</em>`
    }
    chip.style.top = (this.topSafe || 90) + 6 + 'px'
    chip.hidden = false
  }
  setTerrainHover(info, at = null, sticky = false) {
    this.terrainChipEl()
    const read = this._terrainRead
    const prev = this.terrainHover?.index ?? -1
    this.terrainHover = info || null
    if ((info?.index ?? -1) !== prev) this.dirty = true
    if (!info) {
      read.hidden = true
      return
    }
    this.fillTerrainRead(info, at, '')
    read.dataset.sticky = sticky ? '1' : ''
  }
  fillTerrainRead(info, at, peak) {
    const read = this._terrainRead
    const key = `${info.plateId}|${info.index}|${info.raw}|${peak}`
    if (read.dataset.key !== key) {
      read.dataset.key = key
      read.innerHTML = terrainReadHtml(info, peak, this.terrainRms?.(info.plateId) ?? null)
      read.dataset.kind = info.raw >= 0 ? 'bar' : 'sink'
    }
    read.dataset.peak = peak
    if (at) {
      read.style.left = clamp(at.x + 14, 8, this.w - 190) + 'px'
      read.style.top = clamp(at.y - 40, 8, this.h - 60) + 'px'
    }
    read.hidden = false
  }
  // Screen box of the live terrain (zero-plane footprint plus the reach of
  // its bars and sinks at the current blend), so overlays can sit in clear air.
  terrainBox() {
    const t = this.renderer.terrain
    if (!t?.geom || !t.mesh.visible) return null
    const g = t.geom,
      H = t.height * t.blend
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    for (const lx of [-H, H])
      for (const ly of [-0.5, 0.5])
        for (const lz of [-0.5, 0.5]) {
          const w = terrainToWorld(g, lx, ly * g.rowSpan, lz * g.colSpan)
          const s = this.screen(w.x, w.y, w.z)
          x0 = Math.min(x0, s.x)
          x1 = Math.max(x1, s.x)
          y0 = Math.min(y0, s.y)
          y1 = Math.max(y1, s.y)
        }
    return { x0, x1, y0, y1 }
  }
  // Idle callout: with no hover, name the tallest bar or deepest sink so the
  // first frame of the terrain already answers "what am I looking at?". It is
  // pinned in the clear air above the field with a leader down to the peak tip.
  positionTerrainPeak() {
    const read = this._terrainRead
    if (this.terrainHover || this.terrainOverride) {
      if (read.dataset.peak && !this.terrainHover) read.hidden = true
      return
    }
    const peak = this.renderer.terrainPeak?.()
    const at = peak && this.screen(peak.tip.x, peak.tip.y, peak.tip.z)
    const visH = this.visH || this.h
    const box = this.terrainBox()
    const top = (this.topSafe || 64) + (this.w < 650 ? 40 : 4)
    if (!peak || !at || !box || at.depth > 1 || at.y > visH - 24 || at.y < top) {
      if (read.dataset.peak) read.hidden = true
      return
    }
    this.fillTerrainRead(peak, null, '1')
    read.dataset.sticky = ''
    const rw = read.offsetWidth || 190,
      rh = read.offsetHeight || 26
    // Callout bottom sits ~30px above the tallest visible point of the field.
    const y = Math.max(top, Math.min(box.y0, at.y) - 30 - rh)
    const x = clamp(at.x - rw / 2, 8, this.w - rw - 8)
    read.style.left = Math.round(x) + 'px'
    read.style.top = Math.round(y) + 'px'
    const stem = at.y - (y + rh)
    read.style.setProperty('--stem', Math.max(0, stem - 3).toFixed(0) + 'px')
    read.style.setProperty('--lx', (at.x - x).toFixed(0) + 'px')
    if (stem < 8) read.hidden = true
  }
  terrainAt(x, y) {
    if (!this.renderer.terrainPick || (this.terrainBlend || 0) < 0.5) return null
    return this.renderer.terrainPick((2 * x) / this.w - 1, 1 - (2 * y) / this.h, this.camera)
  }
  setSelected(id) {
    if (this.selectedId === id) return
    this.selectedId = id || null
    this.dirty = true
  }
  setSpotlight(ids, { pulse = true, t = null, strong = false } = {}) {
    const list = Array.isArray(ids) ? ids.filter(Boolean) : ids ? [ids] : []
    if (!list.length) return this.clearSpotlight()
    this.spotlightIds = new Set(list)
    this.spotlightTarget = 1
    this.spotlightStrong = !!strong
    if (pulse) {
      const part = this.detail?.byId?.get(list[0]) || this.model?.byId?.get(list[0])
      this.spotlightT = t != null ? t : part?.t != null ? part.t : null
      this.spotlightPulse = this.spotlightT != null ? 1 : 0
    } else {
      this.spotlightPulse = 0
    }
    this.dirty = true
  }
  clearSpotlight() {
    if (!this.spotlightTarget && !this.spotlightIds && !this.spotlightStrong) return
    this.spotlightTarget = 0
    this.spotlightPulse = 0
    this.spotlightStrong = false
    this.dirty = true
  }
  refreshPlate(plateId, inDetail = false) {
    const g = inDetail ? this.detail : this.model
    if (g?.hasCustomWeights && this.renderer.updatePlate) {
      this.renderer.updatePlate(g, plateId)
      this.dirty = true
    }
  }
  screenOf(id) {
    const part = this.detail?.byId?.get(id) || this.model?.byId?.get(id)
    if (!part || !this.w || !this.h) return null
    const p = part.pose || part
    const pt = this.screen(p.x, p.y, p.z)
    const rect = this.canvas.getBoundingClientRect()
    return { x: rect.left + pt.x, y: rect.top + pt.y, color: part.color }
  }
  refreshWeights(subset = null) {
    if (this.model?.hasCustomWeights) this.renderer.update(this.model, this.pass, this.focus, subset)
    if (this.detail?.hasCustomWeights) this.renderer.update(this.detail, this.pass, this.focus)
    this.dirty = true
  }
  setLabels(flag) {
    this.showLabels = flag
    this.labels.el.hidden = !flag
    this.cameraDirty = this.dirty = true
  }
  isolate(flag) {
    this.isolated = flag
    this.clearHover()
    this.isolation = { from: this.solo, to: flag ? 1 : 0, time: 0 }
    this.invalidateLayout()
  }

  // Geometry, cameras and annotations share this single, reversible progress
  // value. Interrupted motion starts at its actual on-screen position.
  travel(end, target, duration = 0.91) {
    const to = { ...target }
    const tau = Math.PI * 2
    to.yaw += tau * Math.round((this.view.yaw - to.yaw) / tau)
    this.motion = {
      from: { ...this.view },
      to,
      start: this.open,
      end,
      time: 0,
      duration: duration * Math.max(0.2, Math.abs(end - this.open)),
    }
    this.clearHover()
    this.invalidateLayout()
    this.el.dataset.state = end ? 'opening' : 'closing'
  }
  activate(layer) {
    if (this.model.staticLayout) return
    const key = this.detailFactory ? 'custom-' + layer : layerKind(layer)
    if (!this.variants.has(key))
      this.variants.set(
        key,
        prepare(this.detailFactory ? this.detailFactory(layer) : makeFallbackGraph()),
      )
    const graph = this.variants.get(key)
    if (this.detail !== graph) {
      this.detail = graph
      this.renderer.load(this.model, graph)
      this.labels.mount(graph)
    }
    if (this.focus !== layer) this.clearHover()
    this.focus = layer
    this.renderer.update(graph, this.pass, layer)
    this.invalidateLayout()
  }
  set(mode, pass, layer, expertInput = false, playing = false, example) {
    this.example = example
    const previous = this.mode
    const nextToken = pass !== this.pass
    const changedLayer = layer !== this.layer
    this.mode = mode
    this.pass = pass
    this.layer = layer
    const changed = []
    if (!this.model.hasCustomWeights) {
      for (const p of this.model.plates) {
        if (!p.layer) continue
        const selected = expertInput && p.layer === layer
        if (p.expertInput !== selected) changed.push(p.layer)
        p.expertInput = selected
      }
      if (nextToken || changed.length)
        this.renderer.update(this.model, pass, layer, nextToken ? null : changed)
    }
    if (nextToken && !this.model.hasCustomWeights) {
      this.labels.token(pass)
      this.tip.refresh()
      this.cameraDirty = this.dirty = true
    }
    if (!previous) this.el.dataset.state = 'model'
    if (this.model.staticLayout) {
      this.mode = 'model'
      this.dirty = true
      return
    }
    if (previous !== mode) {
      this.transfer = null
      if (mode === 'layer') {
        if (!this.motion) this.overview = { ...this.view }
        this.activate(layer)
        this.travel(1, this.layerHomePose)
      } else if (previous) {
        this.travel(0, this.overview || this.homePose, 0.79)
      }
    } else if (mode === 'layer' && (nextToken || changedLayer)) {
      if (this.transfer) {
        // Already mid-fold to overview: retarget cleanly without slamming open mid-flight!
        this.transfer.layer = layer
      } else if (this.follow && this.open > 0.33 && !playing && !this.reduce) {
        // Selecting a neighboring sheet closes the previous block first.
        // The two pieces of motion meet in the exact same overview pose.
        this.transfer = { layer }
        this.travel(0, this.homePose, 0.41)
      } else {
        this.activate(layer)
        if (this.open < 0.99) this.travel(1, this.layerHomePose, 0.52)
      }
    }
    this.follow = false
  }
  mark(layer) {
    this.labels.mark(layer)
    if (this.hover === 'stack') this.tip.refresh()
  }
  move(dt) {
    if (this.isolation) {
      const u = this.isolation
      u.time += dt
      const f = this.reduce ? 1 : Math.min(1, u.time / 0.47)
      this.solo = mix(u.from, u.to, ease(f))
      if (f === 1) this.isolation = null
      this.invalidateLayout()
    }
    if (this.motion) {
      const m = this.motion
      m.time += dt
      const f = this.reduce ? 1 : Math.min(1, m.time / m.duration)
      this.open = mix(m.start, m.end, ease(f))
      for (const key of viewKeys) this.view[key] = mix(m.from[key], m.to[key], ease(f))
      this.invalidateLayout()
      if (f === 1) {
        this.open = m.end
        Object.assign(this.aim, m.to)
        this.motion = null
        this.el.dataset.state = this.open ? 'layer' : 'model'
        if (this.transfer) {
          const { layer } = this.transfer
          this.transfer = null
          this.activate(layer)
          this.travel(1, this.layerHomePose, 0.58)
        } else if (!this.open) {
          // Release the inner group from the scene. Keep its buffers cached.
          this.detail = null
          this.renderer.load(this.model)
          this.labels.mount(null)
        }
        if (!this.motion && !this.transfer && this.open === 1 && this.focusAfterMotion) {
          const target = this.focusAfterMotion
          this.focusAfterMotion = null
          this.focusPart(target.id, target.opts)
        }
      }
      return
    }
    // Smoothly track bottom deck inset & 3-tier spotlight fade without frame pops
    const fitGoal = Math.min(this.bottomOcc, (this.h || 900) * 0.46)
    if (Math.abs(this.insetFit - fitGoal) > 0.25) {
      this.insetFit = this.reduce ? fitGoal : mix(this.insetFit, fitGoal, 1 - Math.exp(-dt * 11))
      this.cameraDirty = this.dirty = true
    } else if (this.insetFit !== fitGoal) {
      this.insetFit = fitGoal
    }
    if (Math.abs(this.spotlightLevel - this.spotlightTarget) > 0.005) {
      this.spotlightLevel = this.reduce
        ? this.spotlightTarget
        : mix(this.spotlightLevel, this.spotlightTarget, 1 - Math.exp(-dt * 13))
      this.dirty = true
    } else if (this.spotlightLevel !== this.spotlightTarget) {
      this.spotlightLevel = this.spotlightTarget
      if (this.spotlightTarget === 0) {
        this.spotlightIds = null
        this.spotlightT = null
      }
      this.dirty = true
    }
    // Inertial fling coast after finger/mouse drag release (critically smooth Sound Atlas feel)
    if (!this.points.size && !this.reduce) {
      const decay = Math.exp(-dt * 4.8)
      const moving =
        Math.abs(this.vel.yaw) + Math.abs(this.vel.pitch) > 0.0008 ||
        Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.4
      if (moving) {
        this.aim.yaw += this.vel.yaw * dt
        this.aim.pitch = clamp(this.aim.pitch + this.vel.pitch * dt, -1.44, 1.44)
        this.aim.x += this.vel.x * dt
        this.aim.y += this.vel.y * dt
        this.vel.yaw *= decay
        this.vel.pitch *= decay
        this.vel.x *= decay
        this.vel.y *= decay
        this.cameraDirty = this.dirty = true
      } else {
        this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
      }
    }
    // Whisper-gentle dream-like ambient float when calm & zoomed out (stills cleanly on zoom/inspect)
    if (!this.reduce && !this.points.size && !this.hover && this.mode === 'model') {
      this.driftTime += dt
      if (zoomDamp(this.view.magnification) > 0.02) this.cameraDirty = true
    }
    for (const key of viewKeys) {
      const delta = Math.abs(this.view[key] - this.aim[key])
      if (delta > 0) {
        this.view[key] =
          this.reduce || delta < 0.0002
            ? this.aim[key]
            : mix(this.view[key], this.aim[key], 1 - Math.exp(-dt * 11.5))
        this.cameraDirty = this.dirty = true
      }
    }
  }
  updateCamera() {
    const { w, h, view: v, camera, open } = this
    const topSafe = this.topSafe || (w < 650 ? 96 : 90)
    const effOcc = clamp(this.bottomOcc, 0, Math.max(0, h - topSafe - 140))
    this.visH = Math.max(topSafe + 140, h - effOcc)
    const fitH = Math.max(160, h - topSafe - this.insetFit * 0.88)
    this.scale =
      (this.model.fitScale
        ? this.model.fitScale(w, fitH, open, this.solo)
        : fitScale(w, fitH, open, this.solo)) * v.magnification
    const width = w / this.scale,
      height = h / this.scale
    const focus = this.model.byId.get('layer-' + this.focus)
    const track = focus && !this.model.staticLayout ? focus.x * Math.sin(open * Math.PI) * 0.18 : 0
    const damp = this.reduce || this.mode !== 'model' ? 0 : zoomDamp(v.magnification) * (1 - open)
    const driftYaw = Math.sin(this.driftTime * 0.42) * 0.014 * damp
    const driftPitch = Math.cos(this.driftTime * 0.31) * 0.006 * damp
    const yaw = v.yaw + driftYaw
    const pitch = clamp(v.pitch + driftPitch, -1.44, 1.44)
    const cy = (v.y - (effOcc - topSafe) * 0.5) / this.scale
    camera.left = -width / 2 - v.x / this.scale
    camera.right = width / 2 - v.x / this.scale
    camera.top = height / 2 + cy
    camera.bottom = -height / 2 + cy
    camera.position.set(
      track + 70 * Math.sin(yaw) * Math.cos(pitch),
      70 * Math.sin(pitch),
      70 * Math.cos(yaw) * Math.cos(pitch),
    )
    camera.lookAt(track, 0, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.labels.position()
    this.tip.position()
  }
  screen(x, y, z) {
    vec.set(x, y, z).project(this.camera)
    return { x: ((vec.x + 1) * this.w) / 2, y: ((1 - vec.y) * this.h) / 2, depth: vec.z }
  }
  tick(dt, now, playing, speed) {
    if (!this.mode || !this.w || !this.h) return
    this.move(dt)
    this.updateTerrain(dt)
    this.updateLens(dt)
    if (this.layoutDirty) {
      this.plan = arrange(this.model, this.detail, this.focus, this.open, this.solo)
      this.el.dataset.unfold = this.open.toFixed(4)
      this.el.dataset.layer = this.focus
      this.el.dataset.context = this.model.visible ? 'all' : 'single'
      this.layoutDirty = false
      this.cameraDirty = this.dirty = true
    }
    if (!this.reduce) this.time += dt * (playing ? speed : 0.34)
    if (!this.dirty && (this.reduce || now - this.lastDraw < (this.lowPower ? 66 : playing ? 15 : 32))) return
    if (this.cameraDirty) this.updateCamera()
    this.positionTerrainChip()
    const effOcc = clamp(this.bottomOcc, 0, Math.max(0, this.h - 150))
    this.renderer.draw(this.camera, {
      time: this.time,
      phase: this.phase,
      current: this.current,
      open: this.open,
      scale: this.scale * mix(1, detailSize, this.open),
      playing,
      hover: this.hover,
      selectedId: this.selectedId,
      spotlightIds: this.spotlightIds,
      spotlightLevel: this.spotlightLevel,
      spotlightPulse: this.spotlightPulse * this.spotlightLevel,
      spotlightT: this.spotlightT,
      spotlightStrong: this.spotlightStrong,
      focusY: clamp(0.5 + effOcc / (2 * this.h), 0.5, 0.85),
      terrainId: this.terrainId,
      terrainBlend: this.terrainBlend,
      terrainDepth: this.terrainDepth(),
      terrainLift: this.terrainLift(),
      terrainHover: this.terrainHover?.index ?? -1,
      lens: this.lensState(),
      terrainOverride: this.terrainOverride || null,
    })
    if ((this.terrainBlend || 0) > 0.5 && this.terrainId) this.positionTerrainPeak()
    this.lastDraw = now
    this.cameraDirty = this.dirty = false
  }
  local(point) {
    const rect = this.canvas.getBoundingClientRect()
    return { x: point.x - rect.left, y: point.y - rect.top }
  }
  pick(x, y, touch = false) {
    if (!this.mode || !this.w || !this.h) return null
    const outer = this.model
    if (outer.pickPoint) {
      const pt = outer.pickPoint(x, y, (...p) => this.screen(...p))
      if (pt) return pt
    }
    if (outer.visible) {
      for (const node of outer.nodes) {
        if (node.layer || node.cover || node.pose.opacity < 0.1) continue
        const { x: a, y: b, z } = node.pose
        if (distance(this.screen(a, b, z), { x, y }) < (this.open > 0.5 ? 9 : 17)) return node.id
      }
    }
    const hit = this.renderer.select((2 * x) / this.w - 1, 1 - (2 * y) / this.h, this.camera)
    if (hit && !hit.layer) return hit.id
    const sheet = outer.visible
      ? pickSheet(outer.plates, (...p) => this.screen(...p), x, y, touch ? 8 : 3)
      : null
    return sheet || hit?.id || null
  }
  inspect(id) {
    if (!id) return
    this.follow = !!partNumber(id) && this.mode === 'layer'
    this.clearHover()
    this.onSelect(id)
    this.follow = false
  }
  showHover(id, sticky = false) {
    if (!id || this.motion) return this.clearHover()
    if (this.hover === id && !sticky) return
    this.hover = id
    this.sticky = sticky
    this.dirty = true
    this.canvas.style.cursor = 'pointer'
    this.tip.show(id)
  }
  clearHover() {
    if (!this.hover && !this.sticky && this.canvas.style.cursor === '') return
    this.hover = null
    this.sticky = false
    this.canvas.style.cursor = ''
    this.tip.hide()
    this.dirty = true
  }

  // Pin the intended sheet for a wheel or pinch gesture, so an adjacent
  // sheet moving below the pointer cannot take over halfway through.
  zoom(factor, x = 0, y = 0, gesture = null) {
    const forward = factor > 1
    if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return
    const id = gesture ? gesture.id : this.hover
    const onLayer = partNumber(id) || (id === 'stack' ? this.current || this.layer : 0)
    const target = onLayer || (!gesture && !id && this.mode === 'model' ? this.current : 0)
    if (gesture?.latched) return
    if (gesture) gesture.amount += Math.log(factor)
    const amount = gesture ? gesture.amount : Math.log(factor)
    if (this.motion) {
      // Ignore scroll inertia, but immediately honor a deliberate reversal.
      if (
        (this.motion.end === 1 && !forward && amount < -0.1) ||
        (this.motion.end === 0 && forward && amount > 0.08 && this.mode === 'model')
      ) {
        if (gesture) gesture.latched = true
        this.inspect(forward ? 'layer-' + this.focus : 'overview')
      }
      return
    }
    if (!this.model.staticLayout && forward && target && (this.mode === 'model' || target !== this.focus)) {
      if (amount >= 0.08) {
        if (gesture) gesture.latched = true
        haptic('drillIn')
        this.inspect('layer-' + target)
      }
      return
    }
    // Level-3 fractal zoom: pinching or scrolling IN on an internal component plate expands it!
    const inDetail = this.mode === 'layer' && id && this.detail?.byId?.has(id)
    if (inDetail && forward && amount >= 0.13 && this.selectedId !== id) {
      if (gesture) gesture.latched = true
      haptic('drillIn')
      this.inspect(id)
      return
    }
    // Level-3 zoom out: collapse expanded component back to Layer BEFORE folding Layer back to Model!
    const hasExpandedComp =
      this.mode === 'layer' && this.selectedId && this.detail?.byId?.has(this.selectedId)
    if (hasExpandedComp && !forward && this.aim.magnification * factor < 1.14) {
      if (gesture) gesture.latched = true
      haptic('drillOut')
      this.inspect('layer-reset')
      return
    }
    if (this.mode === 'layer' && !forward && this.aim.magnification * factor < 0.89) {
      if (gesture) gesture.latched = true
      haptic('drillOut')
      this.inspect('overview')
      return
    }
    const last = this.aim.magnification
    const rawNext = last * factor
    const next = clamp(rawNext, 0.47, 4.8)
    if ((rawNext < 0.47 && last > 0.471) || (rawNext > 4.8 && last < 4.799)) haptic('boundary')
    const ratio = next / last
    this.aim.x = (this.aim.x - x) * ratio + x
    this.aim.y = (this.aim.y - y) * ratio + y
    this.aim.magnification = next
    this.dirty = true
  }
  listen() {
    const { canvas, el } = this
    el.addEventListener(
      'wheel',
      e => {
        e.preventDefault()
        this.reliefPending = null
        const { x, y } = this.local({ x: e.clientX, y: e.clientY })
        const delta = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? this.h : 1)
        if (delta === 0) return
        const direction = Math.sign(delta)
        const now = performance.now()
        if (
          !this.wheel ||
          direction !== this.wheel.direction ||
          now - this.wheel.at > 195 ||
          Math.hypot(x - this.wheel.x, y - this.wheel.y) > 27
        ) {
          const id = e.target.closest('[data-part]')?.dataset.part || this.pick(x, y)
          this.wheel = { direction, x, y, id, amount: 0 }
        }
        this.wheel.at = now
        const visH = Math.max(150, this.visH || this.h)
        this.zoom(
          Math.exp(-clamp(delta * (e.ctrlKey ? 0.011 : 0.00225), -0.44, 0.44)),
          x - this.w / 2,
          y - visH / 2,
          this.wheel,
        )
        if (!this.wheel.id || !partNumber(this.wheel.id) || delta > 0) this.clearHover()
      },
      { passive: false },
    )
    const setCanvasTouch = active => {
      document.body.classList.toggle('is-canvas-touch', active)
      if (active) window.getSelection?.()?.removeAllRanges?.()
    }
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('selectstart', e => e.preventDefault())
    canvas.addEventListener('dragstart', e => e.preventDefault())
    // iPadOS / iOS WebKit schedules its native long-press text-selection & callout
    // recognizer on touchstart even when touch-action:none is set. Non-passive
    // preventDefault() suppresses native selection while keeping Pointer Events intact.
    canvas.addEventListener(
      'touchstart',
      e => {
        e.preventDefault()
        setCanvasTouch(true)
      },
      { passive: false },
    )
    canvas.addEventListener(
      'touchmove',
      e => {
        e.preventDefault()
      },
      { passive: false },
    )
    const endTouch = e => {
      if (!e.touches || e.touches.length === 0) setCanvasTouch(false)
    }
    canvas.addEventListener('touchend', endTouch, { passive: true })
    canvas.addEventListener('touchcancel', endTouch, { passive: true })
    document.addEventListener('selectstart', e => {
      if (this.loupeActive || this.points.size > 0 || document.body.classList.contains('is-canvas-touch')) {
        e.preventDefault()
      }
    })
    window.addEventListener('blur', () => setCanvasTouch(false))
    const clearHoldTimers = () => {
      clearTimeout(this.armTimer)
      clearTimeout(this.pressTimer)
      this.armTimer = this.pressTimer = null
    }
    const fireLoupe = (clientX, clientY) => {
      if (!this.start || this.loupeActive) return
      clearHoldTimers()
      this.start.moved = true
      this.loupeActive = true
      setCanvasTouch(true)
      const origin = this.local({ x: clientX, y: clientY })
      const hitId = this.pick(origin.x, origin.y, true)
      const part = hitId ? this.model.byId.get(hitId) || this.detail?.byId.get(hitId) : null
      pressRing.fire(part?.color)
      haptic('press')
      this.loupeLastId = hitId
      this.loupeLastKind = part?.kind || null
      if (hitId) this.showHover(hitId, true)
    }
    canvas.addEventListener('pointerdown', e => {
      this.reliefPending = null
      const isTouchLike = e.pointerType === 'touch' || e.pointerType === 'pen'
      if (isTouchLike) setCanvasTouch(true)
      clearHoldTimers()
      pressRing.hide()
      this.loupeActive = false
      this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
      this.clearHover()
      this.keyboardExploring = false
      this.wheel = null
      canvas.setPointerCapture(e.pointerId)
      const now = performance.now()
      this.points.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now })
      this.start = {
        x: e.clientX,
        y: e.clientY,
        t: now,
        p0: e.pressure || 0,
        pan: e.button > 0 || e.shiftKey,
        moved: this.points.size > 1,
      }
      canvas.style.cursor = 'grabbing'
      if (this.points.size === 2) {
        const [one, two] = [...this.points.values()]
        const center = this.local({ x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 })
        this.pinch = { id: this.pick(center.x, center.y, true), amount: 0 }
      } else if (isTouchLike) {
        const origin = this.local(this.start)
        const peekId = this.pick(origin.x, origin.y, true)
        const peekColor = peekId
          ? this.model.byId.get(peekId)?.color || this.detail?.byId.get(peekId)?.color
          : null
        this.armTimer = setTimeout(() => {
          if (!this.start || this.start.moved || this.points.size !== 1) return
          pressRing.arm(this.start.x, this.start.y, peekColor)
        }, ARM_DELAY_MS)
        this.pressTimer = setTimeout(() => {
          if (!this.start || this.start.moved || this.points.size !== 1) return
          fireLoupe(this.start.x, this.start.y)
        }, HOLD_MS)
      }
    })
    canvas.addEventListener('pointermove', e => {
      const now = performance.now()
      if (this.points.has(e.pointerId)) {
        const old = this.points.get(e.pointerId),
          point = { x: e.clientX, y: e.clientY, t: now }
        const dx = point.x - old.x,
          dy = point.y - old.y
        const dt = Math.max(0.008, (now - (old.t || now)) / 1000)

        // Sound Atlas Held-Finger Loupe: glide across neural sheets to read & feel every layer!
        if (this.loupeActive) {
          pressRing.move(point.x, point.y)
          const p = this.local(point)
          const hitId = this.pick(p.x, p.y, true)
          if (hitId && hitId !== this.loupeLastId) {
            const part = this.model.byId.get(hitId) || this.detail?.byId.get(hitId)
            const speed = clamp(Math.hypot(dx, dy) / (dt * 900), 0, 1)
            const crossedKind = part?.kind && this.loupeLastKind && part.kind !== this.loupeLastKind
            haptic(crossedKind ? 'boundary' : 'micro', { velocity: speed })
            this.loupeLastId = hitId
            this.loupeLastKind = part?.kind || null
            if (part?.color) pressRing.fire(part.color)
            this.showHover(hitId, true)
          }
          this.points.set(e.pointerId, point)
          return
        }

        // Force-touch / growing finger pressure accelerates hold-to-peek loupe
        if (
          (e.pointerType === 'touch' || e.pointerType === 'pen') &&
          this.points.size === 1 &&
          !this.start.moved &&
          this.start.p0 > 0 &&
          e.pressure - this.start.p0 > FORCE_DELTA
        ) {
          fireLoupe(e.clientX, e.clientY)
          return
        }

        if (
          distance(point, this.start) >
          (e.pointerType === 'touch' || e.pointerType === 'pen' ? TOUCH_SLOP_PX : 4)
        ) {
          this.start.moved = true
          clearHoldTimers()
          pressRing.hide()
        }
        if (this.sticky && distance(point, this.start) > TOUCH_SLOP_PX) this.clearHover()
        if (this.points.size > 1) {
          const other = [...this.points.values()].find(p => p !== old)
          const center = this.local({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 })
          const visH = Math.max(150, this.visH || this.h)
          this.zoom(
            distance(point, other) / Math.max(1, distance(old, other)),
            center.x - this.w / 2,
            center.y - visH / 2,
            this.pinch,
          )
          if (!this.motion && !this.pinch?.latched) {
            this.aim.x += dx / 2
            this.aim.y += dy / 2
          }
        } else if (!this.motion && !this.pinch && !this.sticky && this.start.moved) {
          if (this.start.pan) {
            this.aim.x += dx
            this.aim.y += dy
            this.vel.x = mix(this.vel.x, clamp(dx / dt, -1400, 1400), 0.38)
            this.vel.y = mix(this.vel.y, clamp(dy / dt, -1400, 1400), 0.38)
          } else {
            this.aim.yaw -= dx * 0.007
            this.aim.pitch = clamp(this.aim.pitch + dy * 0.006, -1.44, 1.44)
            this.vel.yaw = mix(this.vel.yaw, clamp((-dx * 0.007) / dt, -3.6, 3.6), 0.38)
            this.vel.pitch = mix(this.vel.pitch, clamp((dy * 0.006) / dt, -2.4, 2.4), 0.38)
            if (distance(point, this.start) > 16) this.onOrbit?.()
          }
        }
        this.points.set(e.pointerId, point)
        this.dirty = true
      } else if (e.pointerType !== 'touch' && !this.motion && now - this.lastHoverAt >= 28) {
        this.lastHoverAt = now
        const p = this.local({ x: e.clientX, y: e.clientY })
        if (this.lensOn) {
          const hit = this.planetAt(p.x, p.y)
          this.setPlanetHover(hit)
          this.canvas.style.cursor = hit ? (hit.p.open ? 'pointer' : 'help') : ''
          return
        }
        const cell = this.terrainAt(p.x, p.y)
        if (cell || this.terrainHover) this.setTerrainHover(cell, p)
        if (cell) {
          this.canvas.style.cursor = 'crosshair'
          return
        }
        this.showHover(this.pick(p.x, p.y))
      }
    })
    canvas.addEventListener('pointerleave', () => {
      if (!this.sticky) this.clearHover()
    })
    const release = e => {
      clearHoldTimers()
      pressRing.hide()
      const wasLoupe = this.loupeActive
      this.loupeActive = false
      const p = this.local({ x: e.clientX, y: e.clientY })
      const now = performance.now()
      const isTap =
        e.type === 'pointerup' &&
        this.points.has(e.pointerId) &&
        !this.start.moved &&
        !this.start.pan &&
        !this.motion &&
        !wasLoupe
      // Scale lens: tap an open planet to dive into its stack; closed giants only explain.
      if (isTap && this.lensOn) {
        const hit = this.planetAt(p.x, p.y)
        this.points.delete(e.pointerId)
        if (!this.points.size) {
          this.pinch = null
          setCanvasTouch(false)
        }
        if (hit?.p.open && !hit.p.ghost) {
          this.toggleLens(false)
          this.onPlanetDive?.(hit.p.id)
        } else {
          this.setPlanetHover(hit)
        }
        return
      }
      // A tap on the extruded terrain reads that cell instead of re-selecting the plate.
      const cell = isTap ? this.terrainAt(p.x, p.y) : null
      if (cell) {
        this.points.delete(e.pointerId)
        if (!this.points.size) {
          this.pinch = null
          setCanvasTouch(false)
        }
        haptic('micro')
        this.setTerrainHover(cell, p, true)
        return
      }
      const id = isTap ? this.pick(p.x, p.y, e.pointerType === 'touch') : null
      // Stop residual fling if pointer lingered before lifting (>90ms pause)
      const lastPt = this.points.get(e.pointerId)
      if (!lastPt || now - (lastPt.t || now) > 90 || this.points.size > 1) {
        this.vel.yaw = this.vel.pitch = this.vel.x = this.vel.y = 0
      }
      this.points.delete(e.pointerId)
      if (!this.points.size) {
        this.pinch = null
        setCanvasTouch(false)
      }
      if (!this.sticky) this.clearHover()
      if (id) {
        haptic('touch')
        // An open in-canvas puzzle may answer the tap in place instead of navigating.
        if (!this.onPlateTap?.(id)) this.inspect(id)
      } else if (isTap) {
        // Double-tap empty canvas -> smooth camera home glide (Sound Atlas gesture)
        if (this.lastTapPos && now - this.lastTapAt < 340 && distance(p, this.lastTapPos) < 34) {
          this.lastTapAt = 0
          this.lastTapPos = null
          haptic('land')
          this.reset()
        } else {
          this.lastTapAt = now
          this.lastTapPos = p
          this.onEmptyTap?.()
        }
      }
    }
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)
    document.addEventListener(
      'pointerdown',
      e => {
        if (e.target !== canvas && this.sticky) this.clearHover()
      },
      true,
    )
    const labels = this.labels.el
    labels.addEventListener('click', e => this.inspect(e.target.closest('[data-part]')?.dataset.part))
    const pointLabel = e => {
      const id = e.target.closest('[data-part]')?.dataset.part
      if (id && !this.motion) this.showHover(id)
    }
    labels.addEventListener('pointerover', pointLabel)
    labels.addEventListener('pointerout', e => {
      if (!labels.contains(e.relatedTarget)) this.clearHover()
    })
    labels.addEventListener('focusin', pointLabel)
    labels.addEventListener('focusout', () => this.clearHover())
    // Tab gives the canvas a keyboard exploration mode. A mouse click should
    // leave the player's ordinary left and right shortcuts available.
    canvas.addEventListener('focus', () => {
      this.keyboardExploring = !this.points.size && canvas.matches(':focus-visible')
      if (this.keyboardExploring && this.mode === 'model') this.showHover('layer-' + this.layer, true)
    })
    canvas.addEventListener('keydown', e => {
      if (this.motion || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const current = partNumber(this.hover) || this.layer
      if (e.key === 'Escape' && this.sticky) this.clearHover()
      else if (e.key === 'Enter') {
        this.keyboardExploring = true
        this.inspect(this.hover || 'layer-' + current)
      } else if (
        this.keyboardExploring &&
        (this.model.layerCount || (!this.model.staticLayout && N)) &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const next = clamp(current + (e.key === 'ArrowLeft' ? -1 : 1), 1, this.model.layerCount || N)
        if (next !== this.layer && this.mode === 'layer' && this.isolated) this.inspect('layer-' + next)
        else this.showHover('layer-' + next, true)
      } else return
      e.preventDefault()
      e.stopPropagation()
    })
    canvas.addEventListener('blur', () => {
      this.keyboardExploring = false
      if (this.sticky) this.clearHover()
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer.clear()
      this.renderer.load(this.model, this.detail)
      this.renderer.update(this.model, this.pass, this.layer)
      if (this.detail) this.renderer.update(this.detail, this.pass, this.focus)
      this.invalidateLayout()
      this.resize(true)
    })
  }
}
