// Pure analytical & mathematical models for KPU Atlas educational labs.
// Epistemic discipline: every model explicitly carries its provenance tag:
//   - [PUBLISHED LITERATURE MODEL]: Horowitz ISSCC 2014 energy hierarchy scaled cleanly
//   - [MATHEMATICAL STANDARD]: Exact IEEE 754 binary16 & Posit Standard (2022) + Quire
//   - [MEASURED BRANES WORKLOADS]: Direct empirical numbers from Branes edge pairs.csv
//   - [ANALYTICAL MODEL]: Transparent custom-ASIC battery/thermal/roofline equations

// ============================================================================
// 1. VON NEUMANN ENERGY WALL MODEL (Horowitz ISSCC 2014 scaled to 7nm edge)
// ============================================================================
export const ENERGY_MODEL_PROVENANCE = '[PUBLISHED LITERATURE MODEL]';

export function computeEnergyBreakdown({ precision = 'int8', reuseFactor = 32 }) {
  // Base pJ per operation estimates anchored to Horowitz 2014 45nm -> ~7nm scaling (~0.25x logic, ~0.5x DRAM)
  const macPjByPrecision = {
    int8: 0.06,
    posit8: 0.08,
    fp16: 0.28,
    posit16: 0.31,
    fp32: 0.95,
  };
  const bytesByPrecision = {
    int8: 1,
    posit8: 1,
    fp16: 2,
    posit16: 2,
    fp32: 4,
  };
  const mac = macPjByPrecision[precision] ?? 0.06;
  const elemBytes = bytesByPrecision[precision] ?? 1;
  const reuse = Math.max(1, Math.min(256, Number(reuseFactor) || 32));

  // Von Neumann (GPU/CPU style): instruction fetch/decode + register/cache tag lookup + off-chip DRAM misses
  const vnControl = 1.45; // Warp/issue scheduler + I-cache + scoreboard amortized per MAC
  const vnSram = 0.55 * elemBytes; // Multi-bank RF + L1/L2 tag checks
  const vnDramPerByte = 38.0; // LPDDR5 ~38 pJ/byte (vs ~640 pJ per 32-bit word @ 45nm)
  // Cache misses & non-stationary writes reduce effective reuse on general-purpose cores
  const vnEffectiveReuse = Math.max(1, reuse * 0.45);
  const vnDram = (vnDramPerByte * elemBytes * 3) / vnEffectiveReuse;
  const vnTotal = mac + vnControl + vnSram + vnDram;

  // KPU Spatial Dataflow: static schedule (zero per-op I-fetch), L3->L2->L1 explicit streaming
  const kpuControl = 0.04; // Static credit counters & block-mover state machines
  const kpuSram = 0.14 * elemBytes; // Tagless width-matched L2/L1 scratchpad
  const kpuDram = (vnDramPerByte * elemBytes * 3) / (reuse * 1.35); // Output-stationary reuse + no write-allocate thrash
  const kpuTotal = mac + kpuControl + kpuSram + kpuDram;

  return {
    provenance: ENERGY_MODEL_PROVENANCE,
    precision,
    reuse,
    vonNeumann: {
      mac: +mac.toFixed(3),
      control: +vnControl.toFixed(3),
      sram: +vnSram.toFixed(3),
      dram: +vnDram.toFixed(3),
      total: +vnTotal.toFixed(3),
      computeSharePct: Math.round((mac / vnTotal) * 1000) / 10,
    },
    kpu: {
      mac: +mac.toFixed(3),
      control: +kpuControl.toFixed(3),
      sram: +kpuSram.toFixed(3),
      dram: +kpuDram.toFixed(3),
      total: +kpuTotal.toFixed(3),
      computeSharePct: Math.round((mac / kpuTotal) * 1000) / 10,
    },
    savingsRatio: +(vnTotal / kpuTotal).toFixed(2),
  };
}

