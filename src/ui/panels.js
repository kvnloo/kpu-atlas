// Bottom Music Glide Sheet tabs: Stage (3-level + Component Deep-Dive & Heatmap),
// Trace (real kpu-sim 3,841-cycle playback), Missions (Drone/Edge ASIC + Posit/Quire Lab),
// and Learn (6-lesson curriculum + searchable 115-note knowledge base).
import { icon } from "./icons.js";
import { esc, two, formatNs } from "../engine/adapter.js";
import { specimenById } from "../data/kpu-catalog.js";
import { cellInfoAt, computeMatrixStats, drawComponentHeatmap } from "../data/kpu-components.js";
import { LANE_GROUPS } from "../lib/sim-model.js";
import {
  APPS_CATALOG,
  BRANES_MEASURED_EVIDENCE,
  ENERGY_MODEL_PROVENANCE,
  TRACE_SCORECARD_DATA,
  computeEnergyBreakdown,
  encodeFP16,
  encodePosit,
  runQuireCancellationDemo,
  simulateApplication,
} from "../lib/physics-models.js";

export const LESSONS = Object.freeze([
  {
    id: "l1",
    title: "1. Why Data Movement Beats FLOPs",
    duration: "2 min",
    specId: "kpu-compare",
    stage: 2,
    part: "l3-bank0",
    noteId: "movement-first",
    summary:
      "An INT8 MAC costs ~0.06 pJ at 7nm while fetching a single byte from LPDDR5 costs ~38 pJ — over 600× more. Real edge efficiency is won by shrinking DRAM round-trips.",
  },
  {
    id: "l2",
    title: "2. Static Dataflow & Zero Warp Tax",
    duration: "2 min",
    specId: "kpu-t256",
    stage: 4,
    part: "mix",
    noteId: "static-data-path",
    summary:
      "GPUs burn ~1.45 pJ/MAC running instruction caches and warp schedulers to rediscover parallelism every cycle. KPUs compile fixed schedules directly into credit counters (~0.04 pJ/MAC).",
  },
  {
    id: "l3",
    title: "3. Credit-Flow Backpressure",
    duration: "2 min",
    specId: "kpu-t256",
    stage: 2,
    part: "mesh-arb",
    noteId: "credit-flow",
    summary:
      "Tiles only advance across L3 neighbor links when downstream SRAM credits are free — guaranteeing zero dropped packets and zero cache-coherence chatter.",
  },
  {
    id: "l4",
    title: "4. The 70% Writeback Tail in kpu-sim",
    duration: "3 min",
    specId: "kpu-t256",
    stage: 6,
    part: "wb-coalesce",
    noteId: "run-writeback",
    summary:
      "In the real 3,841-cycle kpu-sim trace, all four 64×64 arrays finish compute by 1,351 ns. The remaining 70% is draining C tiles to LPDDR5 — proving why operator fusion matters.",
  },
  {
    id: "l5",
    title: "5. Custom ASICs for Drones & AR Glasses",
    duration: "3 min",
    specId: "drone-asic",
    stage: 4,
    part: "pe-weights",
    noteId: "deadline-work",
    summary:
      "Compiling silicon to an exact drone autonomy stack eliminates 180 g of GPU heatsink (~4.6 W extra rotor hover thrust), compounding flight endurance beyond chip-only savings.",
  },
  {
    id: "l6",
    title: "6. Posit<8,2> & Exact Quire Sums",
    duration: "3 min",
    specId: "kpu-t256",
    stage: 5,
    part: "quire-reg",
    noteId: "posits-now",
    summary:
      "Tapered Posit<8,2> puts maximum bit precision near ±1 while a fixed-width Quire super-accumulator completely prevents FP16 catastrophic cancellation.",
  },
]);

