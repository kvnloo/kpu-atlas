// Builds Level-1 pipeline graphs AND Level-2 unfolded internal hardware graphs
// directly compatible with Tensor Atlas WebGL2 Renderer, unfold.js, and Bars & Sinks.
import { specimenById } from "./kpu-catalog.js";
import { two } from "../engine/adapter.js";

function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateHardwareMatrix(rows, cols, { seed = 1, pattern = "systolic", bias = 0 } = {}) {
  const out = new Int8Array(rows * cols);
  const rand = seededRandom(seed);
  const peakR1 = Math.floor(rows * (0.28 + (seed % 5) * 0.1));
  const peakC1 = Math.floor(cols * (0.25 + ((seed * 3) % 5) * 0.12));
  const peakR2 = Math.floor(rows * (0.68 - (seed % 3) * 0.1));
  const peakC2 = Math.floor(cols * (0.72 - ((seed * 7) % 4) * 0.1));

  for (let r = 0; r < rows; r++) {
    const rn = r / Math.max(1, rows - 1) - 0.5;
    for (let c = 0; c < cols; c++) {
      const cn = c / Math.max(1, cols - 1) - 0.5;
      let v = 0;
      if (pattern === "systolic") {
        const wave = Math.sin((rn + cn) * 11.5 + seed * 0.4) * 26;
        const tile = ((r >> 2) + (c >> 2)) % 2 === 0 ? 11 : -10;
        v = wave + tile + (rand() - 0.5) * 24;
      } else if (pattern === "sram") {
        const bank = Math.sin(rn * 18.0 + seed) * 24;
        const burst = Math.cos(cn * 9.0 - seed * 0.7) * 16;
        v = bank + burst + (rand() - 0.5) * 20;
      } else if (pattern === "dma") {
        const lane = Math.cos(cn * 22.0 + seed) * 28;
        v = lane * (0.6 + 0.4 * Math.sin(rn * 6.0)) + (rand() - 0.5) * 22;
      } else if (pattern === "quire") {
        const g = (rand() + rand() + rand() - 1.5) * 16;
        v = g + Math.sin(rn * 14) * Math.cos(cn * 14) * 14;
      } else {
        const diag = Math.exp(-Math.pow((rn - cn) * 5.2, 2)) * 42 - 10;
        v = diag + (rand() - 0.5) * 24;
      }
      const d1 = Math.hypot(r - peakR1, c - peakC1);
      const d2 = Math.hypot(r - peakR2, c - peakC2);
      if (d1 < 0.75) v = 114 + Math.round(rand() * 12);
      else if (d1 < 1.6) v += 46;
      if (d2 < 0.75) v = -(108 + Math.round(rand() * 14));
      else if (d2 < 1.6) v -= 42;

      v += bias;
      out[r * cols + c] = Math.max(-127, Math.min(127, Math.round(v)));
    }
  }
  return out;
}

function makeCable(source, target, { yOff = 0, zOff = 0, alpha = 0.28, spark = true, speed = 0.24, phase = 0.1 } = {}) {
  const sx = source.x + source.w * 0.5;
  const tx = target.x - target.w * 0.5;
  const dx = tx - sx;
  const sy = source.y + yOff;
  const sz = source.z + zOff;
  const ty = target.y + yOff * 0.85;
  const tz = target.z + zOff * 0.85;
  return {
    source,
    target,
    from: source.color,
    to: target.color,
    a: [sx, sy, sz],
    b: [sx + dx * 0.36, sy + (ty - sy) * 0.15, sz + (tz - sz) * 0.15],
    c: [tx - dx * 0.36, ty - (ty - sy) * 0.15, tz - (tz - sz) * 0.15],
    d: [tx, ty, tz],
    alpha,
    spark,
    speed,
    phase,
    t0: source.t ?? 0,
    t1: target.t ?? 1,
  };
}