// ============================================================================
// 2. EXACT POSIT (2022 STANDARD) + IEEE FP16 + QUIRE ENGINE
// ============================================================================
export function decodePosit(rawBits, nbits = 8, es = 2) {
  const mask = (1 << nbits) - 1;
  const u = rawBits & mask;
  const signBit = (u >>> (nbits - 1)) & 1;

  if (u === 0) {
    return {
      bits: u,
      bitString: u.toString(2).padStart(nbits, '0'),
      fields: Array.from({ length: nbits }, (_, i) => ({
        bit: 0,
        kind: i === 0 ? 'sign' : 'regime',
      })),
      value: 0,
      isNaR: false,
      regimeK: 0,
      exponent: 0,
      fractionBits: 0,
    };
  }

  const nar = 1 << (nbits - 1);
  if (u === nar) {
    return {
      bits: u,
      bitString: u.toString(2).padStart(nbits, '0'),
      fields: Array.from({ length: nbits }, (_, i) => ({
        bit: i === 0 ? 1 : 0,
        kind: i === 0 ? 'sign' : 'regime',
      })),
      value: NaN,
      isNaR: true,
      regimeK: 0,
      exponent: 0,
      fractionBits: 0,
    };
  }

  // Two's complement magnitude for negative posits
  const mag = signBit ? ((-u) & mask) : u;
  const rawStr = u.toString(2).padStart(nbits, '0');
  const magStr = mag.toString(2).padStart(nbits, '0');

  // Parse regime run starting at bit index 1 (MSB=0 is sign)
  const firstRegBit = magStr[1];
  let idx = 1;
  while (idx < nbits && magStr[idx] === firstRegBit) {
    idx++;
  }
  const runLen = idx - 1;
  const regimeK = firstRegBit === '1' ? runLen - 1 : -runLen;
  // Consume terminating opposite bit if present
  const regEnd = idx < nbits ? idx + 1 : nbits;

  // Exponent bits (up to es)
  let expVal = 0;
  let expBitsRead = 0;
  let cur = regEnd;
  while (expBitsRead < es && cur < nbits) {
    expVal = (expVal << 1) | (magStr[cur] === '1' ? 1 : 0);
    expBitsRead++;
    cur++;
  }
  // If truncated before es bits, shift remaining left (standard posit padding with 0)
  if (expBitsRead < es) {
    expVal <<= es - expBitsRead;
  }

  // Fraction bits
  const fracStart = cur;
  const fracCount = Math.max(0, nbits - fracStart);
  let frac = 0;
  for (let i = fracStart; i < nbits; i++) {
    if (magStr[i] === '1') {
      frac += Math.pow(2, -(i - fracStart + 1));
    }
  }

  const useed = Math.pow(2, Math.pow(2, es));
  const scale = Math.pow(useed, regimeK) * Math.pow(2, expVal);
  const absVal = scale * (1 + frac);
  const value = signBit ? -absVal : absVal;

  // Classify displayed bits on raw bit string (sign + regime + exp + frac spans)
  const fields = [];
  for (let i = 0; i < nbits; i++) {
    let kind = 'frac';
    if (i === 0) kind = 'sign';
    else if (i < regEnd) kind = 'regime';
    else if (i < fracStart) kind = 'exp';
    fields.push({ bit: rawStr[i] === '1' ? 1 : 0, kind });
  }

  return {
    bits: u,
    bitString: rawStr,
    fields,
    value,
    isNaR: false,
    regimeK,
    exponent: expVal,
    fractionBits: fracCount,
  };
}

export function encodePosit(value, nbits = 8, es = 2) {
  if (!Number.isFinite(value)) {
    return decodePosit(1 << (nbits - 1), nbits, es);
  }
  if (value === 0) {
    return { ...decodePosit(0, nbits, es), input: 0, relError: 0 };
  }

  const neg = value < 0;
  const target = Math.abs(value);
  const maxPosCode = (1 << (nbits - 1)) - 1;

  // Fast binary search across positive monotone posit codes [1 .. maxPosCode]!
  // Posit codes are strictly monotonically increasing with unsigned integer order —
  // one of John Gustafson's signature properties (integer comparator = posit comparator).
  let lo = 1;
  let hi = maxPosCode;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const v = decodePosit(mid, nbits, es).value;
    if (v < target) lo = mid + 1;
    else hi = mid;
  }

  let bestCode = lo;
  if (lo > 1) {
    const vHi = decodePosit(lo, nbits, es).value;
    const vLo = decodePosit(lo - 1, nbits, es).value;
    const dHi = Math.abs(vHi - target);
    const dLo = Math.abs(target - vLo);
    if (dLo < dHi || (dLo === dHi && ((lo - 1) & 1) === 0)) {
      bestCode = lo - 1;
    }
  }

  const mask = (1 << nbits) - 1;
  const finalCode = neg ? ((-bestCode) & mask) : bestCode;
  const decoded = decodePosit(finalCode, nbits, es);
  const relError = Math.abs(decoded.value - value) / Math.abs(value);

  return {
    ...decoded,
    input: value,
    relError,
  };
}