export const TRACE_CHAPTERS = Object.freeze([
  { id: "cold", label: "DMA Fetch", tPs: 120000, desc: "LPDDR5 DMA engines burst A & B tiles into L3 banks" },
  { id: "mesh", label: "L3 Mesh", tPs: 420000, desc: "Block movers fan tiles across the 2×2 neighbor mesh" },
  { id: "compute", label: "64×64 Wave", tPs: 760000, desc: "All 4 systolic arrays fire weight-stationary MAC waves" },
  { id: "drain", label: "Writeback Tail", tPs: 1850000, desc: "Compute done at 1,351 ns — 70% tail drains C to LPDDR5" },
  { id: "done", label: "Finish", tPs: 3720000, desc: "Final burst commits at 3,841 cycles" },
]);

export function renderStageTab(container, state, scene) {
  const spec = specimenById(state.specId);
  const inStage = state.view === "layer";
  const stageObj = spec.stages[(state.stage || 1) - 1] || spec.stages[0];
  const detailGraph = scene?.detail;
  const selPart = inStage && state.partId ? detailGraph?.byId?.get(state.partId) : null;

  // LEVEL 3: Component Deep-Dive (Interactive Signed Matrix Heatmap + 3D Bars & Sinks!)
  if (selPart) {
    const stats = computeMatrixStats(selPart.weights, selPart.scale || 1);
    const peakRow = Math.floor(stats.peakIdx / (selPart.cols || 16));
    const peakCol = stats.peakIdx % (selPart.cols || 16);
    const activeCell = state.probeCell || { row: peakRow, col: peakCol };
    const info = cellInfoAt(selPart, activeCell.row, activeCell.col);
    const terrainOn = scene?.isTerrainActive?.() || false;

    const upChips = (selPart.feedsFrom || [])
      .map((id) => {
        const node = detailGraph?.byId?.get(id);
        if (!node) return "";
        return `<button type="button" class="wire-chip" data-pick-part="${node.id}" style="--chip:${node.color}">${esc(node.short)}</button>`;
      })
      .join("");
    const dnChips = (selPart.sendsTo || [])
      .map((id) => {
        const node = detailGraph?.byId?.get(id);
        if (!node) return "";
        return `<button type="button" class="wire-chip" data-pick-part="${node.id}" style="--chip:${node.color}">${esc(node.short)}</button>`;
      })
      .join("");

    container.innerHTML = `
      <div class="comp-head">
        <button type="button" class="pill-back" data-clear-part>${icon("ArrowLeft", 14)}<span>Stage ${two(stageObj.index)}</span></button>
        <span class="comp-badge" style="--tone:${selPart.color}">${selPart.rows}×${selPart.cols} · ${esc(selPart.unit || "matrix")}</span>
      </div>
      <div class="comp-title-row">
        <div>
          <h3>${esc(selPart.label)}</h3>
          <p class="comp-sub">${esc(selPart.role)} · ${esc(selPart.body)}</p>
        </div>
      </div>

      <div class="comp-matrix-card">
        <div class="comp-matrix-bar">
          <span class="eyebrow">Live signed matrix probe · tap or drag cells</span>
          <button type="button" class="terrain-toggle-btn ${terrainOn ? "active" : ""}" data-toggle-terrain aria-pressed="${terrainOn}">
            ${icon("Mountain", 14)}<span>${terrainOn ? "Flatten 3D Bars" : "3D Bars & Sinks"}</span>
          </button>
        </div>
        <canvas class="comp-heatmap" id="comp-heatmap" height="164" aria-label="Interactive signed matrix heatmap"></canvas>
        <div class="comp-legend">
          <span><i style="background:#3bd6c6"></i>+w rise</span>
          <span><i style="background:#8561eb"></i>−w sink</span>
          <span><i style="background:#f5a848"></i>≥3σ outlier</span>
          <span class="mono" id="comp-probe-readout">${
            info
              ? `(${info.row},${info.col}) ${info.scaled >= 0 ? "+" : "−"}${Math.abs(info.scaled).toFixed(3)} · ${info.sigma.toFixed(1)}σ · Posit8 ${info.positBits}`
              : "Tap cell"
          }</span>
        </div>
      </div>

      <div class="stat-grid-4">
        <div class="stat-box"><span>RMS</span><strong>${stats.rms.toFixed(3)}</strong></div>
        <div class="stat-box"><span>Peak σ</span><strong>${stats.peakSigma.toFixed(1)}σ</strong></div>
        <div class="stat-box"><span>Sparsity</span><strong>${stats.sparsityPct}%</strong></div>
        <div class="stat-box"><span>≥3σ Peaks</span><strong>${stats.outliers}</strong></div>
      </div>

      <div class="wire-grid">
        <div class="wire-col">
          <span class="eyebrow">Feeds from</span>
          <div class="wire-row">${upChips || '<span class="muted">Stage entry</span>'}</div>
        </div>
        <div class="wire-col">
          <span class="eyebrow">Sends to</span>
          <div class="wire-row">${dnChips || '<span class="muted">Stage exit</span>'}</div>
        </div>
      </div>

      <div class="comp-actions">
        ${
          selPart.noteId
            ? `<button type="button" class="action-pill" data-open-note="${esc(selPart.noteId)}">${icon("BookOpen", 14)}<span>Read engineering note</span></button>`
            : ""
        }
        <button type="button" class="action-pill secondary" data-toggle-solo aria-pressed="${state.solo}">
          ${icon("Eye", 14)}<span>${state.solo ? "Show neighbor stages" : "Solo this stage"}</span>
        </button>
      </div>
    `;

    const canvas = container.querySelector("#comp-heatmap");
    if (canvas) {
      drawComponentHeatmap(canvas, selPart, { selectedCell: activeCell });
      const readEl = container.querySelector("#comp-probe-readout");
      const updateFromPointer = (ev) => {
        const rect = canvas.getBoundingClientRect();
        const pad = 4;
        const relX = (ev.clientX - rect.left - pad) / Math.max(1, rect.width - pad * 2);
        const relY = (ev.clientY - rect.top - pad) / Math.max(1, rect.height - pad * 2);
        const col = Math.max(0, Math.min(selPart.cols - 1, Math.floor(relX * selPart.cols)));
        const row = Math.max(0, Math.min(selPart.rows - 1, Math.floor(relY * selPart.rows)));
        state.probeCell = { row, col };
        const ci = cellInfoAt(selPart, row, col);
        drawComponentHeatmap(canvas, selPart, { selectedCell: state.probeCell });
        if (readEl && ci) {
          readEl.textContent = `(${ci.row},${ci.col}) ${ci.scaled >= 0 ? "+" : "−"}${Math.abs(ci.scaled).toFixed(3)} · ${ci.sigma.toFixed(1)}σ · Posit8 ${ci.positBits}`;
        }
      };
      let dragging = false;
      canvas.addEventListener("pointerdown", (ev) => {
        dragging = true;
        updateFromPointer(ev);
      });
      canvas.addEventListener("pointermove", (ev) => {
        if (dragging || ev.pointerType === "mouse") updateFromPointer(ev);
      });
      window.addEventListener(
        "pointerup",
        () => {
          dragging = false;
        },
        { once: false },
      );
    }
    return;
  }

  // LEVEL 2: Stage Unfolded Micro-Architecture
  if (inStage && stageObj) {
    const plates = (detailGraph?.plates || []).map((p) => {
      return `<button type="button" class="plate-row" data-pick-part="${p.id}">
        <span class="plate-dot" style="background:${p.color}"></span>
        <span class="plate-copy">
          <b>${esc(p.label)}</b>
          <small>${esc(p.role)} · ${p.rows}×${p.cols} ${esc(p.unit || "cells")}</small>
        </span>
        <span class="plate-go">${icon("ChevronRight", 15)}</span>
      </button>`;
    });

    container.innerHTML = `
      <div class="comp-head">
        <button type="button" class="pill-back" data-close-stage>${icon("ArrowLeft", 14)}<span>Full pipeline</span></button>
        <button type="button" class="pill-toggle ${state.solo ? "active" : ""}" data-toggle-solo aria-pressed="${state.solo}">
          ${icon("Eye", 13)}<span>${state.solo ? "Only this stage" : "Isolate stage"}</span>
        </button>
      </div>
      <div class="stage-card-intro">
        <span class="eyebrow" style="color:${stageObj.color}">Stage ${two(stageObj.index)} / ${two(spec.stages.length)} · ${esc(stageObj.metric)}</span>
        <h3>${esc(stageObj.name)}</h3>
        <p>${esc(stageObj.summary)}</p>
        <div class="why-box"><b>Why it matters:</b> ${esc(stageObj.why)}</div>
      </div>
      <div class="section-label">
        <span class="eyebrow">Internal hardware plates · tap any plate to inspect weights &amp; 3D Bars</span>
      </div>
      <div class="plate-list">${plates.join("")}</div>
      ${
        stageObj.noteId
          ? `<div class="comp-actions"><button type="button" class="action-pill" data-open-note="${esc(stageObj.noteId)}">${icon("BookOpen", 14)}<span>Open deep-dive note in Learn</span></button></div>`
          : ""
      }
    `;
    return;
  }

  // LEVEL 1: Pipeline Overview
  const metricCards = spec.metrics
    .map(
      (m) => `<div class="metric-card">
      <span>${esc(m.label)}</span>
      <strong>${esc(m.value)}</strong>
      <small>${esc(m.sub)}</small>
    </div>`,
    )
    .join("");

  const stageRows = spec.stages
    .map(
      (st) => `<button type="button" class="plate-row" data-open-stage="${st.index}">
      <span class="plate-dot" style="background:${st.color}"></span>
      <span class="plate-copy">
        <b>S${two(st.index)} · ${esc(st.name)}</b>
        <small>${esc(st.role)} · ${esc(st.metric)}</small>
      </span>
      <span class="plate-go">${icon("ChevronRight", 15)}</span>
    </button>`,
    )
    .join("");

  container.innerHTML = `
    <div class="overview-intro">
      <div class="prov-row">
        <span class="prov-tag">${esc(spec.provenance)}</span>
        <span class="mono muted">${esc(spec.latencyLabel)}</span>
      </div>
      <p>${esc(spec.summary)}</p>
    </div>
    <div class="metric-grid-3">${metricCards}</div>
    <div class="section-label">
      <span class="eyebrow">Tap any silicon stage to unfold internals</span>
    </div>
    <div class="plate-list">${stageRows}</div>
  `;
}

