import * as THREE from 'three'
import * as shaders from './shaders.js'
import { clamp } from './adapter.js'
import { rgb, surfaceData } from './adapter.js'

const uniform = value => ({ value })
const shared = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }
const makeShader = (vertexShader, fragmentShader, uniforms, settings = {}) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...settings })

function geometry(fields) {
  const g = new THREE.BufferGeometry()
  for (const [name, [data, n]] of Object.entries(fields)) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(data, n))
  }
  return g
}

export function curve(c, t) {
  const u = 1 - t
  return c.a.map((x, i) => u ** 3 * x + 3 * u * u * t * c.b[i] + 3 * u * t * t * c.c[i] + t ** 3 * c.d[i])
}
function makeWires(graph, uniforms) {
  const vertices = [],
    colors = [],
    moments = []
  const add = (c, t, p, from, to) => {
    vertices.push(...p)
    for (let j = 0; j < 3; j++) colors.push(from[j] * (1 - t) + to[j] * t)
    colors.push(c.alpha)
    moments.push(c.t0 * (1 - t) + c.t1 * t)
  }
  for (const c of graph.cables) {
    const start = rgb(c.from),
      end = rgb(c.to)
    const n = Math.abs(c.d[0] - c.a[0]) > 0.7 ? 22 : 5
    let prev = c.a
    for (let i = 1; i <= n; i++) {
      const next = curve(c, i / n)
      add(c, (i - 1) / n, prev, start, end)
      add(c, i / n, next, start, end)
      prev = next
    }
  }
  const g = geometry({ position: [vertices, 3], color: [colors, 4], moment: [moments, 1] })
  const m = makeShader(shaders.wireVertex, shaders.wireFragment, uniforms, shared)
  const wires = new THREE.LineSegments(g, m)
  wires.renderOrder = 1
  wires.frustumCulled = false
  return wires
}

function makeLights(graph, uniforms) {
  const vertices = [],
    colors = [],
    ends = [],
    first = [],
    second = [],
    final = [],
    params = [],
    range = []
  for (const c of graph.cables) {
    if (!c.spark) continue
    const radius = 1.6 + ((c.phase * 97.56) % 1) * 2.8
    for (const halo of [0, 1]) {
      vertices.push(...c.a)
      first.push(...c.b)
      second.push(...c.c)
      ends.push(...c.d)
      final.push(...rgb(c.to))
      colors.push(...rgb(c.from), (0.68 + 1.8 * c.alpha) * (halo ? 0.26 : 1))
      params.push(radius * (halo ? 4.5 : 1), c.speed, c.phase, halo)
      range.push(c.t0, c.t1)
    }
  }
  graph.dots.forEach((d, i) => {
    vertices.push(...d.p)
    for (const data of [first, second, ends, final]) data.push(0, 0, 0)
    colors.push(...rgb(d.color), d.intensity)
    params.push(d.radius, 0, (i * 0.364) % 1, d.radius > 10 ? 1 : 0)
    range.push(0, 0)
  })
  const g = geometry({
    position: [vertices, 3],
    color: [colors, 4],
    end: [ends, 3],
    control1: [first, 3],
    control2: [second, 3],
    finish: [final, 3],
    motion: [params, 4],
    rangeT: [range, 2],
  })
  const m = makeShader(shaders.dotVertex, shaders.dotFragment, uniforms, shared)
  const dots = new THREE.Points(g, m)
  dots.renderOrder = 2
  dots.frustumCulled = false
  return dots
}

function wireSpotGain(w, spotIds, spotLevel, strong) {
  if (!strong || spotLevel <= 0.01 || !spotIds || !spotIds.size) return 1
  const incident = (w.source && spotIds.has(w.source.id)) || (w.target && spotIds.has(w.target.id))
  return incident ? 1 + 0.55 * spotLevel : 1 - 0.88 * spotLevel
}