export function encodeFP16(value) {
  if (!Number.isFinite(value)) {
    return { bits: 0x7e00, bitString: '0111111000000000', value: NaN, relError: NaN, fields: [] };
  }
  if (value === 0) {
    return {
      bits: 0,
      bitString: '0'.repeat(16),
      value: 0,
      relError: 0,
      fields: Array.from({ length: 16 }, (_, i) => ({
        bit: 0,
        kind: i === 0 ? 'sign' : i < 6 ? 'exp' : 'frac',
      })),
    };
  }
  const sign = value < 0 ? 1 : 0;
  const abs = Math.abs(value);
  let expBits = 0;
  let mantBits = 0;

  if (abs >= 65504) {
    expBits = 30;
    mantBits = 1023;
  } else if (abs < Math.pow(2, -14)) {
    // Subnormal
    expBits = 0;
    mantBits = Math.round(abs / Math.pow(2, -24));
    if (mantBits === 1024) {
      expBits = 1;
      mantBits = 0;
    }
  } else {
    const e = Math.floor(Math.log2(abs));
    const frac = abs / Math.pow(2, e) - 1;
    let m = Math.round(frac * 1024);
    let biased = e + 15;
    if (m === 1024) {
      m = 0;
      biased += 1;
    }
    if (biased >= 31) {
      expBits = 30;
      mantBits = 1023;
    } else {
      expBits = biased;
      mantBits = m;
    }
  }

  const bits = (sign << 15) | (expBits << 10) | mantBits;
  const bitString = bits.toString(2).padStart(16, '0');
  let decoded;
  if (expBits === 0) {
    decoded = (sign ? -1 : 1) * mantBits * Math.pow(2, -24);
  } else {
    decoded = (sign ? -1 : 1) * Math.pow(2, expBits - 15) * (1 + mantBits / 1024);
  }

  const fields = [];
  for (let i = 0; i < 16; i++) {
    fields.push({
      bit: bitString[i] === '1' ? 1 : 0,
      kind: i === 0 ? 'sign' : i < 6 ? 'exp' : 'frac',
    });
  }

  return {
    bits,
    bitString,
    value: decoded,
    input: value,
    relError: Math.abs(decoded - value) / Math.abs(value),
    fields,
  };
}

export function runQuireCancellationDemo({ largeMag = 8192, smallDelta = 0.05, steps = 40 } = {}) {
  // Simulates accumulating (+largeMag) + steps * smallDelta + (-largeMag),
  // analogous to Kalman / ESKF covariance updates where a large prior cancels against a measurement.
  const exactExpected = +(steps * smallDelta).toFixed(6);

  // FP16 sequential accumulation (rounds after every add)
  let fp16Acc = encodeFP16(largeMag).value;
  for (let i = 0; i < steps; i++) {
    fp16Acc = encodeFP16(fp16Acc + encodeFP16(smallDelta).value).value;
  }
  fp16Acc = encodeFP16(fp16Acc - encodeFP16(largeMag).value).value;

  // FP32 sequential accumulation (Math.fround)
  let fp32Acc = Math.fround(largeMag);
  const fSmall = Math.fround(smallDelta);
  for (let i = 0; i < steps; i++) {
    fp32Acc = Math.fround(fp32Acc + fSmall);
  }
  fp32Acc = Math.fround(fp32Acc - Math.fround(largeMag));

  // Posit<16,1> + exact Quire (fixed-point super-accumulator with zero intermediate rounding!)
  // Uses exact rational BigInt scaling at 2^-24 resolution to represent the hardware Quire faithfully.
  const SCALE = 1n << 24n;
  const pLarge = encodePosit(largeMag, 16, 1).value;
  const pSmall = encodePosit(smallDelta, 16, 1).value;
  let quire = BigInt(Math.round(pLarge * Number(SCALE)));
  const qSmall = BigInt(Math.round(pSmall * Number(SCALE)));
  for (let i = 0; i < steps; i++) {
    quire += qSmall;
  }
  quire -= BigInt(Math.round(pLarge * Number(SCALE)));
  const quireRaw = Number(quire) / Number(SCALE);
  const quirePosit = encodePosit(quireRaw, 16, 1).value;

  return {
    exactExpected,
    fp16Result: +fp16Acc.toFixed(6),
    fp16ErrorPct: Math.round((Math.abs(fp16Acc - exactExpected) / Math.max(1e-9, exactExpected)) * 1000) / 10,
    fp32Result: +fp32Acc.toFixed(6),
    fp32ErrorPct: Math.round((Math.abs(fp32Acc - exactExpected) / Math.max(1e-9, exactExpected)) * 1000) / 10,
    quireResult: +quirePosit.toFixed(6),
    quireErrorPct: Math.round((Math.abs(quirePosit - exactExpected) / Math.max(1e-9, exactExpected)) * 1000) / 10,
  };
}