export function renderTraceTab(container, state, simModel) {
  const maxPs = simModel?.end || 3840625;
  const curPs = Math.min(maxPs, Math.max(0, state.tracePs || 0));
  const sample = simModel ? simModel.sample(curPs) : null;
  const pctDone = maxPs > 0 ? Math.round((curPs / maxPs) * 100) : 0;

  const laneBars = LANE_GROUPS.map((g) => {
    const st = sample?.groupStatus?.[g.id] || { working: 0, total: 4 };
    const ratio = Math.round((st.working / Math.max(1, st.total)) * 100);
    return `<div class="lane-bar-row">
      <div class="lane-bar-top">
        <span><i style="background:${g.color}"></i>${esc(g.name)}</span>
        <span class="mono">${st.working}/${st.total} active</span>
      </div>
      <div class="lane-track"><div class="lane-fill" style="width:${ratio}%;background:${g.color}"></div></div>
    </div>`;
  }).join("");

  const chapPills = TRACE_CHAPTERS.map((ch) => {
    const active = Math.abs(curPs - ch.tPs) < 160000;
    return `<button type="button" class="chap-pill ${active ? "active" : ""}" data-trace-seek="${ch.tPs}">${esc(ch.label)}</button>`;
  }).join("");

  const speeds = [0.25, 0.5, 1, 2, 4]
    .map(
      (sp) =>
        `<button type="button" class="spd-pill ${state.traceSpeed === sp ? "active" : ""}" data-trace-speed="${sp}">${sp}×</button>`,
    )
    .join("");

  container.innerHTML = `
    <div class="trace-header">
      <div>
        <span class="eyebrow">Real kpu-sim L-CA Trace · 128×192 × 192×128 Matmul</span>
        <div class="trace-clock mono">${formatNs(curPs)} / ${formatNs(maxPs)} · ${pctDone}%</div>
      </div>
      <div class="trace-controls">
        <button type="button" class="ctrl-icon" data-trace-step="-1" aria-label="Step backward">${icon("SkipBack", 15)}</button>
        <button type="button" class="ctrl-icon primary" data-trace-play aria-label="${state.tracePlaying ? "Pause trace" : "Play trace"}">
          ${icon(state.tracePlaying ? "Pause" : "Play", 16)}
        </button>
        <button type="button" class="ctrl-icon" data-trace-step="1" aria-label="Step forward">${icon("SkipForward", 15)}</button>
      </div>
    </div>

    <div class="trace-scrubber-wrap">
      <input type="range" id="trace-scrubber" min="0" max="${maxPs}" step="10000" value="${Math.round(curPs)}" aria-label="Trace cycle timestamp" />
      <div class="spd-row">${speeds}</div>
    </div>

    <div class="chap-row">${chapPills}</div>

    <div class="lane-bars">${laneBars}</div>

    <div class="metric-grid-3">
      <div class="metric-card"><span>Compute finish</span><strong>1,351 ns</strong><small>633 work cyc (16%)</small></div>
      <div class="metric-card"><span>Writeback tail</span><strong>${simModel?.summary?.writebackTailPct ?? 70}%</strong><small>LPDDR5 drain floor</small></div>
      <div class="metric-card"><span>Branes traces</span><strong>${TRACE_SCORECARD_DATA.totalCompleted}</strong><small>${BRANES_MEASURED_EVIDENCE.matchedFp32Pairs} FP32 pairs</small></div>
    </div>
  `;
}