// Keep the allocated geometry and its existing shader between views. The
// CPU updates the curve control points only while the topology moves.
function updateCurves({ wires, lights, graph }, spotIds = null, spotLevel = 0, strong = false) {
  const lines = wires.geometry.attributes
  const particles = lights.geometry.attributes
  const pos = lines.position.array,
    colors = lines.color.array
  let i = 0,
    j = 0
  for (const w of graph.cables) {
    const { a, b, c, d, gain } = w.pose
    const wGain = gain * wireSpotGain(w, spotIds, spotLevel, strong)
    const n = Math.abs(w.d[0] - w.a[0]) > 0.7 ? 22 : 5
    for (let v = 0; v < n * 2; v++, i++) {
      const t = ((v + 1) >> 1) / n,
        u = 1 - t
      const aa = u * u * u,
        bb = 3 * u * u * t,
        cc = 3 * u * t * t,
        dd = t * t * t
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = aa * a[k] + bb * b[k] + cc * c[k] + dd * d[k]
      colors[i * 4 + 3] = Math.min(1, w.alpha * wGain)
    }
    if (!w.spark) continue
    for (let halo = 0; halo < 2; halo++, j++) {
      particles.position.setXYZ(j, ...a)
      particles.control1.setXYZ(j, ...b)
      particles.control2.setXYZ(j, ...c)
      particles.end.setXYZ(j, ...d)
      particles.color.setW(j, (0.68 + 1.8 * w.alpha) * (halo ? 0.26 : 1) * Math.min(1.4, wGain))
    }
  }
  for (const d of graph.dots) {
    particles.position.setXYZ(j, ...d.pose.p)
    const dotGain =
      strong && spotLevel > 0.01 && spotIds?.size && d.owner
        ? spotIds.has(d.owner.id)
          ? 1 + 0.35 * spotLevel
          : 1 - 0.78 * spotLevel
        : 1
    particles.color.setW(j, d.intensity * d.pose.gain * dotGain)
    j++
  }
  lines.position.needsUpdate = lines.color.needsUpdate = true
  for (const field of ['position', 'control1', 'control2', 'end', 'color'])
    particles[field].needsUpdate = true
}

function updateWireAlpha({ wires, lights, graph }, spotIds, spotLevel, strong) {
  const lines = wires.geometry.attributes
  const particles = lights.geometry.attributes
  const colors = lines.color.array
  let i = 0,
    j = 0
  for (const w of graph.cables) {
    const wGain = w.pose.gain * wireSpotGain(w, spotIds, spotLevel, strong)
    const n = Math.abs(w.d[0] - w.a[0]) > 0.7 ? 22 : 5
    for (let v = 0; v < n * 2; v++, i++) {
      colors[i * 4 + 3] = Math.min(1, w.alpha * wGain)
    }
    if (!w.spark) continue
    for (let halo = 0; halo < 2; halo++, j++) {
      particles.color.setW(j, (0.68 + 1.8 * w.alpha) * (halo ? 0.26 : 1) * Math.min(1.4, wGain))
    }
  }
  for (const d of graph.dots) {
    const dotGain =
      strong && spotLevel > 0.01 && spotIds?.size && d.owner
        ? spotIds.has(d.owner.id)
          ? 1 + 0.35 * spotLevel
          : 1 - 0.78 * spotLevel
        : 1
    particles.color.setW(j, d.intensity * d.pose.gain * dotGain)
    j++
  }
  lines.color.needsUpdate = true
  particles.color.needsUpdate = true
}

function makePlate(p, clock) {
  const texture = new THREE.DataTexture(new Uint8Array(p.rows * p.cols * 4), p.cols, p.rows)
  texture.magFilter = texture.minFilter = THREE.NearestFilter
  texture.needsUpdate = true
  const uniforms = {
    tint: uniform(new THREE.Vector3(...rgb(p.color))),
    intensity: uniform(p.opacity),
    cells: uniform(new THREE.Vector2(p.cols, p.rows)),
    highlight: uniform(0),
    energy: uniform(0),
    time: clock,
    grid: uniform(texture),
  }
  const material = side =>
    makeShader(
      shaders.plateVertex,
      shaders.plateFragment,
      { ...uniforms, side: uniform(side) },
      { transparent: true, depthWrite: false, side: THREE.FrontSide },
    )
  const face = material(0),
    side = material(1)
  const g = new THREE.BoxGeometry()
  // Coalesce the four sides into one draw, and both x-facing sheets into another.
  g.clearGroups()
  g.addGroup(0, 12, 0)
  g.addGroup(12, 24, 1)
  const mesh = new THREE.Mesh(g, [face, side])
  mesh.scale.set(p.w, p.h, p.d)
  mesh.position.set(p.x, p.y, p.z)
  mesh.userData.part = p
  return { p, mesh, texture, uniforms }
}