// ============================================================================
// 3. CUSTOM-ASIC APPLICATIONS LAB (DRONE, VLA ROBOT, AR GLASSES, LEO SAT)
// ============================================================================
export const BRANES_MEASURED_EVIDENCE = {
  provenance: 'MEASURED BRANES WORKLOADS',
  platforms: ['Jetson Orin Nano 8GB (INA3221 rail)', 'Apple Mac Mini M2', 'Arduino Ventuno Q'],
  matchedFp32Pairs: 76,
  disagreements: 26,
  summary:
    'Across 76 matched FP32 embodied workloads with positive measured energy in Branes hardware benchmarks, 26 pairs (34%) disagree on whether the CPU host or shared GPU wins on median latency versus energy above idle — proving that general-purpose SoCs force an architectural compromise.',
  precisionFinding:
    'Branes mission capability audits show ISR ESKF & MSCKF state estimators fail in FP16/BF16 and require FP32 or exact-accumulation Posit+Quire paths, ruling out INT8-only NPUs.',
};

export const TRACE_SCORECARD_DATA = {
  provenance: 'KPU-SIM L-CA CALIBRATION',
  totalCompleted: 527,
  totalAttempts: 1980,
  shapes: 66,
  rows: [
    {
      split: 'Cubes (M = N = K)',
      choices: 21,
      t2Correct: '19 / 21 (90%)',
      ruleCorrect: '19 / 21 (90%)',
      note: 'Analytical L-T2 works when writeback stays proportional to compute.',
    },
    {
      split: 'Non-cubes (rectangular)',
      choices: 42,
      t2Correct: '18 / 42 (43%)',
      ruleCorrect: '24 / 42 (57%)',
      note: 'L-T2 misses mesh drain & DRAM writeback contention on tall/wide tiles.',
    },
    {
      split: 'Fresh held-out grid',
      choices: 43,
      t2Correct: '30 / 43 (70%)',
      ruleCorrect: '35 / 43 (81%)',
      note: 'Mean extra cycles vs oracle drops from 4.69% (L-T2) to 1.27% (Output rule).',
    },
  ],
};