export function renderMissionsTab(container, state) {
  const appId = state.missionApp || "drone";
  const spec = APPS_CATALOG[appId] || APPS_CATALOG.drone;
  const preset = spec.presets[state.missionPreset || 0] || spec.presets[0];
  const params = {
    ...preset,
    ...(state.missionOverrides?.[appId] || {}),
  };
  const sim = simulateApplication(appId, params);
  const energy = computeEnergyBreakdown({
    precision: state.energyPrecision || "posit8",
    reuseFactor: state.energyReuse || 32,
  });

  const positProbe = encodePosit(state.positValue ?? 0.375, 8, 2);
  const fp16Probe = encodeFP16(state.positValue ?? 0.375);
  const quireDemo = runQuireCancellationDemo({ largeMag: 8192, smallDelta: 0.05, steps: 40 });

  const appPills = Object.entries(APPS_CATALOG)
    .map(
      ([id, info]) =>
        `<button type="button" class="chap-pill ${id === appId ? "active" : ""}" data-mission-app="${id}">${esc(info.shortTitle || info.title)}</button>`,
    )
    .join("");

  const kpu = sim.platforms.kpu;
  const gpu = sim.platforms.gpu;
  const cpu = sim.platforms.cpu;

  const slidersHtml = (spec.sliders || [])
    .map((sl) => {
      const val = params[sl.key] ?? sl.default ?? sl.min;
      return `<label class="slider-row">
        <span class="slider-meta"><span>${esc(sl.label)}</span><strong class="mono">${val} ${esc(sl.unit || "")}</strong></span>
        <input type="range" data-mission-slider="${sl.key}" min="${sl.min}" max="${sl.max}" step="${sl.step}" value="${val}" />
      </label>`;
    })
    .join("");

  container.innerHTML = `
    <div class="mission-head">
      <div class="chap-row">${appPills}</div>
      <p class="muted">${esc(spec.tagline || spec.description || "")}</p>
      <button type="button" class="action-pill secondary" data-sync-mission-3d="${appId}">
        ${icon("Box", 14)}<span>Load ${esc(spec.shortTitle || appId)} ASIC in 3D</span>
      </button>
    </div>

    <div class="metric-grid-3">
      <div class="metric-card accent">
        <span>KPU Custom ASIC</span>
        <strong>${kpu.totalW.toFixed(2)} W</strong>
        <small>${kpu.runtimeMin.toFixed(0)} min endurance</small>
      </div>
      <div class="metric-card">
        <span>Edge GPU</span>
        <strong>${gpu.totalW.toFixed(2)} W</strong>
        <small>${gpu.runtimeMin.toFixed(0)} min${gpu.penaltyW > 0.5 ? ` (+${gpu.penaltyW.toFixed(1)}W mass)` : ""}</small>
      </div>
      <div class="metric-card">
        <span>Endurance Gain</span>
        <strong>+${Math.round(sim.enduranceGainPct)}%</strong>
        <small>vs ${cpu.runtimeMin.toFixed(0)} min CPU</small>
      </div>
    </div>

    <div class="slider-group">${slidersHtml}</div>

    <div class="lab-card">
      <div class="lab-head">
        <span class="eyebrow">Energy Wall · ${esc(ENERGY_MODEL_PROVENANCE)}</span>
        <strong class="mono gold">${energy.savingsRatio.toFixed(1)}× lower pJ/MAC</strong>
      </div>
      <label class="slider-row">
        <span class="slider-meta"><span>Spatial tile reuse factor</span><strong class="mono">${state.energyReuse || 32}×</strong></span>
        <input type="range" data-energy-reuse min="2" max="128" step="2" value="${state.energyReuse || 32}" />
      </label>
      <div class="energy-compare">
        <div><span>Von Neumann GPU</span><strong class="mono">${energy.vonNeumann.total.toFixed(2)} pJ/op</strong></div>
        <div><span>KPU Spatial Dataflow</span><strong class="mono teal">${energy.kpu.total.toFixed(2)} pJ/op</strong></div>
      </div>
    </div>

    <div class="lab-card">
      <div class="lab-head">
        <span class="eyebrow">Posit&lt;8,2&gt; &amp; Quire Cancellation Lab</span>
        <span class="mono muted">Exact IEEE/Posit-2022</span>
      </div>
      <label class="slider-row">
        <span class="slider-meta"><span>Inspect value</span><strong class="mono">${(state.positValue ?? 0.375).toFixed(3)}</strong></span>
        <input type="range" data-posit-slider min="-4" max="4" step="0.025" value="${state.positValue ?? 0.375}" />
      </label>
      <div class="posit-readout mono">
        <div><span>Posit&lt;8,2&gt; (8 bit)</span><b>${positProbe.bitString}</b> <small>= ${positProbe.value.toFixed(4)}</small></div>
        <div><span>IEEE FP16 (16 bit)</span><b>${fp16Probe.bitString}</b> <small>= ${fp16Probe.value.toFixed(4)}</small></div>
      </div>
      <div class="why-box">
        <b>Quire cancellation test (8192 + 40×0.05 − 8192 = 2.0):</b>
        FP16 collapses with <b>${quireDemo.fp16ErrorPct.toFixed(0)}% error</b>; Posit+Quire preserves the exact sum (<b>${quireDemo.quireErrorPct.toFixed(2)}% error</b>).
      </div>
    </div>
  `;
}