export function textureBytes(p, pass, layer, target) {
  const n = p.rows * p.cols
  if (p.weights) {
    // Real extracted BF16 weight crop (signed int8 in [-127, 127]) or live Float32 activation sample
    const w = p.weights
    const isInt8 = w instanceof Int8Array
    const len = w.length
    let mean = 1
    if (!isInt8) {
      let sum = 0
      for (let i = 0; i < len; i++) sum += Math.abs(w[i])
      mean = sum / (len || 1) || 1
    }
    const active = p.activeCells || null
    for (let j = 0; j < n; j++) {
      const raw = w[Math.floor((j * len) / n)]
      if (isInt8) {
        target[j * 4] = Math.min(255, Math.abs(raw) * 2)
        target[j * 4 + 1] = raw >= 0 ? 255 : 0
      } else {
        const mag = Math.abs(raw) / mean
        target[j * 4] = Math.min(255, (1 - Math.exp(-mag * 0.92)) * 255)
        target[j * 4 + 1] = raw >= 0 ? 255 : 0
      }
      target[j * 4 + 2] = (j * 177 + (p.layer ?? 1) * 29) % 255
      target[j * 4 + 3] = active?.has(j) ? 255 : 0
    }
    return
  }
  const data = surfaceData(p, pass, layer)
  const active = p.src === 'router' ? new Set(pass.layers[layer - 1].ids) : null
  let sum = 0
  for (const x of data) sum += Math.abs(x)
  const mean = sum / data.length || 1
  for (let j = 0; j < n; j++) {
    const value = data[Math.floor((j * data.length) / n)]
    const mag = Math.abs(value) / mean
    target[j * 4] = Math.min(255, (1 - Math.exp(-mag * 0.92)) * 255)
    target[j * 4 + 1] = value > 0 ? 255 : 0
    target[j * 4 + 2] = (j * 177 + (p.layer ?? 1) * 29) % 255
    target[j * 4 + 3] = active?.has(j) ? 255 : 0
  }
}

// Signed per-cell samples for the Bars & Sinks terrain, in the same cell order
// the plate texture uses (row-major, row 0 at the bottom of the sheet).
// Signed height curve shared with terrainVertex: |v|^1.5 keeps peaks tall
// and calms the mid field so outliers read as the skyline.
const peakIndex = s0 => {
  if (s0._peak == null) {
    let j = 0
    for (let i = 1; i < s0.values.length; i++) if (Math.abs(s0.values[i]) > Math.abs(s0.values[j])) j = i
    s0._peak = j
  }
  return s0._peak
}
export const shapeLift = v => Math.sign(v) * Math.abs(v) ** 1.5

export function terrainSamples(p, textureData = null) {
  const n = p.rows * p.cols
  const raw = new Float32Array(n)
  const w = p.weights
  let real = false
  if (w && w.length) {
    for (let j = 0; j < n; j++) raw[j] = w[Math.floor((j * w.length) / n)]
    real = w instanceof Int8Array && !!p.realCrop
  } else if (textureData) {
    for (let j = 0; j < n; j++) raw[j] = (textureData[j * 4] / 255) * (textureData[j * 4 + 1] ? 1 : -1)
  }
  let sq = 0
  const mags = new Float32Array(n)
  for (let j = 0; j < n; j++) {
    sq += raw[j] * raw[j]
    mags[j] = Math.abs(raw[j])
  }
  const rms = Math.sqrt(sq / (n || 1)) || 1
  const sorted = mags.slice().sort()
  const top = sorted[Math.min(n - 1, Math.floor(n * 0.995))] || 1
  const values = new Float32Array(n),
    hot = new Float32Array(n)
  for (let j = 0; j < n; j++) {
    values[j] = clamp(raw[j] / top, -1, 1)
    hot[j] = mags[j] > 3 * rms ? 1 : 0
  }
  return { raw, values, hot, rms, top, real, isInt8: w instanceof Int8Array }
}

// Bars & Sinks frame: the plate hinges back onto a horizontal zero-plane as the
// terrain extrudes. TERRAIN_YAW turns the landed rows across the screen for
// the relief camera (yaw 0.84) with a slight 3/4 skew. Flat proportions are
// a wide, shallow landscape independent of the upright plate's aspect.
export const TERRAIN_YAW = 0.7
export function terrainGeom(pose, blend, depth = 0.32, lift = 1) {
  const { x, y, z, h, d } = pose
  // The landed terrain unfolds well past the plate's footprint (neighbors are
  // culled at this depth) so the deep-zoom solve stays under the wheel limit.
  const W = Math.max(h, d) * 2.7
  const rowSpan = h + (W - h) * blend,
    colSpan = d + (W * depth - d) * blend
  const height = 0.36 * Math.max(h, d) * (1 - blend) + W * 0.11 * lift * blend
  return { cx: x, cy: y, cz: z, rowSpan, colSpan, height, a: (Math.PI / 2) * blend, b: TERRAIN_YAW * blend }
}
// Plate-local (lift, rowOffset, colOffset) -> world, matching terrainRot() in GLSL.
export function terrainToWorld(g, lx, ly, lz, dir = false) {
  const ca = Math.cos(g.a),
    sa = Math.sin(g.a)
  const qx = lx * ca - ly * sa,
    qy = lx * sa + ly * ca
  const cb = Math.cos(g.b),
    sb = Math.sin(g.b)
  const o = dir ? 0 : 1
  return { x: g.cx * o + qx * cb + lz * sb, y: g.cy * o + qy, z: g.cz * o - qx * sb + lz * cb }
}
function terrainToLocal(g, wx, wy, wz, dir = false) {
  const o = dir ? 0 : 1
  const x = wx - g.cx * o,
    y = wy - g.cy * o,
    z = wz - g.cz * o
  const cb = Math.cos(g.b),
    sb = Math.sin(g.b)
  const qx = x * cb - z * sb,
    qz = x * sb + z * cb
  const ca = Math.cos(g.a),
    sa = Math.sin(g.a)
  return { x: qx * ca + y * sa, y: -qx * sa + y * ca, z: qz }
}