export const APPS_CATALOG = {
  drone: {
    id: 'drone',
    name: 'Autonomous Drone',
    kicker: 'Battery-Constrained Custom ASIC · Flagship Mission',
    tagline:
      'Fabricate silicon tailored to the exact perception, state-estimation, and control stack flying on the airframe — cutting compute watts AND heatsink mass so every gram buys flight endurance.',
    whyKpu:
      'A drone carries a fixed software stack for its entire airframe life: stereo/VIO perception (INT8), ESKF/MSCKF state estimation (FP32 or Posit+Quire — fails in FP16!), and MPC flight control. General-purpose edge GPUs burn 8–15W plus a 60–110g fan/heatsink just to run dark silicon, forcing extra hover thrust on every flight.',
    presets: [
      { id: 'nano', label: 'Nano Swarm (8W / 6Wh)', batteryWh: 6, propulsionW: 8, visionFps: 30, eskfHz: 200, stackFit: 92 },
      { id: 'quad', label: 'Inspection Quad (55W / 55Wh)', batteryWh: 55, propulsionW: 55, visionFps: 60, eskfHz: 400, stackFit: 90 },
      { id: 'isr', label: 'Fixed-Wing ISR (35W / 120Wh)', batteryWh: 120, propulsionW: 35, visionFps: 60, eskfHz: 400, stackFit: 94 },
    ],
    sliders: [
      { key: 'batteryWh', label: 'Battery pack energy', unit: 'Wh', min: 4, max: 180, step: 2 },
      { key: 'propulsionW', label: 'Base airframe propulsion power', unit: 'W', min: 6, max: 120, step: 1 },
      { key: 'visionFps', label: 'Stereo + object detection rate', unit: 'Hz', min: 15, max: 120, step: 5 },
      { key: 'eskfHz', label: 'ESKF / VIO state estimator rate', unit: 'Hz', min: 100, max: 500, step: 50 },
      { key: 'stackFit', label: 'Stack-to-silicon specialization', unit: '%', min: 40, max: 100, step: 2 },
    ],
    stackStages: [
      { rate: '30–120 Hz', name: 'Stereo VIO & Detection', precision: 'INT8 64×64 KPU tiles', detail: 'Direct MIPI→L3 ingress; zero DRAM round-trips for intermediate feature maps.' },
      { rate: '200–500 Hz', name: 'ESKF / MSCKF Fusion', precision: 'Posit16 + Exact Quire', detail: 'Avoids FP16 covariance collapse while running deterministically with zero cache misses.' },
      { rate: '200–500 Hz', name: 'MPC Trajectory & Actuator', precision: 'Deterministic spatial pipe', detail: 'Bounded cycle count guarantees p99 latency stays far inside the 10–16 ms control window.' },
    ],
  },
  robot: {
    id: 'robot',
    name: 'Warehouse VLA Robot',
    kicker: 'Two-Phase System 2 + System 1 Spatial Partitioning',
    tagline:
      'Run a slow vision-language planner (10 Hz) and a fast torque/action decoder (50–100 Hz) simultaneously on physically partitioned KPU tiles with zero cache interference.',
    whyKpu:
      'In embodied VLA robots, a single shared GPU cache causes System 2 vision encoding bursts to spike System 1 action latency past the 10–20 ms joint-control deadline. A custom KPU pins System 1 to dedicated tiles with guaranteed credit bandwidth.',
    presets: [
      { id: 'manip', label: 'Mobile Manipulator (480Wh)', batteryWh: 480, propulsionW: 85, visionFps: 10, eskfHz: 100, stackFit: 88 },
      { id: 'humanoid', label: 'Humanoid Bipedal (900Wh)', batteryWh: 900, propulsionW: 210, visionFps: 15, eskfHz: 100, stackFit: 92 },
      { id: 'amr', label: 'AMR Pallet Picker (350Wh)', batteryWh: 350, propulsionW: 60, visionFps: 20, eskfHz: 50, stackFit: 85 },
    ],
    sliders: [
      { key: 'batteryWh', label: 'On-board battery pack', unit: 'Wh', min: 200, max: 1200, step: 25 },
      { key: 'propulsionW', label: 'Actuator + chassis base load', unit: 'W', min: 40, max: 300, step: 5 },
      { key: 'visionFps', label: 'System 2 VLA planner rate', unit: 'Hz', min: 5, max: 30, step: 1 },
      { key: 'eskfHz', label: 'System 1 action decoder rate', unit: 'Hz', min: 20, max: 200, step: 10 },
      { key: 'stackFit', label: 'Tile partition specialization', unit: '%', min: 40, max: 100, step: 2 },
    ],
    stackStages: [
      { rate: '5–20 Hz', name: 'System 2 · Vision-Language', precision: 'INT8 / MXFP8 tiles', detail: 'Scene grounding & task goals stream across upper mesh tiles without preempting control.' },
      { rate: '50–200 Hz', name: 'System 1 · Action Diffusion', precision: 'Posit16 dedicated tiles', detail: 'Physically isolated L3/compute slice locks p99 action decode under 8 ms.' },
      { rate: '500 Hz', name: 'Whole-Body Torque Safety', precision: 'Quire exact kinematics', detail: 'Deterministic contact reflexes immune to OS jitter or GPU kernel launch overhead.' },
    ],
  },
  ar: {
    id: 'ar',
    name: 'Spatial AR Glasses',
    kicker: 'Hard 1.5 W Temple Thermal Wall',
    tagline:
      'Stay permanently below the 1.5 W skin-temperature limit while running continuous 60 Hz 6-DoF SLAM, hand tracking, eye gaze, and neural audio.',
    whyKpu:
      'Wearable optics cannot carry a fan or a 300g battery. The bottleneck is temple heat dissipation (~1.5 W max) and DRAM ping-pong energy. Eliminating instruction fetch and keeping SLAM weights resident in tagless L3 SRAM makes all-day wear physically viable.',
    presets: [
      { id: 'ultralight', label: 'All-Day 45g Glasses (1.8Wh)', batteryWh: 1.8, propulsionW: 0.45, visionFps: 60, eskfHz: 250, stackFit: 95 },
      { id: 'industrial', label: 'Industrial Field HUD (3.6Wh)', batteryWh: 3.6, propulsionW: 0.65, visionFps: 90, eskfHz: 400, stackFit: 92 },
    ],
    sliders: [
      { key: 'batteryWh', label: 'Frame battery capacity', unit: 'Wh', min: 1.2, max: 6.0, step: 0.2 },
      { key: 'propulsionW', label: 'Micro-OLED + sensors base', unit: 'W', min: 0.3, max: 1.2, step: 0.05 },
      { key: 'visionFps', label: 'SLAM + hand tracking rate', unit: 'Hz', min: 30, max: 120, step: 10 },
      { key: 'eskfHz', label: 'IMU + gaze fusion rate', unit: 'Hz', min: 100, max: 500, step: 50 },
      { key: 'stackFit', label: 'Custom-ASIC weight residency', unit: '%', min: 40, max: 100, step: 2 },
    ],
    stackStages: [
      { rate: '60–120 Hz', name: 'Visual-Inertial SLAM', precision: 'INT8 + Posit16 pose', detail: 'Zero off-chip DRAM fetches during tracking; keeps motion-to-photon under 11 ms.' },
      { rate: '60 Hz', name: 'Hand & Eye Gaze Mesh', precision: 'INT8 fused pipeline', detail: 'Micro-tiles stay resident in L3 SRAM for continuous sub-150 mW tracking.' },
      { rate: 'Always-On', name: 'Beamformed Neural Audio', precision: 'Low-rate streaming tile', detail: 'Runs on a single quiet tile while vision arrays power-gate between frames.' },
    ],
  },
  satellite: {
    id: 'satellite',
    name: 'LEO Micro-Satellite',
    kicker: 'Orbital Solar Budget & Downlink Multiplier',
    tagline:
      'Filter clouds, detect maritime or wildfire events, and fuse star-tracker attitude on orbit inside a 6–14 W solar budget — transmitting insights instead of raw pixels.',
    whyKpu:
      'Downlink RF windows last only ~8 minutes per orbit. Sending raw hyperspectral frames wastes 80%+ of radio bandwidth on clouds. A custom KPU runs deterministic detection inside tight solar watts with no fragile DRAM bandwidth storms.',
    presets: [
      { id: 'cubesat3u', label: '3U CubeSat (6W payload / 40Wh)', batteryWh: 40, propulsionW: 3.5, visionFps: 10, eskfHz: 100, stackFit: 94 },
      { id: 'obs6u', label: '6U Earth-Obs (14W payload / 95Wh)', batteryWh: 95, propulsionW: 6.5, visionFps: 25, eskfHz: 200, stackFit: 92 },
    ],
    sliders: [
      { key: 'batteryWh', label: 'Eclipse battery reserve', unit: 'Wh', min: 20, max: 160, step: 5 },
      { key: 'propulsionW', label: 'Bus + ADCS + sensor base', unit: 'W', min: 2, max: 15, step: 0.5 },
      { key: 'visionFps', label: 'Hyperspectral tile rate', unit: 'Hz', min: 2, max: 40, step: 2 },
      { key: 'eskfHz', label: 'Star-tracker / ADCS rate', unit: 'Hz', min: 50, max: 300, step: 25 },
      { key: 'stackFit', label: 'Custom-ASIC filter residency', unit: '%', min: 40, max: 100, step: 2 },
    ],
    stackStages: [
      { rate: '5–30 Hz', name: 'Cloud & Anomaly Tiler', precision: 'INT8 spatial filter', detail: 'Discards cloudy frames on-chip, multiplying effective RF downlink yield by 8–12×.' },
      { rate: '100 Hz', name: 'Star-Tracker Attitude', precision: 'Posit16 + Quire', detail: 'Exact inner-product accumulation preserves sub-arcsecond pointing precision.' },
      { rate: 'Pass Window', name: 'Prioritized Chip Downlink', precision: 'Compressed event packets', detail: 'Sends structured coordinates and cropped ROIs during brief ground-station passes.' },
    ],
  },
};