const STAGE_SUBPLATES = [
  (stage) => [
    {
      id: "mix",
      label: "Ingress Request Gate",
      short: "Ingress",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: stage.color,
      pattern: "router",
      unit: "Burst req credits",
      scale: 1.0,
      role: "Entry tile descriptor queue",
      body: "Receives statically compiled tile descriptors and checks downstream L3 credit availability before issuing off-chip bursts.",
      noteId: stage.noteId || "static-data-path",
      feedsFrom: [],
      sendsTo: ["dma-ch0", "dma-ch1"],
    },
    {
      id: "dma-ch0",
      label: "DMA Engine 0 · Matrix A Stream",
      short: "DMA Ch0",
      x: -4.4,
      y: 1.35,
      z: 1.15,
      w: 0.28,
      h: 2.35,
      d: 2.55,
      rows: 20,
      cols: 20,
      color: "#4fd69a",
      pattern: "dma",
      unit: "LPDDR5 burst bytes",
      scale: 0.64,
      role: "Row-tile burst engine",
      body: "Streams 64×64 row tiles from off-chip memory into L3 scratchpad banks in contiguous bursts, avoiding random cache-line overhead.",
      noteId: "movement-first",
      feedsFrom: ["mix"],
      sendsTo: ["addr-gen", "collect"],
    },
    {
      id: "dma-ch1",
      label: "DMA Engine 1 · Weight Tile B",
      short: "DMA Ch1",
      x: -4.4,
      y: -1.35,
      z: -1.15,
      w: 0.28,
      h: 2.35,
      d: 2.55,
      rows: 20,
      cols: 20,
      color: "#5be9d6",
      pattern: "dma",
      unit: "INT8 / Posit8 weights",
      scale: 0.48,
      role: "Weight-stationary prefetcher",
      body: "Prefetches signed INT8 / Posit<8,2> weight blocks ahead of compute so systolic tiles never stall waiting for coefficients.",
      noteId: "movement-first",
      feedsFrom: ["mix"],
      sendsTo: ["addr-gen", "collect"],
    },
    {
      id: "addr-gen",
      label: "Static Stride & Credit Map",
      short: "Stride Gen",
      x: 1.4,
      y: 0.15,
      z: 0.2,
      w: 0.26,
      h: 2.75,
      d: 2.9,
      rows: 24,
      cols: 24,
      color: "#d7b986",
      pattern: "router",
      unit: "Tile bank offsets",
      scale: 0.85,
      role: "Zero-tag address generator",
      body: "Hardware affine loop counters compute exact bank addresses deterministically — zero TLB thrash, zero associative tag comparisons.",
      noteId: "static-data-path",
      feedsFrom: ["dma-ch0", "dma-ch1"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "L3 Bank Injection Port",
      short: "L3 Inject",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: "#6cb8ff",
      pattern: "sram",
      unit: "L3 write credits",
      scale: 0.72,
      role: "Stage egress to L3 mesh",
      body: "Commits full tiles into banked L3 scratchpad and releases ready credits to downstream block movers.",
      noteId: "credit-flow",
      feedsFrom: ["dma-ch0", "dma-ch1", "addr-gen"],
      sendsTo: [],
    },
  ],
  (stage) => [
    {
      id: "mix",
      label: "Mesh Credit Ingress",
      short: "Credit In",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: stage.color,
      pattern: "router",
      unit: "Hop credits",
      scale: 0.78,
      role: "2D mesh entry port",
      body: "Accepts ready tiles from ingress DMA and routes them along statically scheduled X/Y neighbor links.",
      noteId: "credit-flow",
      feedsFrom: [],
      sendsTo: ["l3-bank0", "l3-bank1", "mesh-arb"],
    },
    {
      id: "l3-bank0",
      label: "L3 Bank North (Weight Vault)",
      short: "L3 North",
      x: -3.8,
      y: 1.45,
      z: 1.25,
      w: 0.28,
      h: 2.35,
      d: 2.6,
      rows: 24,
      cols: 24,
      color: "#6cb8ff",
      pattern: "sram",
      unit: "SRAM bank words",
      scale: 0.56,
      role: "Double-buffered tile vault",
      body: "Holds resident matrix tiles so multiple systolic passes reuse weights without returning to LPDDR5.",
      noteId: "memory-roles",
      feedsFrom: ["mix"],
      sendsTo: ["mesh-arb", "collect"],
    },
    {
      id: "l3-bank1",
      label: "L3 Bank South (Activation)",
      short: "L3 South",
      x: -3.8,
      y: -1.45,
      z: -1.25,
      w: 0.28,
      h: 2.35,
      d: 2.6,
      rows: 24,
      cols: 24,
      color: "#5be9d6",
      pattern: "sram",
      unit: "Activation slices",
      scale: 0.61,
      role: "Streaming activation bank",
      body: "Ping-pong SRAM bank that absorbs incoming sensor/feature tiles while the sibling half drains toward L2.",
      noteId: "memory-roles",
      feedsFrom: ["mix"],
      sendsTo: ["mesh-arb", "collect"],
    },
    {
      id: "mesh-arb",
      label: "Neighbor Block Mover",
      short: "Block Mover",
      x: 2.0,
      y: 0.0,
      z: 0.1,
      w: 0.28,
      h: 2.85,
      d: 2.95,
      rows: 22,
      cols: 22,
      color: "#d7b986",
      pattern: "router",
      unit: "Mesh flow matrix",
      scale: 0.92,
      role: "Zero-coherence tile shuttle",
      body: "Moves whole 2D tile blocks across adjacent nodes using pre-allocated credits — zero coherence directory broadcasts.",
      noteId: "credit-flow",
      feedsFrom: ["mix", "l3-bank0", "l3-bank1"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "L2 Staging Dispatch",
      short: "L2 Out",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: "#5be9d6",
      pattern: "sram",
      unit: "L2 tile ready",
      scale: 0.74,
      role: "Egress to local L2 banks",
      body: "Hands verified tiles directly into local tile L2 scratchpad banks on exact cycle ticks.",
      noteId: "memory-roles",
      feedsFrom: ["l3-bank0", "l3-bank1", "mesh-arb"],
      sendsTo: [],
    },
  ],
  (stage) => [
    {
      id: "mix",
      label: "L2 Tile Ingress",
      short: "L2 In",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: stage.color,
      pattern: "sram",
      unit: "L2 tile bank",
      scale: 0.65,
      role: "Local tile entry",
      body: "Receives block-mover tiles and splits A (activation) and B (weight) feeds into separate tagless streamers.",
      noteId: "memory-roles",
      feedsFrom: [],
      sendsTo: ["stream-a", "stream-b"],
    },
    {
      id: "stream-a",
      label: "West Edge Activation Streamer",
      short: "L1 West A",
      x: -3.2,
      y: 1.4,
      z: 1.2,
      w: 0.28,
      h: 2.45,
      d: 2.65,
      rows: 22,
      cols: 22,
      color: "#5be9d6",
      pattern: "dma",
      unit: "Skewed A wavefront",
      scale: 0.58,
      role: "Triangular skew FIFO",
      body: "Applies hardware triangular skew delays so row i arrives at the systolic array exactly i cycles after row 0.",
      noteId: "checkerboard",
      feedsFrom: ["mix"],
      sendsTo: ["skew-sync", "collect"],
    },
    {
      id: "stream-b",
      label: "North Edge Weight Loader",
      short: "L1 North B",
      x: -3.2,
      y: -1.4,
      z: -1.2,
      w: 0.28,
      h: 2.45,
      d: 2.65,
      rows: 22,
      cols: 22,
      color: "#d7b986",
      pattern: "systolic",
      unit: "Preloaded W tile",
      scale: 0.44,
      role: "Stationary weight preload",
      body: "Preloads quantized INT8 or Posit<8,2> weights into PE shadow latches while the prior wave finishes draining.",
      noteId: "what-is-a-kpu",
      feedsFrom: ["mix"],
      sendsTo: ["skew-sync", "collect"],
    },
    {
      id: "skew-sync",
      label: "Credit Wavefront Synchronizer",
      short: "Wave Sync",
      x: 2.5,
      y: 0,
      z: 0,
      w: 0.26,
      h: 2.7,
      d: 2.8,
      rows: 20,
      cols: 20,
      color: "#6cb8ff",
      pattern: "router",
      unit: "Cycle-lock phase",
      scale: 0.88,
      role: "Zero-stall fire gate",
      body: "Locks West and North edge streams together; the moment both hold credits, the entire 64×64 array fires without a single instruction fetch.",
      noteId: "credit-flow",
      feedsFrom: ["stream-a", "stream-b"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "Array Edge Feed Bus",
      short: "Edge Feed",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.1,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: "#d7b986",
      pattern: "systolic",
      unit: "64-wide L1 bus",
      scale: 0.72,
      role: "Direct PE edge injection",
      body: "Drives 64 parallel operand lanes directly into the systolic array boundary registers every clock cycle.",
      noteId: "what-is-a-kpu",
      feedsFrom: ["stream-a", "stream-b", "skew-sync"],
      sendsTo: [],
    },
  ],
  () => [
    {
      id: "mix",
      label: "Credit & Operand Fire Gate",
      short: "Fire Gate",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.2,
      d: 2.8,
      rows: 16,
      cols: 16,
      color: "#5be9d6",
      pattern: "router",
      unit: "Operand valid mask",
      scale: 0.76,
      role: "Instructionless trigger",
      body: "Replaces the GPU warp scheduler with a tiny credit gate: as soon as A and B edge buffers are valid, MAC waves launch automatically.",
      noteId: "static-data-path",
      feedsFrom: [],
      sendsTo: ["pe-weights", "pe-array", "pe-acts"],
    },
    {
      id: "pe-weights",
      label: "Weight-Stationary Tile W0",
      short: "Weights W0",
      x: -4.2,
      y: 1.5,
      z: 1.3,
      w: 0.3,
      h: 2.65,
      d: 2.75,
      rows: 24,
      cols: 24,
      color: "#d7b986",
      pattern: "systolic",
      unit: "INT8 / Posit8 W",
      scale: 0.42,
      role: "Stationary PE weight matrix",
      body: "Each cell holds a signed weight stationary inside its PE latch for 64+ consecutive MACs, amortizing SRAM read energy by 64×.",
      noteId: "what-is-a-kpu",
      feedsFrom: ["mix"],
      sendsTo: ["pe-array"],
    },
    {
      id: "pe-acts",
      label: "Activation Wavefront A",
      short: "Act Wave",
      x: -4.2,
      y: -1.5,
      z: -1.3,
      w: 0.28,
      h: 2.45,
      d: 2.55,
      rows: 20,
      cols: 20,
      color: "#5be9d6",
      pattern: "dma",
      unit: "L1 feature stream",
      scale: 0.55,
      role: "East-moving operand wave",
      body: "Activations march East one PE per clock cycle through local neighbor wires — zero multi-ported register file traffic.",
      noteId: "checkerboard",
      feedsFrom: ["mix"],
      sendsTo: ["pe-array"],
    },
    {
      id: "pe-array",
      label: "64×64 Systolic PE Array",
      short: "64×64 PEs",
      x: 1.2,
      y: 0.1,
      z: 0.15,
      w: 0.34,
      h: 3.1,
      d: 3.15,
      rows: 24,
      cols: 24,
      color: "#f6ad55",
      pattern: "systolic",
      unit: "MAC partial sums",
      scale: 1.18,
      role: "4,096 spatial MAC engines",
      body: "Every cell computes acc += a × w at ~0.06 pJ per INT8 MAC and passes partial sums South to the Quire combiner.",
      noteId: "what-is-a-kpu",
      feedsFrom: ["mix", "pe-weights", "pe-acts"],
      sendsTo: ["quire-lane", "collect"],
    },
    {
      id: "quire-lane",
      label: "Fused Partial-Sum Combiner",
      short: "Combiner",
      x: 5.5,
      y: -0.9,
      z: -0.9,
      w: 0.26,
      h: 2.3,
      d: 2.45,
      rows: 20,
      cols: 20,
      color: "#ff8ca1",
      pattern: "quire",
      unit: "Accumulated C tile",
      scale: 0.94,
      role: "Exact column reduction",
      body: "Fuses vertical partial sums from all 64 PE columns into exact high-headroom accumulators before final requantization.",
      noteId: "combiner",
      feedsFrom: ["pe-array"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "Tile C Output Collector",
      short: "Tile Out",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.2,
      d: 2.8,
      rows: 16,
      cols: 16,
      color: "#d7b986",
      pattern: "sram",
      unit: "Completed C tile",
      scale: 0.82,
      role: "Stage egress to Posit/Quire",
      body: "Drains completed output tiles out of the array edge into the Quire / activation post-processor.",
      noteId: "combiner",
      feedsFrom: ["pe-array", "quire-lane"],
      sendsTo: [],
    },
  ],
  (stage) => [
    {
      id: "mix",
      label: "Partial-Sum Ingress",
      short: "Sum In",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.0,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: stage.color,
      pattern: "quire",
      unit: "Raw MAC sums",
      scale: 0.92,
      role: "Exact sum capture",
      body: "Captures full-width systolic products before any intermediate floating-point rounding can erase small updates.",
      noteId: "posits-now",
      feedsFrom: [],
      sendsTo: ["quire-reg", "posit-enc"],
    },
    {
      id: "quire-reg",
      label: "Quire Super-Accumulator",
      short: "Quire Bank",
      x: -3.0,
      y: 1.2,
      z: 1.0,
      w: 0.32,
      h: 2.75,
      d: 2.85,
      rows: 24,
      cols: 24,
      color: "#f6ad55",
      pattern: "quire",
      unit: "Exact fixed-pt bits",
      scale: 0.38,
      role: "Zero-cancellation register",
      body: "Accumulates huge +8192 terms and tiny +0.05 deltas in one exact fixed-point bitfield — zero catastrophic cancellation where FP16 collapses 100%.",
      noteId: "posits-now",
      feedsFrom: ["mix"],
      sendsTo: ["posit-enc", "collect"],
    },
    {
      id: "posit-enc",
      label: "Posit<8,2> Tapered Encoder",
      short: "Posit<8,2>",
      x: 2.8,
      y: -0.9,
      z: -0.8,
      w: 0.28,
      h: 2.55,
      d: 2.65,
      rows: 20,
      cols: 20,
      color: "#5be9d6",
      pattern: "systolic",
      unit: "Tapered regime bits",
      scale: 0.52,
      role: "Single-rounding requantizer",
      body: "Performs one single round at the very end of the dot product, placing maximum bit density near ±1 where activations live.",
      noteId: "posits-now",
      feedsFrom: ["mix", "quire-reg"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "Requantized Output Stream",
      short: "Quant Out",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.0,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: "#ff8ca1",
      pattern: "sram",
      unit: "Packed output byte",
      scale: 0.68,
      role: "Stage egress to writeback",
      body: "Delivers bit-exact, non-linearly activated output tiles either back to L2 for fused next layers or out to final writeback.",
      noteId: "combiner",
      feedsFrom: ["quire-reg", "posit-enc"],
      sendsTo: [],
    },
  ],
  (stage) => [
    {
      id: "mix",
      label: "Writeback Drain Ingress",
      short: "Drain In",
      x: -9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.0,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: stage.color,
      pattern: "sram",
      unit: "Draining tiles",
      scale: 0.72,
      role: "Egress queue entry",
      body: "Collects finished C tiles or actuator commands from the compute/Quire pipeline.",
      noteId: "run-writeback",
      feedsFrom: [],
      sendsTo: ["wb-coalesce", "wb-dma"],
    },
    {
      id: "wb-coalesce",
      label: "Tile Coalescer & Fusion Check",
      short: "Coalescer",
      x: -2.8,
      y: 1.15,
      z: 1.0,
      w: 0.28,
      h: 2.55,
      d: 2.7,
      rows: 22,
      cols: 22,
      color: "#ff8ca1",
      pattern: "dma",
      unit: "Burst coalescing",
      scale: 0.66,
      role: "Writeback tail shrinker",
      body: "Packs narrow tile drains into full LPDDR5 bursts or redirects fused layers straight back to L2 SRAM to avoid the 70% writeback tail.",
      noteId: "run-writeback",
      feedsFrom: ["mix"],
      sendsTo: ["wb-dma", "collect"],
    },
    {
      id: "wb-dma",
      label: "Output DMA / Actuator Port",
      short: "Output Port",
      x: 3.0,
      y: -0.95,
      z: -0.85,
      w: 0.28,
      h: 2.55,
      d: 2.7,
      rows: 20,
      cols: 20,
      color: "#4fd69a",
      pattern: "router",
      unit: "Committed output",
      scale: 0.78,
      role: "Deterministic output commit",
      body: "Commits final matrix tiles to DRAM or drives hard-deadline actuator timers (DShot ESC / CAN-FD / HUD display).",
      noteId: "deadline-work",
      feedsFrom: ["mix", "wb-coalesce"],
      sendsTo: ["collect"],
    },
    {
      id: "collect",
      label: "Completion Barrier",
      short: "Commit",
      x: 9.5,
      y: 0,
      z: 0,
      w: 0.22,
      h: 3.0,
      d: 2.7,
      rows: 16,
      cols: 16,
      color: "#d7b986",
      pattern: "router",
      unit: "Done handshake",
      scale: 0.85,
      role: "End-of-pipeline handshake",
      body: "Signals deterministic pipeline completion with exact cycle accounting.",
      noteId: "run-writeback",
      feedsFrom: ["wb-coalesce", "wb-dma"],
      sendsTo: [],
    },
  ],
];

export function buildSpecimenGraph(specId = "kpu-t256") {
  const spec = specimenById(specId);
  const count = spec.stages.length;
  const specHash = [...spec.id].reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
  const nodes = [];
  const cables = [];
  const dots = [];
  const labels = [];

  const inputNode = {
    id: "input",
    label: spec.inputLabel,
    x: -10.8,
    y: 0,
    z: 0,
    w: 0.16,
    h: 2.2,
    d: 2.0,
    rows: 12,
    cols: 12,
    color: "#4fd69a",
    opacity: 0.88,
    t: 0,
    weights: generateHardwareMatrix(12, 12, { seed: specHash + 3, pattern: "dma" }),
    explain: {
      eyebrow: spec.shortName,
      meta: "Pipeline Input",
      title: spec.inputLabel,
      body: `Entry stream feeding ${spec.name}. Operands enter directly into static hardware buffers without CPU cache thrashing.`,
      stat: spec.provenance,
      weights: 144,
    },
  };
  nodes.push(inputNode);

  const span = 16.4;
  const startX = -span / 2;
  const stepX = count > 1 ? span / (count - 1) : 0;

  const stageNodes = spec.stages.map((st, idx) => {
    const t = (idx + 0.5) / (count + 0.5);
    const x = startX + idx * stepX;
    const isCore = idx === 3 || st.short.includes("Core") || st.short.includes("PE") || st.short.includes("Array");
    const rows = isCore ? 24 : 20;
    const cols = isCore ? 24 : 20;
    const pattern =
      idx === 0
        ? "dma"
        : idx === 1
          ? "sram"
          : idx === 2
            ? "sram"
            : isCore
              ? "systolic"
              : idx === count - 1
                ? "router"
                : "quire";
    const node = {
      id: `layer-${idx + 1}`,
      layer: idx + 1,
      stage: st,
      label: st.name,
      x,
      y: 0,
      z: 0,
      w: isCore ? 0.34 : 0.25,
      h: isCore ? 3.55 : 3.05,
      d: isCore ? 3.4 : 2.95,
      rows,
      cols,
      color: st.color,
      opacity: 0.92,
      t,
      scale: isCore ? 1.0 : 0.72,
      unit: st.role,
      realCrop: spec.id === "kpu-t256",
      weights: generateHardwareMatrix(rows, cols, { seed: specHash + (idx + 1) * 97, pattern }),
      explain: {
        eyebrow: `Stage ${two(idx + 1)} / ${two(count)}`,
        meta: st.metric,
        title: st.name,
        body: st.summary,
        stat: `Tap to unfold internals · ${st.role}`,
        weights: rows * cols,
      },
    };
    nodes.push(node);
    return node;
  });

  const outputNode = {
    id: "output",
    label: spec.outputLabel,
    x: 10.8,
    y: 0,
    z: 0,
    w: 0.16,
    h: 2.2,
    d: 2.0,
    rows: 12,
    cols: 12,
    color: "#ff8ca1",
    opacity: 0.88,
    t: 1,
    weights: generateHardwareMatrix(12, 12, { seed: specHash + 991, pattern: "router" }),
    explain: {
      eyebrow: spec.shortName,
      meta: "Pipeline Output",
      title: spec.outputLabel,
      body: `Completed output exiting ${spec.name} at ${spec.latencyLabel}.`,
      stat: `${spec.powerW} W total envelope`,
      weights: 144,
    },
  };
  nodes.push(outputNode);

  const chain = [inputNode, ...stageNodes, outputNode];
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i];
    const b = chain[i + 1];
    const lanes = [
      { yOff: 0.72, zOff: 0.65, alpha: 0.34, speed: 0.25 },
      { yOff: 0.0, zOff: 0.0, alpha: 0.44, speed: 0.31 },
      { yOff: -0.72, zOff: -0.65, alpha: 0.34, speed: 0.22 },
      { yOff: 0.42, zOff: -0.58, alpha: 0.22, speed: 0.19 },
    ];
    lanes.forEach((ln, li) => {
      cables.push(
        makeCable(a, b, {
          ...ln,
          spark: true,
          phase: (i * 0.19 + li * 0.27) % 1,
        }),
      );
    });
  }

  if (stageNodes.length >= 4) {
    cables.push(
      makeCable(stageNodes[0], stageNodes[3], {
        yOff: -1.42,
        zOff: 1.15,
        alpha: 0.18,
        spark: true,
        speed: 0.14,
        phase: 0.42,
      }),
    );
    cables.push(
      makeCable(stageNodes[2], stageNodes[stageNodes.length - 1], {
        yOff: 1.42,
        zOff: -1.15,
        alpha: 0.18,
        spark: true,
        speed: 0.16,
        phase: 0.77,
      }),
    );
  }

  stageNodes.forEach((node) => {
    dots.push({
      owner: node,
      p: [node.x, node.y + node.h * 0.54, node.z],
      color: node.color,
      intensity: 0.7,
      radius: 4.5,
    });
  });

  labels.push(
    {
      id: "input",
      target: inputNode,
      title: "Input",
      token: "input",
      color: inputNode.color,
      side: 1,
      length: 34,
    },
    {
      id: "stack",
      target: stageNodes[Math.min(2, stageNodes.length - 1)],
      title: "Pipeline",
      subtitle: `× ${count}`,
      color: "#d7b986",
      side: 1,
      length: 38,
    },
    {
      id: "output",
      target: outputNode,
      title: "Output",
      token: "output",
      color: outputNode.color,
      side: 1,
      length: 34,
    },
  );
  stageNodes.forEach((node, idx) => {
    if (idx === 0 || idx === 3 || idx === stageNodes.length - 1) {
      labels.push({
        id: node.id,
        target: node,
        title: `S${two(idx + 1)} ${node.stage.short}`,
        color: node.color,
        side: -1,
        length: 30,
      });
    }
  });

  return {
    mode: "model",
    specId: spec.id,
    layerCount: count,
    hasCustomWeights: true,
    nodes,
    plates: nodes,
    cables,
    dots,
    labels,
  };
}

export function buildStageDetailGraph(specId = "kpu-t256", stageNum = 1) {
  const spec = specimenById(specId);
  const idx = Math.max(0, Math.min(spec.stages.length - 1, (stageNum || 1) - 1));
  const stage = spec.stages[idx];
  const specHash = [...spec.id].reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 19);
  const templateIdx = Math.min(STAGE_SUBPLATES.length - 1, idx);
  const rawPlates = STAGE_SUBPLATES[templateIdx](stage, spec, specHash + idx * 131);

  const nodes = rawPlates.map((p, pi) => {
    const weights = generateHardwareMatrix(p.rows, p.cols, {
      seed: specHash + (idx + 1) * 211 + (pi + 1) * 43,
      pattern: p.pattern,
    });
    return {
      ...p,
      layer: idx + 1,
      stageName: stage.name,
      specId: spec.id,
      opacity: 0.92,
      t: pi / Math.max(1, rawPlates.length - 1),
      realCrop: spec.id === "kpu-t256",
      weights,
      explain: {
        eyebrow: `Stage ${two(idx + 1)} · ${stage.short}`,
        meta: `${p.rows}×${p.cols} · ${p.unit}`,
        title: p.label,
        body: p.body,
        stat: `Tap to inspect weights & 3D Bars · ${p.role}`,
        weights: p.rows * p.cols,
      },
    };
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const cables = [];
  const dots = [];
  const labels = [];

  for (const src of nodes) {
    for (const targetId of src.sendsTo || []) {
      const dst = byId.get(targetId);
      if (!dst) continue;
      [-0.45, 0, 0.45].forEach((off, oi) => {
        cables.push(
          makeCable(src, dst, {
            yOff: off,
            zOff: off * 0.6,
            alpha: oi === 1 ? 0.56 : 0.34,
            spark: true,
            speed: 0.28 + oi * 0.06,
            phase: (oi * 0.31 + src.t * 0.7) % 1,
          }),
        );
      });
    }
    dots.push({
      owner: src,
      p: [src.x, src.y + src.h * 0.52, src.z],
      color: src.color,
      intensity: 0.75,
      radius: 4.0,
    });
    labels.push({
      id: src.id,
      target: src,
      title: src.short,
      color: src.color,
      side: src.y >= 0 ? 1 : -1,
      length: 28,
    });
  }

  return {
    mode: "layer",
    specId: spec.id,
    stageNum: idx + 1,
    hasCustomWeights: true,
    nodes,
    plates: nodes,
    cables,
    dots,
    labels,
  };
}

export function applyTraceSampleToGraph(graph, sample) {
  if (!graph || !sample) return;
  const groups = sample.groupStatus || {};
  const activityByStage = [
    (groups.dram?.working || 0) / 4,
    (groups.mesh?.working || 0) / 4,
    (groups.stream?.working || 0) / 4,
    (groups.compute?.working || 0) / 4,
    (groups.compute?.working || 0) / 4,
    (groups.dram?.working || 0) / 4,
  ];
  const tick = Math.floor((sample.tPs || 0) / 8000);
  for (const node of graph.plates || []) {
    const act = node.layer ? activityByStage[(node.layer - 1) % activityByStage.length] || 0 : 0.25;
    const total = (node.rows || 12) * (node.cols || 12);
    const activeSet = new Set();
    if (act > 0.01) {
      const litCount = Math.max(4, Math.round(total * act * 0.24));
      for (let i = 0; i < litCount; i++) {
        activeSet.add((tick * 13 + i * 19 + (node.layer || 1) * 7) % total);
      }
    }
    node.activeCells = activeSet;
  }
}