function makeTerrain(entry) {
  const { p } = entry
  const s = terrainSamples(p, entry.texture.image.data)
  const n = p.rows * p.cols
  const cell = new Float32Array(n * 2),
    index = new Float32Array(n)
  for (let j = 0; j < n; j++) {
    const r = Math.floor(j / p.cols),
      c = j % p.cols
    cell[j * 2] = (r + 0.5) / p.rows - 0.5
    cell[j * 2 + 1] = 0.5 - (c + 0.5) / p.cols
    index[j] = j
  }
  const g = new THREE.BoxGeometry(1, 1, 1)
  g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2))
  g.setAttribute('aValue', new THREE.InstancedBufferAttribute(s.values, 1))
  g.setAttribute('aHot', new THREE.InstancedBufferAttribute(s.hot, 1))
  g.setAttribute('aIndex', new THREE.InstancedBufferAttribute(index, 1))
  const uniforms = {
    uCenter: uniform(new THREE.Vector3()),
    uSpan: uniform(new THREE.Vector2(1, 1)),
    uCellSize: uniform(new THREE.Vector2(0.1, 0.1)),
    uHeight: uniform(0.5),
    uBlend: uniform(0),
    uYaw: uniform(TERRAIN_YAW),
    uIntensity: uniform(1),
    uHoverIndex: uniform(-1),
    uPeakIndex: uniform(-1),
  }
  const material = makeShader(shaders.terrainVertex, shaders.terrainFragment, uniforms, {
    side: THREE.DoubleSide,
    depthWrite: true,
    depthTest: true,
  })
  const mesh = new THREE.InstancedMesh(g, material, n)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  // Zero-plane shares the frame uniforms (same objects) plus its cell grid.
  const planeUniforms = {
    uCenter: uniforms.uCenter,
    uSpan: uniforms.uSpan,
    uBlend: uniforms.uBlend,
    uYaw: uniforms.uYaw,
    uIntensity: uniform(1),
    uCells: uniform(new THREE.Vector2(p.rows, p.cols)),
  }
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    makeShader(shaders.zeroPlaneVertex, shaders.zeroPlaneFragment, planeUniforms, {
      ...shared,
      side: THREE.DoubleSide,
      depthTest: true,
    }),
  )
  plane.frustumCulled = false
  plane.renderOrder = 5
  mesh.add(plane)
  return { id: p.id, entry, mesh, plane, planeUniforms, uniforms, samples: s }
}

// Scale lens: procedural planets drawn after the main pass with a pixel-space
// orthographic camera into the same sharp target, so they share bloom and the
// composite highlight shoulder but are laid out exactly in CSS pixels.
const PLANET_GEOMETRY = new THREE.SphereGeometry(1, 56, 36)
function ringGeometry() {
  const seg = 96,
    pos = [],
    t = [],
    idx = []
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2
    for (const [k, rr] of [
      [0, 1.28],
      [1, 1.72],
    ]) {
      pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr)
      t.push(k)
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('ringT', new THREE.Float32BufferAttribute(t, 1))
  g.setIndex(idx)
  return g
}
const RING_GEOMETRY = ringGeometry()