export function simulateApplication(appId, params) {
  const spec = APPS_CATALOG[appId] || APPS_CATALOG.drone;
  const defaults = spec.presets[0];
  const batteryWh = Number(params?.batteryWh ?? defaults.batteryWh);
  const propulsionW = Number(params?.propulsionW ?? defaults.propulsionW);
  const visionFps = Number(params?.visionFps ?? defaults.visionFps);
  const eskfHz = Number(params?.eskfHz ?? defaults.eskfHz);
  const stackFit = Math.max(40, Math.min(100, Number(params?.stackFit ?? defaults.stackFit))) / 100;

  // Workload demand scaled transparently by app domain
  const domainScale = {
    drone: { visionGops: 14, eskfMops: 85, deadlineMs: 1000 / Math.max(15, visionFps), hoverMassPenaltyPerW: 0.28 },
    robot: { visionGops: 85, eskfMops: 240, deadlineMs: 1000 / Math.max(20, eskfHz), hoverMassPenaltyPerW: 0.02 },
    ar: { visionGops: 2.2, eskfMops: 22, deadlineMs: 1000 / Math.max(30, visionFps), hoverMassPenaltyPerW: 0.0 },
    satellite: { visionGops: 18, eskfMops: 35, deadlineMs: 1000 / Math.max(2, visionFps), hoverMassPenaltyPerW: 0.0 },
  }[spec.id];

  const totalGopsPerSec = domainScale.visionGops * visionFps + (domainScale.eskfMops * eskfHz) / 1000;

  // Analytical energy efficiency (GOPS/W) + idle/static floor + heatsink mass penalty (for drones)
  // Specialization reduces dark silicon & off-chip traffic smoothly.
  const kpuGopsPerW = (appId === 'ar' ? 1450 : 950) * (0.55 + 0.55 * stackFit);
  const kpuStaticW = appId === 'ar' ? 0.14 : appId === 'drone' ? 0.45 : appId === 'satellite' ? 0.65 : 2.8;
  const kpuComputeW = kpuStaticW + totalGopsPerSec / kpuGopsPerW;
  const kpuThermalPenaltyW = appId === 'drone' ? kpuComputeW * 0.05 : 0; // Passive spreader (~8g)

  const gpuGopsPerW = appId === 'ar' ? 220 : 195;
  const gpuStaticW = appId === 'ar' ? 1.35 : appId === 'drone' ? 4.8 : appId === 'satellite' ? 5.2 : 12.0;
  const gpuComputeW = gpuStaticW + totalGopsPerSec / gpuGopsPerW;
  // On a drone, a 90g heatsink + carrier board + fan forces extra propulsion thrust!
  const gpuThermalPenaltyW = appId === 'drone' ? Math.max(1.4, gpuComputeW * domainScale.hoverMassPenaltyPerW) : 0;

  const cpuGopsPerW = 38;
  const cpuStaticW = appId === 'ar' ? 0.85 : appId === 'drone' ? 2.4 : appId === 'satellite' ? 2.5 : 8.0;
  const cpuComputeW = Math.min(appId === 'ar' ? 4.5 : 42, cpuStaticW + totalGopsPerSec / cpuGopsPerW);
  const cpuThermalPenaltyW = appId === 'drone' ? cpuComputeW * 0.14 : 0;

  function buildPlatform(id, name, sub, computeW, penaltyW, p99Factor, utilPct, thermalLimitW) {
    const totalW = propulsionW + computeW + penaltyW;
    const runtimeHours = batteryWh / Math.max(0.1, totalW);
    const runtimeMin = runtimeHours * 60;
    const baseLatencyMs = (domainScale.visionGops / (id === 'kpu' ? 2400 : id === 'gpu' ? 1400 : 180)) * 1000;
    const p99LatencyMs = Math.max(0.8, baseLatencyMs * p99Factor);
    const meetsDeadline = p99LatencyMs <= domainScale.deadlineMs;
    const thermalOk = thermalLimitW ? computeW <= thermalLimitW : true;
    return {
      id,
      name,
      sub,
      computeW: +computeW.toFixed(2),
      penaltyW: +penaltyW.toFixed(2),
      propulsionW: +propulsionW.toFixed(2),
      totalW: +totalW.toFixed(2),
      runtimeMin: +runtimeMin.toFixed(1),
      runtimeHours: +runtimeHours.toFixed(2),
      p99LatencyMs: +p99LatencyMs.toFixed(1),
      deadlineMs: +domainScale.deadlineMs.toFixed(1),
      meetsDeadline,
      thermalOk,
      siliconUtilPct: Math.round(utilPct),
      computeSharePct: Math.round(((computeW + penaltyW) / totalW) * 100),
    };
  }

  const thermalLimitW = appId === 'ar' ? 1.5 : appId === 'satellite' ? 14.0 : null;
  const kpu = buildPlatform(
    'kpu',
    'Custom KPU ASIC',
    'Exact-stack spatial dataflow + Quire',
    kpuComputeW,
    kpuThermalPenaltyW,
    1.08, // Deterministic credit schedule -> tight p99
    52 + 34 * stackFit,
    thermalLimitW,
  );
  const gpu = buildPlatform(
    'gpu',
    'Edge GPU SoC',
    'Orin Nano / mobile GPU class',
    gpuComputeW,
    gpuThermalPenaltyW,
    2.45, // Kernel launch + DRAM/cache tail spikes
    26,
    thermalLimitW,
  );
  const cpu = buildPlatform(
    'cpu',
    'Embedded Mobile CPU',
    'ARM Cortex / general-purpose cores',
    cpuComputeW,
    cpuThermalPenaltyW,
    3.6,
    38,
    thermalLimitW,
  );

  const enduranceGainMin = +(kpu.runtimeMin - gpu.runtimeMin).toFixed(1);
  const enduranceGainPct = Math.round(((kpu.runtimeMin - gpu.runtimeMin) / Math.max(0.1, gpu.runtimeMin)) * 100);
  const powerSavedW = +(gpu.computeW + gpu.penaltyW - (kpu.computeW + kpu.penaltyW)).toFixed(2);

  // Roofline kernel points (Arithmetic Intensity Ops/Byte vs Achieved GOPS/s)
  const rooflinePoints = [
    {
      label: 'Vision Conv / Attention',
      aiKpu: +(48 * (0.7 + 0.4 * stackFit)).toFixed(1),
      gopsKpu: Math.min(2800, Math.round(domainScale.visionGops * visionFps * 1.4)),
      aiGpu: 14,
      gopsGpu: Math.min(1800, Math.round(domainScale.visionGops * visionFps * 1.1)),
    },
    {
      label: 'ESKF / State Update',
      aiKpu: 12.5,
      gopsKpu: Math.round((domainScale.eskfMops * eskfHz) / 1000 * 4.2),
      aiGpu: 1.8,
      gopsGpu: Math.round((domainScale.eskfMops * eskfHz) / 1000 * 1.6),
    },
    {
      label: 'Control / MPC',
      aiKpu: 8.2,
      gopsKpu: Math.round((domainScale.eskfMops * eskfHz) / 1000 * 2.5),
      aiGpu: 1.1,
      gopsGpu: Math.round((domainScale.eskfMops * eskfHz) / 1000 * 0.9),
    },
  ];

  return {
    provenance: 'ANALYTICAL MODEL',
    appId: spec.id,
    params: { batteryWh, propulsionW, visionFps, eskfHz, stackFit: Math.round(stackFit * 100) },
    totalGopsPerSec: Math.round(totalGopsPerSec),
    platforms: { kpu, gpu, cpu },
    enduranceGainMin,
    enduranceGainPct,
    powerSavedW,
    rooflinePoints,
    formulas: [
      `Workload demand = Vision (${domainScale.visionGops} GOPS × ${visionFps} Hz) + State/Control (${domainScale.eskfMops} MOPS × ${eskfHz} Hz) = ${Math.round(totalGopsPerSec)} GOPS/s.`,
      `Custom KPU power = ${kpuStaticW} W static + Demand / (${Math.round(kpuGopsPerW)} GOPS/W) = ${kpu.computeW} W (+ ${kpu.penaltyW} W thermal mass overhead).`,
      `Edge GPU power = ${gpuStaticW} W static + Demand / (${gpuGopsPerW} GOPS/W) = ${gpu.computeW} W (+ ${gpu.penaltyW} W heatsink/fan hover penalty).`,
      `Endurance = Battery (${batteryWh} Wh) / Total Power (Propulsion ${propulsionW} W + Compute + Thermal Penalty) × 60 min.`,
    ],
  };
}
