// Mode 1: Interactive 3D Digital Loom KPU Simulator
// Renders real Blender loom.glb driven by real kpu-sim L-CA scene.json + activity.json traces.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { makeModel, mapMeshNameToInfo, PART_CATALOG } from '../lib/sim-model.js';
import { sound } from '../lib/audio.js';
import { createCoach } from '../lib/hints.js';

const PRESETS = {
  chip: { label: 'Chip', pos: [0.9, 5.4, 7.6], target: [0.95, 0.05, 0.05] },
  tile: { label: 'Inside a tile', pos: [0.65, 2.05, 1.55], target: [0.42, 0.22, -0.45] },
  plan: { label: 'Plan', pos: [1.0, 9.6, 0.01], target: [1.0, 0.1, 0.0] },
};

const GROUP_HEX = {
  compute: 0xd7b986,
  stream: 0x5be9d6,
  mesh: 0x6cb8ff,
  dram: 0x4fd69a,
};

const EVENT_HEX = {
  DMA: 0x4fd69a,
  MESH: 0x6cb8ff,
  BLOCK_MOVE: 0x6cb8ff,
  STREAM: 0x5be9d6,
  DRAIN: 0xd7b986,
};

const SPEEDS = [
  { label: '0.25×', mult: 0.25 },
  { label: '1×', mult: 1 },
  { label: '2.5×', mult: 2.5 },
];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createChipView(container, { onNavigate }) {
  let mounted = false;
  let active = true;
  let model = null;
  let coach = createCoach();

  // Playback state
  let playing = true;
  let tPs = 680000; // Start right as compute arrays and mesh hops come alive!
  let speedIdx = 1;
  let presetKey = 'chip';
  let exploded = false;
  let explodeBlend = 0;
  let selectedInfo = null;
  let openGroupId = null;
  let spotlightGroupId = null;
  let sheetFull = false;

  // Three.js handles
  let renderer = null;
  let composer = null;
  let scene3d = null;
  let camera = null;
  let controls = null;
  let raycaster = null;
  let rafId = null;
  let lastFrameMs = 0;
  let webglAvailable = true;
  let fallbackCanvas = null;

  // Interactive scene object registries
  const interactiveMeshes = [];
  const meshesByPartKey = new Map();
  const explodeRecords = [];
  let packetPool = [];
  const dieAnchors = [];
  let camAnim = null;

  // DOM refs
  let stageEl = null;
  let loadEl = null;
  let coachEl = null;
  let stageTitleEl = null;
  let clockEl = null;
  let playBtnEl = null;
  let seekEl = null;
  let playheadEl = null;
  let lanesWrapEl = null;
  let stagesWrapEl = null;
  let partCardEl = null;
  let panelEl = null;
  const laneRefs = new Map();
  const tagEls = [];

  function buildShell() {
    container.innerHTML = `
      <div id="chip-stage">
        <div class="chip-load" id="chip-load">
          <div class="chip-load-inner">
            <h2>Loading the Digital Loom…</h2>
            <p>Fetching real kpu-sim 2×2 cycle trace and 3D die geometry.</p>
          </div>
        </div>
      </div>

      <div class="coach-hint" id="coach-hint" hidden>
        <span class="coach-step" id="coach-step">1/4</span>
        <span class="coach-text" id="coach-text"></span>
        <button type="button" class="coach-action" id="coach-action">Next tip</button>
        <button type="button" class="coach-close" id="coach-close" aria-label="Dismiss guide">×</button>
      </div>

      <div class="vrail" role="toolbar" aria-label="3D camera views">
        <button type="button" data-preset="chip" aria-pressed="true">Chip</button>
        <button type="button" data-preset="tile" aria-pressed="false">Inside a tile</button>
        <button type="button" data-preset="plan" aria-pressed="false">Plan</button>
        <i aria-hidden="true"></i>
        <button type="button" id="btn-lift" aria-pressed="false">Lift layers</button>
      </div>

      <aside class="chip-panel" id="chip-panel" aria-label="Trace playback and part inspector">
        <button type="button" class="panel-grab" id="panel-grab" aria-label="Expand or collapse sheet">
          <i></i>
        </button>

        <div class="panel-now">
          <div class="panel-now-meta">
            <span class="badge badge--sim">KPU-SIM L-CA TRACE</span>
            <span class="mono" style="font-size:11.5px;color:var(--mute)">2×2 · 64×64 INT8</span>
          </div>
          <h1 id="stage-title">Four 64×64 arrays multiply while mesh hops overlap</h1>
          <p class="panel-clock">
            Cycle <output id="clock-ns">680</output> / 3,841 ns · 128×192 × 192×128 matmul
          </p>
        </div>

        <div class="transport">
          <button type="button" id="btn-prev" aria-label="Step back 50 ns" title="Step back">
            <svg viewBox="0 0 20 20" width="18" height="18"><path d="M5 4h2v12H5V4zm3.5 6 7.5 5.5v-11L8.5 10z" fill="currentColor"/></svg>
          </button>
          <button type="button" id="btn-play" class="play-btn" aria-label="Pause simulation" aria-pressed="true" title="Play / Pause (Space)">
            <svg viewBox="0 0 20 20" width="20" height="20" id="play-icon"><path d="M5.5 4h3v12h-3V4zm6 0h3v12h-3V4z" fill="currentColor"/></svg>
          </button>
          <button type="button" id="btn-next" aria-label="Step forward 50 ns" title="Step forward">
            <svg viewBox="0 0 20 20" width="18" height="18"><path d="M13 4h2v12h-2V4zM4 4.5v11l7.5-5.5L4 4.5z" fill="currentColor"/></svg>
          </button>
          <div class="speed-group" role="group" aria-label="Playback speed">
            ${SPEEDS.map(
              (s, i) =>
                `<button type="button" data-speed="${i}" aria-pressed="${i === speedIdx ? 'true' : 'false'}">${s.label}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="panel-scroll">
          <div class="tracks">
            <div class="stages" id="stages-wrap"></div>
            <input type="range" class="seek-input" id="seek-input" min="0" max="3841" value="680" aria-label="Scrub simulation time in nanoseconds">
            <div class="lanes-wrap" id="lanes-wrap">
              <div class="playhead" id="playhead"></div>
            </div>
          </div>

          <div class="part-card" id="part-card"></div>

          <details class="epistemic-box">
            <summary>About this real kpu-sim trace</summary>
            <p>
              Recorded directly from Stillwater's cycle-accurate <code>kpu-sim</code> behavioral/L-CA simulator on a 2×2 mesh (four 64×64 INT8 systolic tiles, neighbor-only L3 block movers, two LPDDR5 memory controllers). Every activity bar and packet pulse reflects real simulated timestamps in picoseconds.
            </p>
          </details>
        </div>
      </aside>
    `;

    stageEl = container.querySelector('#chip-stage');
    loadEl = container.querySelector('#chip-load');
    coachEl = container.querySelector('#coach-hint');
    stageTitleEl = container.querySelector('#stage-title');
    clockEl = container.querySelector('#clock-ns');
    playBtnEl = container.querySelector('#btn-play');
    seekEl = container.querySelector('#seek-input');
    playheadEl = container.querySelector('#playhead');
    lanesWrapEl = container.querySelector('#lanes-wrap');
    stagesWrapEl = container.querySelector('#stages-wrap');
    partCardEl = container.querySelector('#part-card');
    panelEl = container.querySelector('#chip-panel');
  }

  function renderCoach(step) {
    if (!coachEl) return;
    if (!step) {
      coachEl.hidden = true;
      return;
    }
    coachEl.hidden = false;
    coachEl.querySelector('#coach-step').textContent = `${step.index + 1}/${step.total}`;
    coachEl.querySelector('#coach-text').textContent = step.text;
    coachEl.querySelector('#coach-action').textContent = step.actionLabel;
  }

  function updatePlayButton() {
    if (!playBtnEl) return;
    playBtnEl.setAttribute('aria-pressed', playing ? 'true' : 'false');
    playBtnEl.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
    const icon = playBtnEl.querySelector('#play-icon');
    if (icon) {
      icon.innerHTML = playing
        ? '<path d="M5.5 4h3v12h-3V4zm6 0h3v12h-3V4z" fill="currentColor"/>'
        : '<path d="M6 4l10 6-10 6V4z" fill="currentColor"/>';
    }
  }

  function buildTimelineDOM() {
    if (!model) return;
    // Stage jump buttons with equal columns so Load & Drain never truncate
    stagesWrapEl.innerHTML = model.stages
      .map((st, idx) => `<button type="button" data-stage="${idx}"><span>${esc(st.label)}</span></button>`)
      .join('');

    stagesWrapEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-stage]');
      if (!btn) return;
      const idx = Number(btn.dataset.stage);
      const st = model.stages[idx];
      if (!st) return;
      tPs = st.start + Math.min(40000, (st.end - st.start) * 0.15);
      sound.step();
      coach.advance('play');
      syncReadouts();
    });

    // Non-overlapping .glane cards (header strip completely separate from bar canvas!)
    for (const grp of model.groups) {
      const el = document.createElement('div');
      el.className = 'glane';
      el.dataset.group = grp.id;
      el.style.setProperty('--c', grp.color);
      el.innerHTML = `
        <button type="button" class="glane-head" aria-expanded="false">
          <span class="glane-dot" aria-hidden="true"></span>
          <b>${esc(grp.name)}</b>
          <small>${esc(grp.short)}</small>
          <em>0/${grp.keys.length} live</em>
        </button>
        <div class="glane-canvas-box">
          <canvas aria-label="${esc(grp.name)} timeline"></canvas>
        </div>
      `;
      lanesWrapEl.appendChild(el);

      const headBtn = el.querySelector('.glane-head');
      const canvas = el.querySelector('canvas');
      const liveEm = el.querySelector('em');

      headBtn.addEventListener('click', () => {
        const nextOpen = openGroupId === grp.id ? null : grp.id;
        openGroupId = nextOpen;
        spotlightGroupId = nextOpen;
        sound.select();
        updateLaneOpenState();
      });

      // Scrubbing directly on canvas
      const scrubFromPointer = (ev) => {
        const rect = canvas.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
        tPs = frac * model.end;
        playing = false;
        updatePlayButton();
        coach.advance('play');
        syncReadouts();
      };
      let dragging = false;
      canvas.addEventListener('pointerdown', (ev) => {
        dragging = true;
        canvas.setPointerCapture?.(ev.pointerId);
        scrubFromPointer(ev);
      });
      canvas.addEventListener('pointermove', (ev) => {
        if (dragging) scrubFromPointer(ev);
      });
      canvas.addEventListener('pointerup', () => {
        dragging = false;
      });
      canvas.addEventListener('pointercancel', () => {
        dragging = false;
      });

      laneRefs.set(grp.id, { grp, el, headBtn, canvas, liveEm });
    }

    drawAllLaneCanvases();
  }

  function updateLaneOpenState() {
    for (const [id, ref] of laneRefs.entries()) {
      const isOpen = openGroupId === id;
      const isDim = spotlightGroupId != null && spotlightGroupId !== id;
      ref.el.classList.toggle('is-open', isOpen);
      ref.el.classList.toggle('is-dim', isDim);
      ref.headBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
    drawAllLaneCanvases();
  }

  function drawLaneCanvas(ref) {
    const { grp, canvas } = ref;
    const isOpen = openGroupId === grp.id;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(200, canvas.clientWidth || 356);
    const cssH = isOpen ? 108 : 26;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle quarter-time grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let q = 1; q <= 3; q++) {
      const gx = Math.round((cssW * q) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, cssH);
      ctx.stroke();
    }

    const scaleX = cssW / model.end;
    if (!isOpen) {
      // Compact merged strip across the 4 nodes
      const y = 6;
      const h = 14;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y, cssW, h);

      for (const key of grp.keys) {
        const segs = model.statsByKey[key]?.segments || [];
        for (const seg of segs) {
          const x0 = seg[0] * scaleX;
          const w = Math.max(1.2, (seg[1] - seg[0]) * scaleX);
          if (seg[2] === 1) {
            ctx.fillStyle = grp.color;
            ctx.globalAlpha = 0.72;
            ctx.fillRect(x0, y, w, h);
          } else if (seg[2] === 2) {
            ctx.fillStyle = '#ff8c66';
            ctx.globalAlpha = 0.28;
            ctx.fillRect(x0, y + h - 4, w, 4);
          }
        }
      }
      ctx.globalAlpha = 1;
      return;
    }

    // Expanded 4-row breakdown with crisp non-overlapping row tracks
    const rowH = 24;
    const padTop = 6;
    const labelW = 54;
    const trackW = Math.max(80, cssW - labelW - 6);
    const rowScaleX = trackW / model.end;

    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.textBaseline = 'middle';

    grp.keys.forEach((key, idx) => {
      const ry = padTop + idx * rowH;
      ctx.fillStyle = '#9aa8be';
      ctx.fillText(grp.labels[idx] || key, 6, ry + 10);

      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(labelW, ry + 3, trackW, 13);

      const segs = model.statsByKey[key]?.segments || [];
      for (const seg of segs) {
        const x0 = labelW + seg[0] * rowScaleX;
        const w = Math.max(1.2, (seg[1] - seg[0]) * rowScaleX);
        if (seg[2] === 1) {
          ctx.fillStyle = grp.color;
          ctx.globalAlpha = 0.92;
          ctx.fillRect(x0, ry + 3, w, 13);
        } else if (seg[2] === 2) {
          ctx.fillStyle = '#ff8c66';
          ctx.globalAlpha = 0.4;
          ctx.fillRect(x0, ry + 11, w, 5);
        }
      }
      ctx.globalAlpha = 1;
    });
  }

  function drawAllLaneCanvases() {
    if (!model) return;
    for (const ref of laneRefs.values()) {
      drawLaneCanvas(ref);
    }
    const w = lanesWrapEl?.clientWidth || 356;
    playheadEl?.style.setProperty('--w', `${w}px`);
  }

  function renderPartCard(sample) {
    if (!partCardEl || !model) return;
    if (!selectedInfo) {
      const s = model.summary;
      partCardEl.innerHTML = `
        <h2>Where the 3,841 cycles actually go</h2>
        <p>Click any tile on the 3D chip to inspect its live state and role, or jump into a lesson.</p>
        <dl>
          <div>
            <dt>${s.avgArrayBusyPct}%</dt>
            <dd>Each 64×64 array works ${s.avgArrayBusyCycles} cycles and finishes at ${s.arraysDoneNs.toLocaleString()} ns.</dd>
          </div>
          <div>
            <dt>${s.writebackTailPct}%</dt>
            <dd>Remaining runtime is mesh drain and LPDDR5 writeback — data movement dominates math.</dd>
          </div>
          <div>
            <dt>0</dt>
            <dd>Hardware caches or tag lookups. Every hop is credit-paced between nearest neighbors.</dd>
          </div>
        </dl>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" class="part-jump" data-jump="learn/von-neumann">Why movement dominates →</button>
          <button type="button" class="part-jump" data-jump="apps/drone">Simulate Drone ASIC →</button>
        </div>
      `;
      return;
    }

    const cat = PART_CATALOG[selectedInfo.catalogKey] || PART_CATALOG.compute_tile;
    const stats = model.statsByKey[selectedInfo.partKey];
    const curState = model.partStateAt(selectedInfo.partKey, tPs);

    const workPct = stats ? stats.workPct : 0;
    const waitPct = stats ? stats.waitPct : 0;
    const idlePct = Math.max(0, 100 - workPct - waitPct);

    partCardEl.style.setProperty('--c', cat.color);
    partCardEl.innerHTML = `
      <button type="button" class="part-close" id="part-close" aria-label="Close part inspector">×</button>
      <h2>${esc(selectedInfo.displayName)}</h2>
      <p class="part-status">Now: ${esc(curState.label)} · Role: ${esc(cat.role)}</p>
      <p>${esc(cat.summary)}</p>

      ${
        stats
          ? `
        <div class="gmeter"><span>Working</span><i><b style="width:${workPct}%"></b></i><code>${workPct}%</code></div>
        <div class="gmeter is-wait"><span>Waiting</span><i><b style="width:${waitPct}%;background:var(--coral)"></b></i><code>${waitPct}%</code></div>
        <div class="gmeter"><span>Idle</span><i><b style="width:${idlePct}%;background:var(--mute);opacity:0.35"></b></i><code>${idlePct}%</code></div>
        ${
          stats.topCause
            ? `<p style="margin-top:8px;font-size:12.5px;color:var(--mute)">Primary wait cause: <code style="color:var(--coral)">${esc(stats.topCause)}</code> (${stats.waitCycles} cycles)</p>`
            : ''
        }
      `
          : ''
      }

      <div class="part-edu">
        <h3>Why this matters</h3>
        <p>${esc(cat.why)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" class="part-jump" data-jump="learn/${esc(cat.lessonId)}">${esc(cat.lessonLabel)} →</button>
          <button type="button" class="part-jump" data-jump="knowledge/${esc(cat.noteId)}">${esc(cat.noteLabel)} →</button>
        </div>
      </div>
    `;
  }

  function syncReadouts() {
    if (!model) return;
    const sample = model.sample(tPs);
    stageTitleEl.textContent = sample.stage.headline;
    clockEl.textContent = sample.tNs.toLocaleString();
    seekEl.value = String(sample.tNs);
    playheadEl.style.setProperty('--p', sample.frac.toFixed(5));

    // Active stage pill
    const stageBtns = stagesWrapEl.querySelectorAll('button[data-stage]');
    stageBtns.forEach((btn, idx) => {
      btn.classList.toggle('is-on', idx === sample.stage.index);
    });

    // Group live badges
    for (const [id, ref] of laneRefs.entries()) {
      const gs = sample.groupStatus[id];
      const live = gs.working > 0;
      ref.el.classList.toggle('is-live', live);
      ref.liveEm.textContent = live
        ? `${gs.working}/${gs.total} active`
        : gs.waiting > 0
          ? `${gs.waiting}/${gs.total} wait`
          : 'idle';
    }

    if (selectedInfo) {
      const statusEl = partCardEl.querySelector('.part-status');
      if (statusEl) {
        const curState = model.partStateAt(selectedInfo.partKey, tPs);
        const cat = PART_CATALOG[selectedInfo.catalogKey] || PART_CATALOG.compute_tile;
        statusEl.textContent = `Now: ${curState.label} · Role: ${cat.role}`;
      }
    }

    return sample;
  }

  // ============================================================
  // THREE.JS 3D SCENE SETUP
  // ============================================================
  function animateCameraTo(preset) {
    if (!camera || !controls) return;
    const isDesktop = window.innerWidth > 860;
    // Slight X shift on desktop so die sits centered in the open viewport left of the 408px right panel
    const xShift = isDesktop && preset === PRESETS.chip ? 1.05 : 0;
    camAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(preset.pos[0] + xShift, preset.pos[1], preset.pos[2]),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(preset.target[0] + xShift, preset.target[1], preset.target[2]),
      elapsed: 0,
      duration: 0.65,
    };
  }

  function setupFallback2D() {
    webglAvailable = false;
    loadEl.hidden = true;
    fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    stageEl.appendChild(fallbackCanvas);
  }

  function renderFallback2D(sample) {
    if (!fallbackCanvas || !model) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = stageEl.clientWidth || 800;
    const h = stageEl.clientHeight || 500;
    if (fallbackCanvas.width !== Math.round(w * dpr) || fallbackCanvas.height !== Math.round(h * dpr)) {
      fallbackCanvas.width = Math.round(w * dpr);
      fallbackCanvas.height = Math.round(h * dpr);
    }
    const ctx = fallbackCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070a11';
    ctx.fillRect(0, 0, w, h);

    const viewW = window.innerWidth > 860 ? w - 420 : w;
    const viewH = window.innerWidth <= 860 ? h * 0.52 : h;
    const scale = Math.min(viewW / 12.2, viewH / 7.4);
    const ox = viewW * 0.5;
    const oy = viewH * 0.5;

    // Die plate
    ctx.fillStyle = '#101829';
    ctx.strokeStyle = 'rgba(215,185,134,0.35)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(ox - 5.33 * scale, oy - 2.93 * scale, 10.66 * scale, 5.86 * scale);
    ctx.strokeRect(ox - 5.33 * scale, oy - 2.93 * scale, 10.66 * scale, 5.86 * scale);

    // Draw 4 nodes (L3 + Compute)
    for (let i = 0; i < 4; i++) {
      const l3 = model.partCoords[`l3[${i}]`];
      const cf = model.partCoords[`cf[${i}]`];
      const cfSt = model.partStateAt(`node${i}.array`, tPs).state;
      const l3St = model.partStateAt(`node${i}.l3`, tPs).state;
      if (l3) {
        ctx.fillStyle = l3St === 1 ? 'rgba(108,184,255,0.45)' : 'rgba(108,184,255,0.12)';
        ctx.strokeStyle = '#6cb8ff';
        ctx.fillRect(ox + (l3.x - 0.45) * scale, oy + (l3.z - 0.45) * scale, 0.9 * scale, 0.9 * scale);
        ctx.strokeRect(ox + (l3.x - 0.45) * scale, oy + (l3.z - 0.45) * scale, 0.9 * scale, 0.9 * scale);
      }
      if (cf) {
        ctx.fillStyle = cfSt === 1 ? 'rgba(215,185,134,0.6)' : 'rgba(215,185,134,0.14)';
        ctx.strokeStyle = '#d7b986';
        ctx.fillRect(ox + (cf.x - 0.45) * scale, oy + (cf.z - 0.45) * scale, 0.9 * scale, 0.9 * scale);
        ctx.strokeRect(ox + (cf.x - 0.45) * scale, oy + (cf.z - 0.45) * scale, 0.9 * scale, 0.9 * scale);
      }
    }

    // Active packets
    for (const pkt of sample.activePackets) {
      const px = ox + (pkt.fromPos.x + (pkt.toPos.x - pkt.fromPos.x) * pkt.u) * scale;
      const pz = oy + (pkt.fromPos.z + (pkt.toPos.z - pkt.fromPos.z) * pkt.u) * scale;
      ctx.beginPath();
      ctx.arc(px, pz, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#' + (EVENT_HEX[pkt.kind] || 0x5be9d6).toString(16).padStart(6, '0');
      ctx.fill();
    }
  }

  async function initThree(glbUrl) {
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setupFallback2D();
      return;
    }

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(stageEl.clientWidth || window.innerWidth, stageEl.clientHeight || window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    stageEl.appendChild(renderer.domElement);

    scene3d = new THREE.Scene();
    scene3d.background = new THREE.Color(0x070a11);
    scene3d.fog = new THREE.FogExp2(0x070a11, 0.022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene3d.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    camera = new THREE.PerspectiveCamera(
      34,
      (stageEl.clientWidth || window.innerWidth) / Math.max(1, stageEl.clientHeight || window.innerHeight),
      0.08,
      100,
    );

    const isDesktop = window.innerWidth > 860;
    const xShift = isDesktop ? 1.05 : 0;
    camera.position.set(PRESETS.chip.pos[0] + xShift, PRESETS.chip.pos[1], PRESETS.chip.pos[2]);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(PRESETS.chip.target[0] + xShift, PRESETS.chip.target[1], PRESETS.chip.target[2]);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 1.4;
    controls.maxDistance = 18;
    controls.update();

    // Crisp studio lighting over the dark obsidian die
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.55);
    keyLight.position.set(6, 11, 6);
    scene3d.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5be9d6, 0.75);
    rimLight.position.set(-8, 5, -6);
    scene3d.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0x9bb8e8, 0x090d16, 0.45);
    scene3d.add(fillLight);

    // Subtle ground grid beneath circuit board
    const grid = new THREE.GridHelper(28, 28, 0x1d2b44, 0x11192a);
    grid.position.y = -0.92;
    grid.material.transparent = true;
    grid.material.opacity = 0.42;
    scene3d.add(grid);

    // Post-processing selective bloom for glowing active tiles & packets
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene3d, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(stageEl.clientWidth || 800, stageEl.clientHeight || 600),
      0.34,
      0.55,
      0.72,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    raycaster = new THREE.Raycaster();

    // Load Blender loom.glb
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(glbUrl);
    const root = gltf.scene;
    scene3d.add(root);

    // Register interactive meshes & exploded-layer offsets
    root.traverse((obj) => {
      if (!obj.isObject3D) return;
      const name = obj.name || '';

      // Record vertical explode lift offsets by architectural layer
      if (obj.parent === root || name) {
        let lift = 0;
        if (name.startsWith('Circuit board') || name.startsWith('Solder resist')) lift = -0.7;
        else if (name.startsWith('Package')) lift = -0.35;
        else if (name === 'die' || name === 'Die mask') lift = 0.15;
        else if (/^(l3|cf|noc|mc|phy|io)/.test(name)) lift = 0.55;
        else if (/^(PE |Fabric |Bank |Logic )/.test(name)) lift = 1.05;
        else if (name.startsWith('Detail')) lift = 0.72;
        if (lift !== 0) {
          explodeRecords.push({ obj, baseY: obj.position.y, lift });
        }
      }

      if (obj.isMesh) {
        const info = mapMeshNameToInfo(name) || mapMeshNameToInfo(obj.parent?.name);
        if (info) {
          // Clone material so each tile/unit can glow independently
          obj.material = obj.material.clone();
          if (obj.material.emissive) {
            obj.material.emissive = new THREE.Color(0x000000);
            obj.material.emissiveIntensity = 0;
          }
          obj.userData.kpuInfo = info;
          interactiveMeshes.push(obj);
          if (!meshesByPartKey.has(info.partKey)) {
            meshesByPartKey.set(info.partKey, []);
          }
          meshesByPartKey.get(info.partKey).push(obj);
        }
      }
    });

    // Build reusable crisp luminous packet beacons for active DMA/MESH/STREAM/DRAIN transfers
    const orbGeo = new THREE.SphereGeometry(0.036, 16, 16);
    packetPool = Array.from({ length: 32 }, () => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x5be9d6,
        emissive: 0x5be9d6,
        emissiveIntensity: 1.65,
        roughness: 0.2,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      mesh.visible = false;
      scene3d.add(mesh);
      return mesh;
    });

    // Subtle neighbor mesh traces floating just above die surface
    const meshLinks = [
      ['l3[0]', 'l3[1]'],
      ['l3[0]', 'l3[2]'],
      ['l3[1]', 'l3[3]'],
      ['l3[2]', 'l3[3]'],
    ];
    for (const [a, b] of meshLinks) {
      const pa = model.partCoords[a];
      const pb = model.partCoords[b];
      if (!pa || !pb) continue;
      const pts = [new THREE.Vector3(pa.x, 0.34, pa.z), new THREE.Vector3(pb.x, 0.34, pb.z)];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x6cb8ff, transparent: true, opacity: 0.38 });
      scene3d.add(new THREE.Line(lineGeo, lineMat));
    }

    // Create subtle die anchor callout tags
    const tagDefs = [
      { label: 'Node 0', pos: new THREE.Vector3(0.4, 0.42, -0.5) },
      { label: 'Node 1', pos: new THREE.Vector3(2.4, 0.42, -0.5) },
      { label: 'Node 2', pos: new THREE.Vector3(0.4, 0.42, 0.5) },
      { label: 'Node 3', pos: new THREE.Vector3(2.4, 0.42, 0.5) },
      { label: 'LPDDR5 0', pos: new THREE.Vector3(4.55, 0.42, 0) },
      { label: 'LPDDR5 1', pos: new THREE.Vector3(-1.75, 0.42, 0) },
      { label: 'Host I/O', pos: new THREE.Vector3(-3.73, 0.38, -0.5) },
    ];
    for (const td of tagDefs) {
      const div = document.createElement('div');
      div.className = 'chip-tag';
      div.textContent = td.label;
      stageEl.appendChild(div);
      dieAnchors.push({ pos: td.pos, el: div });
      tagEls.push(div);
    }

    // Click vs drag pointer picking on 3D meshes
    let downX = 0;
    let downY = 0;
    renderer.domElement.addEventListener('pointerdown', (ev) => {
      downX = ev.clientX;
      downY = ev.clientY;
    });
    renderer.domElement.addEventListener('pointerup', (ev) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) {
        selectedInfo = hits[0].object.userData.kpuInfo;
        sound.select();
        coach.advance('inspect');
        renderPartCard(model.sample(tPs));
      }
    });

    loadEl.hidden = true;
  }

  function updateThreeFrame(dtSec, sample) {
    if (!webglAvailable || !renderer || !scene3d || !camera) {
      renderFallback2D(sample);
      return;
    }

    // Smooth camera preset interpolation
    if (camAnim) {
      camAnim.elapsed += dtSec;
      const u = Math.min(1, camAnim.elapsed / camAnim.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
      if (u >= 1) camAnim = null;
    }

    // Smooth explode-layer transition
    const targetExplode = exploded ? 1 : 0;
    if (Math.abs(explodeBlend - targetExplode) > 0.001) {
      explodeBlend += (targetExplode - explodeBlend) * Math.min(1, dtSec * 8);
      for (const rec of explodeRecords) {
        rec.obj.position.y = rec.baseY + rec.lift * explodeBlend;
      }
    }

    // Glow meshes from real activity.json states
    for (const [partKey, meshes] of meshesByPartKey.entries()) {
      const st = model.partStateAt(partKey, tPs);
      for (const mesh of meshes) {
        const info = mesh.userData.kpuInfo;
        const mat = mesh.material;
        if (!mat || !mat.emissive) continue;

        const isSelected = selectedInfo && selectedInfo.id === info.id;
        const isDim = spotlightGroupId && spotlightGroupId !== info.group && !isSelected;

        if (isSelected) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 0.85;
        } else if (st.state === 1) {
          mat.emissive.setHex(GROUP_HEX[info.group] || 0x5be9d6);
          mat.emissiveIntensity = isDim ? 0.15 : 0.95;
        } else if (st.state === 2) {
          mat.emissive.setHex(0xff8c66);
          mat.emissiveIntensity = isDim ? 0.04 : 0.24;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }

    // Animate glowing data packets in flight along arched paths
    const activePkts = sample.activePackets;
    const liftOffset = 0.45 * explodeBlend;
    for (let i = 0; i < packetPool.length; i++) {
      const orb = packetPool[i];
      if (i < activePkts.length) {
        const pkt = activePkts[i];
        const x = pkt.fromPos.x + (pkt.toPos.x - pkt.fromPos.x) * pkt.u;
        const z = pkt.fromPos.z + (pkt.toPos.z - pkt.fromPos.z) * pkt.u;
        const arc = pkt.isSameTile ? 0.14 + Math.sin(pkt.u * Math.PI) * 0.16 : 0.08 + Math.sin(pkt.u * Math.PI) * 0.34;
        orb.position.set(x, 0.28 + liftOffset + arc, z);
        const hex = EVENT_HEX[pkt.kind] || 0x5be9d6;
        orb.material.color.setHex(hex);
        orb.material.emissive.setHex(hex);
        orb.scale.setScalar(pkt.kind === 'DMA' ? 1.15 : 0.92);
        orb.visible = true;
      } else {
        orb.visible = false;
      }
    }

    controls.update();
    composer.render();

    // Project die anchor tags cleanly onto viewport (hiding behind panel)
    const w = stageEl.clientWidth || window.innerWidth;
    const h = stageEl.clientHeight || window.innerHeight;
    const isDesktop = window.innerWidth > 860;
    const rightBound = isDesktop ? w - 432 : w - 12;
    const bottomBound = isDesktop ? h - 68 : h * 0.46;
    const tmp = new THREE.Vector3();

    for (const anchor of dieAnchors) {
      tmp.copy(anchor.pos);
      tmp.y += 0.6 * explodeBlend;
      tmp.project(camera);
      const sx = (tmp.x * 0.5 + 0.5) * w;
      const sy = (-tmp.y * 0.5 + 0.5) * h;
      const visible = tmp.z < 1 && sx > 24 && sx < rightBound && sy > 56 && sy < bottomBound;
      anchor.el.style.display = visible ? 'block' : 'none';
      if (visible) {
        anchor.el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
      }
    }
  }

  function tick(nowMs) {
    if (!active) return;
    rafId = requestAnimationFrame(tick);
    const dtSec = lastFrameMs ? Math.min(0.08, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;

    if (model && playing) {
      // 1x plays the full 3.841 us run in ~14 seconds so every phase is easy to read
      const psPerSec = (model.end / 14) * SPEEDS[speedIdx].mult;
      tPs += dtSec * psPerSec;
      if (tPs >= model.end) {
        tPs = 0;
      }
    }

    if (model) {
      const sample = syncReadouts();
      updateThreeFrame(dtSec, sample);
    }
  }

  function handleResize() {
    if (!stageEl) return;
    const w = stageEl.clientWidth || window.innerWidth;
    const h = stageEl.clientHeight || window.innerHeight;
    if (renderer && camera && composer) {
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    }
    drawAllLaneCanvases();
  }

  function wireControls() {
    // Camera presets
    container.querySelectorAll('.vrail button[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset;
        if (!PRESETS[key]) return;
        presetKey = key;
        container.querySelectorAll('.vrail button[data-preset]').forEach((b) => {
          b.setAttribute('aria-pressed', b.dataset.preset === key ? 'true' : 'false');
        });
        sound.tick();
        animateCameraTo(PRESETS[key]);
      });
    });

    // Lift layers (exploded view)
    const liftBtn = container.querySelector('#btn-lift');
    liftBtn.addEventListener('click', () => {
      exploded = !exploded;
      liftBtn.setAttribute('aria-pressed', exploded ? 'true' : 'false');
      sound.select();
      coach.advance('inspect');
    });

    // Play / Pause / Step
    playBtnEl.addEventListener('click', () => {
      playing = !playing;
      updatePlayButton();
      sound.tick();
      coach.advance('play');
    });

    container.querySelector('#btn-prev').addEventListener('click', () => {
      if (!model) return;
      playing = false;
      updatePlayButton();
      tPs = Math.max(0, tPs - 50000);
      sound.step();
      syncReadouts();
    });

    container.querySelector('#btn-next').addEventListener('click', () => {
      if (!model) return;
      playing = false;
      updatePlayButton();
      tPs = Math.min(model.end, tPs + 50000);
      sound.step();
      syncReadouts();
    });

    // Speed selectors
    container.querySelectorAll('.speed-group button[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        speedIdx = Number(btn.dataset.speed) || 1;
        container.querySelectorAll('.speed-group button[data-speed]').forEach((b) => {
          b.setAttribute('aria-pressed', Number(b.dataset.speed) === speedIdx ? 'true' : 'false');
        });
        sound.tick();
      });
    });

    // Scrubber range input
    seekEl.addEventListener('input', () => {
      if (!model) return;
      playing = false;
      updatePlayButton();
      tPs = Math.min(model.end, Number(seekEl.value) * 1000);
      coach.advance('play');
      syncReadouts();
    });

    // Mobile sheet expand/collapse
    container.querySelector('#panel-grab').addEventListener('click', () => {
      sheetFull = !sheetFull;
      panelEl.classList.toggle('is-full', sheetFull);
      sound.tick();
    });

    // Part card delegation (close + jump to lessons / knowledge)
    partCardEl.addEventListener('click', (e) => {
      if (e.target.closest('#part-close')) {
        selectedInfo = null;
        sound.tick();
        renderPartCard(model.sample(tPs));
        return;
      }
      const jumpBtn = e.target.closest('button[data-jump]');
      if (jumpBtn) {
        const [mode, sub] = jumpBtn.dataset.jump.split('/');
        sound.switchMode();
        onNavigate(mode, sub || '');
      }
    });

    // Discovery Coach controls
    coach.onChange(renderCoach);
    renderCoach(coach.getCurrent());

    coachEl.querySelector('#coach-action').addEventListener('click', () => {
      const cur = coach.getCurrent();
      sound.tick();
      if (cur?.route) {
        const [mode, sub] = cur.route.replace(/^#/, '').split('/');
        coach.advance();
        onNavigate(mode, sub || '');
      } else {
        coach.advance();
      }
    });

    coachEl.querySelector('#coach-close').addEventListener('click', () => {
      coach.dismiss();
      sound.tick();
    });

    // Keyboard shortcut (Space to play/pause when on chip view)
    window.addEventListener('keydown', (e) => {
      if (!active) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        playing = !playing;
        updatePlayButton();
      } else if (e.code === 'ArrowRight' && model) {
        playing = false;
        updatePlayButton();
        tPs = Math.min(model.end, tPs + 50000);
        syncReadouts();
      } else if (e.code === 'ArrowLeft' && model) {
        playing = false;
        updatePlayButton();
        tPs = Math.max(0, tPs - 50000);
        syncReadouts();
      }
    });

    window.addEventListener('resize', handleResize);
  }

  async function mount() {
    if (mounted) return;
    mounted = true;
    buildShell();
    wireControls();

    const [sceneData, activityData] = await Promise.all([
      fetch('./assets/scene.json').then((r) => r.json()),
      fetch('./assets/activity.json').then((r) => r.json()),
    ]);

    model = makeModel(sceneData, activityData);
    seekEl.max = String(model.summary.totalNs);
    buildTimelineDOM();
    renderPartCard(model.sample(tPs));
    syncReadouts();

    await initThree('./assets/loom.glb');
    handleResize();

    // Expose deterministic test/inspection hook
    window.__kpu = {
      ready: true,
      getState: () => ({
        tNs: Math.round(tPs / 1000),
        playing,
        presetKey,
        exploded,
        webglAvailable,
        selectedPart: selectedInfo?.id || null,
        summary: model.summary,
      }),
      setTimeNs: (ns) => {
        tPs = Math.max(0, Math.min(model.end, ns * 1000));
        playing = false;
        updatePlayButton();
        const s = syncReadouts();
        updateThreeFrame(0.016, s);
      },
      setPreset: (key) => {
        if (PRESETS[key]) {
          presetKey = key;
          animateCameraTo(PRESETS[key]);
        }
      },
      selectPart: (meshName) => {
        selectedInfo = mapMeshNameToInfo(meshName);
        renderPartCard(model.sample(tPs));
      },
    };

    lastFrameMs = performance.now();
    if (active) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function setActive(isNowActive) {
    active = isNowActive;
    if (active && mounted) {
      handleResize();
      lastFrameMs = performance.now();
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else if (!active && rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  return { mount, setActive };
}