class PlanetLens {
  constructor() {
    this.scene = new THREE.Scene()
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000)
    this.items = new Map()
  }
  make(p) {
    const u = {
      colA: uniform(new THREE.Color(p.colA)),
      colB: uniform(new THREE.Color(p.colB)),
      kind: uniform(p.kind),
      seed: uniform(p.seed),
      alpha: uniform(0),
      hover: uniform(0),
      spin: uniform(0),
      tilt: uniform(0.18 + p.seed * 0.3),
    }
    const mesh = new THREE.Mesh(
      PLANET_GEOMETRY,
      makeShader(shaders.planetVertex, shaders.planetFragment, u, { transparent: true, depthWrite: true }),
    )
    let ring = null
    if (p.ring) {
      const ru = { colA: u.colA, colB: u.colB, alpha: uniform(0) }
      ring = new THREE.Mesh(
        RING_GEOMETRY,
        makeShader(shaders.ringVertex, shaders.ringFragment, ru, {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      ring.rotation.set(1.22, 0, 0.32 + p.seed * 0.2)
      ring.userData.u = ru
      this.scene.add(ring)
    }
    this.scene.add(mesh)
    const item = { mesh, ring, u }
    this.items.set(p.id, item)
    return item
  }
  sync(lens, time) {
    const blend = lens?.blend || 0
    if (blend < 0.002) return false
    this.camera.right = lens.w
    this.camera.bottom = -lens.h
    this.camera.updateProjectionMatrix()
    const live = new Set()
    lens.items.forEach((p, i) => {
      const it = this.items.get(p.id) || this.make(p)
      live.add(p.id)
      // Each planet grows out of its own order slot, smallest first.
      const k = clamp(blend * 1.6 - (i / lens.items.length) * 0.6, 0, 1)
      const e = k * k * (3 - 2 * k)
      const r = p.r * (0.35 + 0.65 * e)
      it.mesh.position.set(p.x, -p.y, 0)
      it.mesh.scale.setScalar(r)
      it.mesh.visible = e > 0.001
      it.u.alpha.value = e
      it.u.hover.value = p.hover ? 1 : 0
      it.u.spin.value = time * (0.05 + p.seed * 0.05) + p.seed * 6
      if (it.ring) {
        it.ring.position.copy(it.mesh.position)
        it.ring.scale.setScalar(r)
        it.ring.visible = it.mesh.visible
        it.ring.userData.u.alpha.value = e
      }
    })
    for (const [id, it] of this.items)
      if (!live.has(id)) {
        it.mesh.visible = false
        if (it.ring) it.ring.visible = false
      }
    return true
  }
}

export class Renderer {
  constructor(canvas, context) {
    this.webgl = new THREE.WebGLRenderer({ canvas, context, alpha: false, antialias: false })
    this.webgl.setClearColor(0x000000)
    this.scene = new THREE.Scene()
    this.shared = {
      time: uniform(0),
      phase: uniform(0),
      playing: uniform(0),
      density: uniform(1),
      pScale: uniform(1),
      quiet: uniform(1),
    }
    this.planetLens = new PlanetLens()
    this.pick = new THREE.Raycaster()
    this.pickCoords = new THREE.Vector2()
    this.meshes = []
    this.resources = new Map()
    const msaa = typeof devicePixelRatio !== 'undefined' && devicePixelRatio >= 1.75 ? 0 : 2
    this.targets = Array.from(
      { length: 4 },
      // Only the sharp scene pass needs depth: the opaque Bars & Sinks terrain
      // occludes behind itself; every other material leaves depth untouched.
      (_, i) => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: i === 0, samples: i === 0 ? msaa : 0 }),
    )
    this.targetPixelW = 0
    this.targetPixelH = 0
    this.postScene = new THREE.Scene()
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.soft = makeShader(shaders.screenVertex, shaders.reduceFragment, {
      source: uniform(null),
      pixel: uniform(new THREE.Vector2()),
      first: uniform(0),
    })
    const maps = {
      ...Object.fromEntries(
        ['sharp', 'blur1', 'blur2', 'blur3'].map((key, i) => [key, uniform(this.targets[i].texture)]),
      ),
      focusCenter: uniform(new THREE.Vector2(0.5, 0.5)),
    }
    this.finish = makeShader(shaders.screenVertex, shaders.compositeFragment, maps)
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finish)
    this.screen.frustumCulled = false
    this.postScene.add(this.screen)
  }
  clear() {
    for (const group of this.resources.values()) {
      for (const obj of [...group.meshes, group.wires, group.lights]) {
        obj.geometry.dispose()
        for (const m of [].concat(obj.material)) m.dispose()
      }
      group.plates.forEach(p => p.texture.dispose())
    }
    this.resources.clear()
    this.dropTerrain()
    this.scene.clear()
  }
  dropTerrain() {
    if (!this.terrain) return
    this.terrain.mesh.removeFromParent()
    this.terrain.mesh.geometry.dispose()
    this.terrain.mesh.material.dispose()
    this.terrain.plane.geometry.dispose()
    this.terrain.plane.material.dispose()
    this.terrain = null
  }
  syncTerrain(state) {
    const blend = state.terrainBlend || 0
    const id = blend > 0.001 ? state.terrainId : null
    if (!id) {
      if (this.terrain) this.terrain.mesh.visible = false
      return null
    }
    let entry = null
    for (const group of this.groups || []) {
      if (!group.graph.visible) continue
      entry = group.plates.find(e => e.p.id === id)
      if (entry) break
    }
    if (!entry) return null
    if (!this.terrain || this.terrain.entry !== entry) {
      this.dropTerrain()
      this.terrain = makeTerrain(entry)
    }
    const t = this.terrain
    if (t.mesh.parent !== this.scene) this.scene.add(t.mesh)
    // Puzzle override: heights from a transformed copy of the same cells
    // (null restores the true weights). Written only when the version changes.
    const o = state.terrainOverride
    const want = o && o.id === id && o.values?.length === t.samples.values.length ? o : null
    const ver = want ? want.version : 0
    if (t.overrideVersion !== ver) {
      const attr = t.mesh.geometry.attributes.aValue
      attr.array.set(want ? want.values : t.samples.values)
      attr.needsUpdate = true
      t.overrideVersion = ver
    }
    const p = entry.p
    const g = terrainGeom(p.pose, blend, state.terrainDepth ?? 0.32, state.terrainLift ?? 1)
    t.geom = g
    // uHeight is the height at this blend; the shader also scales lift by uBlend.
    t.height = g.height
    t.uniforms.uCenter.value.set(g.cx, g.cy, g.cz)
    t.uniforms.uSpan.value.set(g.rowSpan, g.colSpan)
    // Bars thin as they land so the gaps read as a skyline, not a carpet.
    const fill = 0.74 - 0.16 * blend
    t.uniforms.uCellSize.value.set((g.rowSpan / p.rows) * fill, (g.colSpan / p.cols) * fill)
    t.uniforms.uHeight.value = t.height
    t.uniforms.uBlend.value = blend
    t.uniforms.uIntensity.value = 0.35 + 0.65 * blend
    t.planeUniforms.uIntensity.value = blend
    t.uniforms.uHoverIndex.value = state.terrainHover ?? -1
    // The idle peak glows only while it is the named focal point.
    t.uniforms.uPeakIndex.value = want || (state.terrainHover ?? -1) >= 0 ? -1 : peakIndex(t.samples)
    t.blend = blend
    t.mesh.visible = true
    return t
  }
  // Ray-march the terrain slab (|x - zero plane| <= height) front to back and
  // return the first bar or sink the ray passes through.
  terrainPick(x, y, camera) {
    const t = this.terrain
    if (!t || !t.mesh.visible || t.blend < 0.5) return null
    this.pickCoords.set(x, y)
    this.pick.setFromCamera(this.pickCoords, camera)
    const { origin, direction } = this.pick.ray
    const p = t.entry.p
    const g = t.geom
    // Work in the plate-local frame: x = lift, y = rows, z = columns.
    const o = terrainToLocal(g, origin.x, origin.y, origin.z)
    const dl = terrainToLocal(g, direction.x, direction.y, direction.z, true)
    const h = g.rowSpan,
      d = g.colSpan
    const H = t.height * t.blend
    if (Math.abs(dl.x) < 1e-5) return null
    const ta = (H - o.x) / dl.x,
      tb = (-H - o.x) / dl.x
    const t0 = Math.min(ta, tb),
      t1 = Math.max(ta, tb)
    const steps = 220
    for (let i = 0; i <= steps; i++) {
      const s = t0 + ((t1 - t0) * i) / steps
      const px = o.x + dl.x * s,
        py = o.y + dl.y * s,
        pz = o.z + dl.z * s
      const u = py / h + 0.5,
        v = 0.5 - pz / d
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
      const row = Math.floor(u * p.rows),
        col = Math.floor(v * p.cols)
      const j = row * p.cols + col
      const lift = shapeLift(t.samples.values[j]) * H
      const off = px
      if ((lift >= 0 && off >= -0.002 && off <= lift) || (lift < 0 && off <= 0.002 && off >= lift)) {
        const s0 = t.samples
        return {
          plateId: p.id,
          index: j,
          row,
          col,
          raw: s0.raw[j],
          value: s0.values[j],
          hot: !!s0.hot[j],
          rms: s0.rms,
          real: s0.real,
          isInt8: s0.isInt8,
          rows: p.rows,
          cols: p.cols,
        }
      }
    }
    return null
  }
  // The tallest |w| cell of the live terrain plus the world point at its tip,
  // so the idle view can name the outlier the eye already lands on.
  terrainPeak() {
    const t = this.terrain
    if (!t || !t.mesh.visible || t.blend < 0.5) return null
    const s0 = t.samples,
      p = t.entry.p
    if (!s0?.values?.length) return null
    let j = 0
    for (let i = 1; i < s0.values.length; i++) if (Math.abs(s0.values[i]) > Math.abs(s0.values[j])) j = i
    const row = Math.floor(j / p.cols),
      col = j % p.cols
    const g = t.geom
    return {
      plateId: p.id,
      index: j,
      row,
      col,
      raw: s0.raw[j],
      value: s0.values[j],
      hot: !!s0.hot[j],
      rms: s0.rms,
      real: s0.real,
      isInt8: s0.isInt8,
      rows: p.rows,
      cols: p.cols,
      tip: terrainToWorld(
        g,
        shapeLift(s0.values[j]) * t.height * t.blend,
        ((row + 0.5) / p.rows - 0.5) * g.rowSpan,
        (0.5 - (col + 0.5) / p.cols) * g.colSpan,
      ),
    }
  }
  load(graph, detail) {
    this.scene.clear()
    this.groups = []
    this.meshes = []
    for (const item of [graph, detail]) {
      if (!item) continue
      if (!this.resources.has(item)) {
        const plates = item.plates.map(p => makePlate(p, this.shared.time))
        const meshes = plates.map(p => p.mesh)
        const extras = item.extras || []
        this.resources.set(item, {
          graph: item,
          plates,
          meshes,
          wires: makeWires(item, this.shared),
          lights: makeLights(item, this.shared),
          extras,
        })
      }
      const group = this.resources.get(item)
      this.groups.push(group)
      this.meshes.push(...group.meshes)
      this.scene.add(...group.meshes, group.wires, group.lights, ...group.extras)
    }
  }
  size(w, h, dpr) {
    this.dpr = dpr
    this.width = w
    this.height = h
    this.webgl.setPixelRatio(dpr)
    this.webgl.setSize(w, h, false)
    const width = Math.ceil(w * dpr),
      height = Math.ceil(h * dpr)
    if (width !== this.targetPixelW || height !== this.targetPixelH) {
      this.targetPixelW = width
      this.targetPixelH = height
      this.targets.forEach((target, i) => {
        const factor = [1, 2, 5, 12][i]
        target.setSize(Math.max(1, Math.ceil(width / factor)), Math.max(1, Math.ceil(height / factor)))
      })
    }
  }
  select(x, y, camera) {
    this.pickCoords.set(x, y)
    this.pick.setFromCamera(this.pickCoords, camera)
    return this.pick
      .intersectObjects(this.meshes, false)
      .find(hit => hit.object.visible && hit.object.userData.part.pose.opacity > 0.15)?.object.userData.part
  }
  update(graph, pass, layer, subset) {
    const group = this.resources.get(graph)
    if (!group) return
    for (const { p, texture } of group.plates) {
      if (subset && !subset.includes(p.layer)) continue
      textureBytes(p, pass, layer, texture.image.data)
      texture.needsUpdate = true
    }
  }
  updatePlate(graph, plateId) {
    const group = this.resources.get(graph)
    if (!group) return
    const item = group.plates.find(entry => entry.p.id === plateId)
    if (!item) return
    textureBytes(item.p, null, 1, item.texture.image.data)
    item.texture.needsUpdate = true
  }
  draw(camera, state) {
    const spotPulse = !state.playing && state.spotlightPulse > 0.01 && state.spotlightT != null
    this.shared.time.value = state.time
    this.shared.phase.value = spotPulse ? state.spotlightT : state.phase
    this.shared.playing.value = state.playing ? 1 : spotPulse ? state.spotlightPulse : 0
    this.shared.pScale.value = this.dpr * clamp(state.scale / 47, 0.4, 2.3)
    this.shared.density.value = clamp((state.scale * this.dpr) / 46, 0.32, 1.35)
    this.finish.uniforms.focusCenter.value.set(0.5, state.focusY ?? 0.5)
    const spotLevel = state.spotlightLevel || 0
    const spotIds = state.spotlightIds
    const hasSpot = spotLevel > 0.01 && spotIds && spotIds.size > 0
    const strongWireSpot = hasSpot && !!state.spotlightStrong
    const wireSpotKey = strongWireSpot ? `${[...spotIds].sort().join(',')}:${Math.round(spotLevel * 20)}` : ''
    const terrainBlend = this.syncTerrain(state) ? state.terrainBlend : 0
    // Deepest layer = one object: fibers and sparks recede while the terrain stands.
    // The Scale lens dims the whole network to a faint star map behind the planets.
    const lensBlend = state.lens?.blend || 0
    // At the deepest layer the terrain is the only subject: fibers all but vanish.
    this.shared.quiet.value = (1 - 0.97 * terrainBlend) * (1 - 0.95 * lensBlend)
    for (const group of this.groups) {
      const { graph, plates, wires, lights } = group
      const outer = graph.mode === 'model'
      if (group.extras)
        for (const ex of group.extras) ex.visible = graph.visible && !ex.userData.hidden && lensBlend < 0.9
      wires.visible = lights.visible = graph.visible
      if (graph.visible && graph.revision !== group.revision) {
        updateCurves(group, spotIds, spotLevel, strongWireSpot)
        group.revision = graph.revision
        group.wireSpotKey = wireSpotKey
      } else if (graph.visible && group.wireSpotKey !== wireSpotKey) {
        updateWireAlpha(group, spotIds, spotLevel, strongWireSpot)
        group.wireSpotKey = wireSpotKey
      }
      let neighborIds = null
      if (strongWireSpot && !outer) {
        neighborIds = new Set()
        for (const w of graph.cables) {
          if (w.source && spotIds.has(w.source.id) && w.target) neighborIds.add(w.target.id)
          if (w.target && spotIds.has(w.target.id) && w.source) neighborIds.add(w.source.id)
        }
      }
      for (const { p, uniforms, mesh } of plates) {
        const { x, y, z, w, h, d, opacity } = p.pose
        mesh.visible = graph.visible && opacity > 0.001
        if (!mesh.visible) continue
        const hover = state.hover === p.id
        const spot = hasSpot && spotIds.has(p.id)
        const neighbor = !spot && !!neighborIds?.has(p.id)
        const sel = state.selectedId === p.id
        mesh.position.set(x, y, z)
        // Chassis depth: unfolded layer plates render as thick glass slabs so the
        // rim and side bevel read; the outer stack keeps its thin sheets.
        mesh.scale.set(outer ? w : w * 2.6, h, d)
        const glow = outer ? p.layer === state.current : state.current && Math.abs(p.t - state.phase) < 0.1
        const dimFactor = state.spotlightStrong ? (neighbor ? 0.36 : 0.8) : 0.52
        const dim = hasSpot && !spot && !hover ? 1 - dimFactor * spotLevel : 1
        mesh.renderOrder = hover ? 4 : spot ? 3 : neighbor || sel ? 2 : outer && glow ? 1 : 0
        // Deepest layer = one object. The extruded plate hands over to the
        // hairline zero-plane as it hinges flat; neighbor slabs cull completely
        // so nothing bleeds past the sheet edge.
        const water =
          terrainBlend > 0
            ? p.id === state.terrainId
              ? Math.max(0, 1 - 1.25 * terrainBlend)
              : Math.max(0, 1 - 1.6 * terrainBlend)
            : 1
        if (water <= 0.001) {
          mesh.visible = false
          continue
        }
        uniforms.intensity.value =
          (hover || spot ? 1 : sel ? Math.min(1, p.opacity + 0.14) : p.opacity) *
          opacity *
          dim *
          water *
          // Full Scale lens: the network culls so no plate ghosts streak behind the planets.
          Math.max(0, 1 - 1.12 * lensBlend)
        uniforms.highlight.value =
          (hover
            ? 1
            : spot
              ? (state.spotlightStrong ? 1 : 0.94) * spotLevel
              : neighbor
                ? 0.28 * spotLevel
                : sel
                  ? 0.62
                  : glow
                    ? 0.82
                    : 0) * opacity
        const waveEnergy =
          (outer && state.open > 0.5) || !state.playing
            ? 0
            : Math.exp(-(((p.t - state.phase) * 16) ** 2)) * opacity
        uniforms.energy.value = Math.min(
          1.28,
          waveEnergy + (spot ? (state.spotlightStrong ? 0.68 : 0.46) * spotLevel * opacity : 0),
        )
      }
    }
    const renderer = this.webgl
    renderer.setRenderTarget(this.targets[0])
    renderer.render(this.scene, camera)
    if (this.planetLens.sync(state.lens, state.time)) {
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(this.planetLens.scene, this.planetLens.camera)
      renderer.autoClear = true
    }
    this.screen.material = this.soft
    for (let i = 1; i < 4; i++) {
      const source = this.targets[i - 1]
      this.soft.uniforms.source.value = source.texture
      this.soft.uniforms.first.value = i === 1 ? 1 : 0
      this.soft.uniforms.pixel.value.set(1.15 / source.width, 1.15 / source.height)
      renderer.setRenderTarget(this.targets[i])
      renderer.render(this.postScene, this.postCamera)
    }
    this.screen.material = this.finish
    renderer.setRenderTarget(null)
    renderer.render(this.postScene, this.postCamera)
  }
}