export function renderLearnTab(container, state, kb) {
  const items = kb?.items || [];
  const activeNote = state.activeNoteId ? items.find((it) => it.id === state.activeNoteId) : null;

  if (activeNote) {
    const backlinks = (kb?.edges || [])
      .filter((e) => e.from === activeNote.id || e.to === activeNote.id)
      .slice(0, 6)
      .map((e) => {
        const otherId = e.from === activeNote.id ? e.to : e.from;
        const other = items.find((x) => x.id === otherId);
        return other
          ? `<button type="button" class="wire-chip" data-open-note="${esc(other.id)}">${esc(other.title)}</button>`
          : "";
      })
      .join("");

    container.innerHTML = `
      <div class="comp-head">
        <button type="button" class="pill-back" data-close-note>${icon("ArrowLeft", 14)}<span>Back to Learn (${items.length} notes)</span></button>
        <span class="comp-badge">${esc(activeNote.category || "note")}</span>
      </div>
      <article class="note-article">
        <h3>${esc(activeNote.title)}</h3>
        <div class="note-html">${activeNote.html || `<p>${esc(activeNote.summary || "")}</p>`}</div>
      </article>
      ${
        backlinks
          ? `<div class="wire-col"><span class="eyebrow">Connected engineering notes</span><div class="wire-row">${backlinks}</div></div>`
          : ""
      }
    `;
    return;
  }

  const query = (state.kbQuery || "").trim().toLowerCase();
  const cat = state.kbCategory || "all";
  const cats = ["all", ...new Set(items.map((it) => it.category).filter(Boolean))].slice(0, 6);
  const filtered = items.filter((it) => {
    if (cat !== "all" && it.category !== cat) return false;
    if (!query) return true;
    return (
      (it.title || "").toLowerCase().includes(query) ||
      (it.summary || "").toLowerCase().includes(query) ||
      (it.id || "").toLowerCase().includes(query)
    );
  });

  const lessonCards = LESSONS.map(
    (ls) => `<div class="lesson-card">
      <div class="lesson-top">
        <b>${esc(ls.title)}</b>
        <span class="mono muted">${esc(ls.duration)}</span>
      </div>
      <p>${esc(ls.summary)}</p>
      <div class="lesson-actions">
        <button type="button" class="action-pill" data-lesson-3d="${ls.id}">${icon("Box", 13)}<span>Show in 3D</span></button>
        <button type="button" class="action-pill secondary" data-open-note="${ls.noteId}">${icon("BookOpen", 13)}<span>Read note</span></button>
      </div>
    </div>`,
  ).join("");

  const noteRows = filtered
    .slice(0, 30)
    .map(
      (it) => `<button type="button" class="plate-row" data-open-note="${esc(it.id)}">
      <span class="plate-dot" style="background:${it.category === "paper" ? "#f6ad55" : "#5be9d6"}"></span>
      <span class="plate-copy">
        <b>${esc(it.title)}</b>
        <small>${esc((it.summary || it.category || "").slice(0, 110))}</small>
      </span>
      <span class="plate-go">${icon("ChevronRight", 15)}</span>
    </button>`,
    )
    .join("");

  container.innerHTML = `
    <div class="section-label">
      <span class="eyebrow">Interactive KPU Curriculum · synced with 3D hardware</span>
    </div>
    <div class="lesson-list">${lessonCards}</div>

    <div class="section-label" style="margin-top:16px">
      <span class="eyebrow">Curated Knowledge Base · ${filtered.length} of ${items.length} notes &amp; papers</span>
    </div>
    <div class="kb-search-wrap">
      ${icon("Search", 15)}
      <input type="search" id="kb-search-input" value="${esc(state.kbQuery || "")}" placeholder="Search credits, writeback, Posits, systolic, drones..." aria-label="Search 115 curated notes" />
    </div>
    <div class="chap-row">
      ${cats
        .map(
          (c) =>
            `<button type="button" class="chap-pill ${c === cat ? "active" : ""}" data-kb-cat="${esc(c)}">${esc(c === "all" ? "All" : c)}</button>`,
        )
        .join("")}
    </div>
    <div class="plate-list">${noteRows || '<div class="pop-empty">No matching notes found.</div>'}</div>
  `;
}
