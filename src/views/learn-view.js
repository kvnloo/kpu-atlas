// Mode 2: Interactive First-Principles Curriculum ("Intuition before formulas")
// 5 self-contained interactive lessons teaching why KPUs work from silicon physics up to custom ASICs.

import {
  computeEnergyBreakdown,
  encodePosit,
  encodeFP16,
  runQuireCancellationDemo,
} from '../lib/physics-models.js';
import { sound } from '../lib/audio.js';

const LESSONS = [
  {
    id: 'von-neumann',
    num: '01',
    title: 'The Energy Wall',
    subtitle: 'Why moving data costs 100× more than math',
  },
  {
    id: 'credit-flow',
    num: '02',
    title: 'Credit-Based Dataflow',
    subtitle: 'No caches, no misses, no speculation',
  },
  {
    id: 'memory-roles',
    num: '03',
    title: 'Hold · Feed · Transform',
    subtitle: 'Static memory roles & the writeback tail',
  },
  {
    id: 'posits-quire',
    num: '04',
    title: 'Posits & Exact Quire',
    subtitle: 'Tapered precision without catastrophic cancellation',
  },
  {
    id: 'custom-asic',
    num: '05',
    title: 'Stack-to-Silicon ASICs',
    subtitle: 'Eliminating dark silicon for fixed missions',
  },
];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createLearnView(container, { onNavigate }) {
  let currentLesson = 'von-neumann';
  let mounted = false;

  // Lesson 1 state
  const energyState = { precision: 'int8', reuseFactor: 32 };

  // Lesson 2 state (live credit pipeline stepper)
  const pipeState = {
    cycle: 0,
    backpressure: false,
    autoTimer: null,
    // Occupancy out of capacity 4 at each stage: [DRAM, L3, L2, L1, Array]
    occ: [4, 2, 1, 1, 0],
    completedTiles: 0,
    lastEvent: 'Click Step 1 cycle to watch credits flow left while tiles flow right.',
  };

  // Lesson 3 state (real kpu-sim tiling tradeoffs)
  const tileState = { pair: 'p1' };

  // Lesson 4 state (live Posit & Quire lab)
  const positState = { value: 0.375, largeMag: 8192, smallDelta: 0.05, steps: 40 };

  // Lesson 5 state (silicon die allocator)
  const asicState = { specialization: 92 };

  function stopAutoPipe() {
    if (pipeState.autoTimer) {
      clearInterval(pipeState.autoTimer);
      pipeState.autoTimer = null;
    }
  }

  function stepCreditPipeline() {
    pipeState.cycle += 1;
    const cap = 4;
    const next = [...pipeState.occ];

    // Downstream array drains a tile unless backpressure is engaged
    if (!pipeState.backpressure && next[4] > 0) {
      next[4] -= 1;
      pipeState.completedTiles += 1;
    }

    // Pull downstream-to-upstream strictly when downstream has a free credit slot (occ < cap)
    let moved = 0;
    for (let i = 4; i >= 1; i--) {
      if (next[i] < cap && next[i - 1] > 0) {
        next[i] += 1;
        next[i - 1] -= 1;
        moved += 1;
      }
    }
    // Host/DRAM refills source queue if it has room
    if (next[0] < cap) next[0] = cap;

    pipeState.occ = next;
    if (pipeState.backpressure && next[4] === cap && next[3] === cap) {
      pipeState.lastEvent = `Cycle ${pipeState.cycle}: Backpressure propagated upstream — L2/L3 froze cleanly with zero dropped tiles or cache misses.`;
    } else if (pipeState.backpressure) {
      pipeState.lastEvent = `Cycle ${pipeState.cycle}: Array paused — downstream credits draining toward zero (${cap - next[3]} L1 credits left).`;
    } else {
      pipeState.lastEvent = `Cycle ${pipeState.cycle}: ${moved} credit-paced handoffs advanced; ${pipeState.completedTiles} tiles completed cleanly.`;
    }
  }

  function renderLesson1() {
    const res = computeEnergyBreakdown(energyState);
    const maxPj = Math.max(res.vonNeumann.total, res.kpu.total, 0.5);
    const pct = (v) => `${Math.max(1.5, (v / maxPj) * 100).toFixed(1)}%`;

    return `
      <div class="lesson-grid">
        <article class="lesson-prose">
          <h2>Moving one word from DRAM burns more energy than 100+ multiplies</h2>
          <p>
            Modern silicon is no longer limited by how many multiply-accumulate (MAC) gates fit on a die — it is limited by the energy spent fetching instructions and shuffling operands across off-chip memory.
          </p>
          <div class="aha-callout">
            <strong>ONE AHA</strong>
            <p>
              In a Von Neumann processor (CPU or GPU), the ALU is the cheapest part of the chip. Instruction fetch, warp scheduling, cache tag checks, and DRAM round-trips swallow 85–97% of the joules.
            </p>
          </div>
          <h3>How a KPU flips the ratio</h3>
          <p>
            A Knowledge Processing Unit replaces instruction streams and hardware caches with a <strong>static spatial schedule</strong>. Operands stream directly from tagless L3 → width-matched L2 → L1 → systolic arrays, maximizing data reuse on-chip before touching external memory.
          </p>
          <button type="button" class="part-jump" data-jump="knowledge/movement-first">Read note: Movement First →</button>
        </article>

        <div class="widget-card">
          <div class="widget-header">
            <h3>Interactive Energy Budget Explorer</h3>
            <span class="badge badge--model">${res.provenance}</span>
          </div>

          <div class="preset-row" role="group" aria-label="Arithmetic precision">
            ${[
              ['int8', 'INT8'],
              ['posit8', 'Posit8'],
              ['fp16', 'FP16'],
              ['posit16', 'Posit16'],
              ['fp32', 'FP32'],
            ]
              .map(
                ([k, lbl]) =>
                  `<button type="button" class="preset-chip" data-energy-prec="${k}" aria-pressed="${energyState.precision === k}">${lbl}</button>`,
              )
              .join('')}
          </div>

          <div class="control-row">
            <div class="slider-field">
              <label for="sl-reuse">
                <span>On-chip tile reuse factor (MACs per loaded element)</span>
                <output id="out-reuse">${energyState.reuseFactor}×</output>
              </label>
              <input id="sl-reuse" type="range" min="4" max="128" step="4" value="${energyState.reuseFactor}">
            </div>
          </div>

          <div class="kpi-strip">
            <div class="kpi-box">
              <div class="kpi-label">KPU energy advantage</div>
              <div class="kpi-val" style="color:var(--teal)">${res.savingsRatio}×</div>
              <div class="kpi-sub">fewer pJ per MAC</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Von Neumann total</div>
              <div class="kpi-val">${res.vonNeumann.total} pJ</div>
              <div class="kpi-sub">Only ${res.vonNeumann.computeSharePct}% is math</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">KPU spatial total</div>
              <div class="kpi-val" style="color:var(--gold)">${res.kpu.total} pJ</div>
              <div class="kpi-sub">${res.kpu.computeSharePct}% goes to math</div>
            </div>
          </div>

          <div class="bar-group">
            <div class="bar-row">
              <div class="bar-row-head"><span>Von Neumann (CPU/GPU)</span><code class="mono">${res.vonNeumann.total} pJ / MAC</code></div>
              <div class="bar-track">
                <div class="bar-seg" style="width:${pct(res.vonNeumann.mac)};background:var(--gold)" title="MAC"></div>
                <div class="bar-seg" style="width:${pct(res.vonNeumann.control)};background:var(--rose)" title="Control & I-fetch"></div>
                <div class="bar-seg" style="width:${pct(res.vonNeumann.sram)};background:var(--sky)" title="Cache/SRAM"></div>
                <div class="bar-seg" style="width:${pct(res.vonNeumann.dram)};background:var(--coral)" title="DRAM"></div>
              </div>
            </div>

            <div class="bar-row">
              <div class="bar-row-head"><span>KPU Spatial Dataflow</span><code class="mono">${res.kpu.total} pJ / MAC</code></div>
              <div class="bar-track">
                <div class="bar-seg" style="width:${pct(res.kpu.mac)};background:var(--gold)" title="MAC"></div>
                <div class="bar-seg" style="width:${pct(res.kpu.control)};background:var(--rose)" title="Credit control"></div>
                <div class="bar-seg" style="width:${pct(res.kpu.sram)};background:var(--sky)" title="Tagless L1/L2/L3"></div>
                <div class="bar-seg" style="width:${pct(res.kpu.dram)};background:var(--coral)" title="DRAM"></div>
              </div>
            </div>
          </div>

          <div class="legend-row">
            <span class="legend-dot"><i style="background:var(--gold)"></i>MAC compute</span>
            <span class="legend-dot"><i style="background:var(--rose)"></i>Control / I-fetch</span>
            <span class="legend-dot"><i style="background:var(--sky)"></i>On-chip SRAM</span>
            <span class="legend-dot"><i style="background:var(--coral)"></i>Off-chip DRAM</span>
          </div>
          <p style="font-size:12.5px;color:var(--mute);margin:0">
            Anchored to Horowitz (ISSCC 2014) memory-vs-arithmetic energy hierarchy scaled to modern 7nm edge silicon.
          </p>
        </div>
      </div>
    `;
  }

  function renderLesson2() {
    const names = ['DRAM DMA', 'L3 Tile', 'L2 Bank', 'L1 Stream', '64×64 Array'];
    const roles = ['Source', 'Hold', 'Feed', 'Transform', 'Multiply'];
    const cap = 4;

    return `
      <div class="lesson-grid">
        <article class="lesson-prose">
          <h2>Credits flow upstream; data tiles flow downstream</h2>
          <p>
            General-purpose processors guess what data they will need next with caches and prefetchers. When a guess misses, pipelines stall unpredictably and tail latency spikes.
          </p>
          <div class="aha-callout">
            <strong>ONE AHA</strong>
            <p>
              A KPU has zero hardware caches and zero cache misses. Every buffer grants explicit <strong>credits</strong> upstream. A producer sends a tile only when it holds a credit — making backpressure exact, local, and deterministic.
            </p>
          </div>
          <h3>Why real-time drones and robots care</h3>
          <p>
            When a drone flight controller or robot torque loop runs on a credit-paced fabric, every cycle is accounted for at compile time. There are no surprise L2 eviction storms from another thread.
          </p>
          <button type="button" class="part-jump" data-jump="knowledge/credit-flow">Read note: Credit Flow →</button>
        </article>

        <div class="widget-card">
          <div class="widget-header">
            <h3>Live Credit-Flow Pipeline Stepper</h3>
            <span class="badge badge--sim">INTERACTIVE MECHANISM</span>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
            <button type="button" class="btn-primary" id="pipe-step">Step 1 cycle</button>
            <button type="button" class="btn-ghost" id="pipe-auto" aria-pressed="${pipeState.autoTimer ? 'true' : 'false'}">${pipeState.autoTimer ? 'Pause auto' : 'Auto-run'}</button>
            <button type="button" class="btn-ghost" id="pipe-bp" aria-pressed="${pipeState.backpressure ? 'true' : 'false'}">
              ${pipeState.backpressure ? 'Release backpressure' : 'Inject downstream stall'}
            </button>
            <button type="button" class="btn-ghost" id="pipe-reset">Reset</button>
          </div>

          <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:12px;color:var(--mute);margin-bottom:4px">
            <span>← Credits (free slots) flow left</span>
            <span>Data tiles flow right →</span>
          </div>

          <div class="pipe-diagram">
            ${names
              .map((name, i) => {
                const occ = pipeState.occ[i];
                const credits = cap - occ;
                const isStalled = pipeState.backpressure && occ === cap;
                const isActive = !isStalled && occ > 0;
                return `
                  <div class="pipe-node ${isStalled ? 'is-stalled' : isActive ? 'is-active' : ''}">
                    <strong>${name}</strong>
                    <div class="pipe-meta">${roles[i]}</div>
                    <div class="pipe-slots" aria-label="${occ} of ${cap} slots full">
                      ${Array.from({ length: cap }, (_, s) => `<span class="pipe-slot ${s < occ ? 'is-full' : ''}"></span>`).join('')}
                    </div>
                    <div class="pipe-meta" style="color:${credits === 0 ? 'var(--coral)' : 'var(--teal)'}">
                      ${credits} cr free
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="kpi-strip">
            <div class="kpi-box">
              <div class="kpi-label">Cycle</div>
              <div class="kpi-val">${pipeState.cycle}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Completed tiles</div>
              <div class="kpi-val" style="color:var(--gold)">${pipeState.completedTiles}</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Dropped / missed</div>
              <div class="kpi-val" style="color:var(--mint)">0</div>
            </div>
          </div>

          <p style="font-size:13.5px;color:var(--ink-2);margin:0">${esc(pipeState.lastEvent)}</p>
        </div>
      </div>
    `;
  }

  function renderLesson3() {
    const pairs = {
      p1: {
        title: '128×128×192 on 2×2 mesh (tile 32 vs tile 64)',
        a: { label: 'Tile 32×32', streamNs: 4900, totalNs: 6111, t2: 9107, note: 'Smaller tiles cause 4× more DMA + drain events.' },
        b: { label: 'Tile 64×64 (Winner)', streamNs: 1351, totalNs: 3841, t2: 9392, note: 'Matches the 64×64 array width — 1.59× faster despite worse L-T2 score!' },
        takeaway: 'Notice how L-T2 (9,107 vs 9,392) picked the SLOWER schedule! Cycle-accurate simulation catches the DRAM writeback tail.',
      },
      p2: {
        title: '112×112×112 on 4×4 mesh (tile 28 vs tile 32)',
        a: { label: 'Tile 28×28', streamNs: 703, totalNs: 2262, t2: 3414, note: 'Compute streaming finishes 56 ns EARLIER (703 ns), yet writeback drags out total runtime.' },
        b: { label: 'Tile 32×32 (Winner)', streamNs: 759, totalNs: 2118, t2: 3887, note: 'Slightly later compute finish (759 ns), but drains 144 ns sooner overall!' },
        takeaway: 'Peak array utilization alone misleads you: the winner is decided by the mesh drain and off-chip writeback tail.',
      },
    };
    const cur = pairs[tileState.pair];
    const maxNs = Math.max(cur.a.totalNs, cur.b.totalNs);

    return `
      <div class="lesson-grid">
        <article class="lesson-prose">
          <h2>Every memory tier has one physical job</h2>
          <p>
            In a KPU, L3, L2, and L1 are not generic smaller-and-faster copies of the same cache. Each level exists for one physical transformation along the static data path:
          </p>
          <table class="contrast-table">
            <thead><tr><th>Tier</th><th>Job</th><th>Physical invariant</th></tr></thead>
            <tbody>
              <tr><td><strong>L3</strong></td><td>Hold</td><td>Reuse &amp; double-buffer tiles; neighbor-only block moves</td></tr>
              <tr><td><strong>L2</strong></td><td>Feed</td><td>Exact array row width (64 elems) — zero transform on read</td></tr>
              <tr><td><strong>L1</strong></td><td>Transform</td><td>Convert flat vectors into skew-aligned systolic streams</td></tr>
            </tbody>
          </table>
          <div class="aha-callout">
            <strong>ONE AHA</strong>
            <p>
              Matching tile geometry to the physical 64×64 array and minimizing DRAM writeback beats chasing peak theoretical TOPS.
            </p>
          </div>
          <button type="button" class="part-jump" data-jump="traces/0">Open live side-by-side trace player →</button>
        </article>

        <div class="widget-card">
          <div class="widget-header">
            <h3>Real kpu-sim Compute vs Writeback Split</h3>
            <span class="badge badge--sim">KPU-SIM L-CA TRACE</span>
          </div>

          <div class="preset-row">
            <button type="button" class="preset-chip" data-tile-pair="p1" aria-pressed="${tileState.pair === 'p1'}">2×2 · 128×128×192 (t32 vs t64)</button>
            <button type="button" class="preset-chip" data-tile-pair="p2" aria-pressed="${tileState.pair === 'p2'}">4×4 · 112×112×112 (t28 vs t32)</button>
          </div>

          <p style="font-size:13.5px;color:var(--ink-2);margin:0 0 12px">${esc(cur.title)}</p>

          <div class="bar-group">
            ${[cur.a, cur.b]
              .map((run) => {
                const compPct = (run.streamNs / maxNs) * 100;
                const tailPct = ((run.totalNs - run.streamNs) / maxNs) * 100;
                return `
                  <div class="bar-row">
                    <div class="bar-row-head">
                      <strong>${esc(run.label)}</strong>
                      <code class="mono">${run.totalNs.toLocaleString()} ns total (L-T2 est: ${run.t2.toLocaleString()})</code>
                    </div>
                    <div class="bar-track" style="height:20px">
                      <div class="bar-seg" style="width:${compPct.toFixed(1)}%;background:var(--gold)" title="Compute + stream"></div>
                      <div class="bar-seg" style="width:${tailPct.toFixed(1)}%;background:var(--sky)" title="Mesh drain + DRAM writeback"></div>
                    </div>
                    <div style="font-size:12.5px;color:var(--mute)">${esc(run.note)}</div>
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="legend-row">
            <span class="legend-dot"><i style="background:var(--gold)"></i>Streaming &amp; array compute</span>
            <span class="legend-dot"><i style="background:var(--sky)"></i>Mesh drain &amp; DRAM writeback tail</span>
          </div>

          <div class="aha-callout" style="margin-bottom:0">
            <strong>EMPIRICAL RESULT</strong>
            <p>${esc(cur.takeaway)}</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderLesson4() {
    const p8 = encodePosit(positState.value, 8, 2);
    const p16 = encodePosit(positState.value, 16, 1);
    const f16 = encodeFP16(positState.value);
    const quire = runQuireCancellationDemo({
      largeMag: positState.largeMag,
      smallDelta: positState.smallDelta,
      steps: positState.steps,
    });

    const renderBits = (fields) =>
      `<div class="bit-strip">${fields
        .map((f) => `<span class="bit-cell b-${f.kind}">${f.bit}</span>`)
        .join('')}</div>`;

    return `
      <div class="lesson-grid">
        <article class="lesson-prose">
          <h2>Tapered precision + exact accumulation in one hardware path</h2>
          <p>
            IEEE floating point gives every magnitude the same fixed number of exponent bits, wasting bit patterns on NaNs and rare extremes while losing accuracy right around ±1 where neural weights and physical state vectors concentrate.
          </p>
          <div class="aha-callout">
            <strong>ONE AHA · WHY DRONE ESKF FAILS IN FP16</strong>
            <p>
              Branes's mission audits found that drone ESKF and MSCKF state estimators <strong>fail in FP16/BF16</strong> due to rounding drift during matrix covariance updates. A <strong>Posit + Quire</strong> path accumulates dot products into a wide exact fixed-point super-accumulator and rounds only once at the end!
            </p>
          </div>
          <h3>How Posit bits adapt automatically</h3>
          <p>
            A variable-length <strong>regime</strong> run shrinks near 1.0, handing extra bits to the fraction where you need precision most — and expands gracefully for very large or tiny numbers with zero subnormal traps.
          </p>
          <button type="button" class="part-jump" data-jump="knowledge/posits-now">Read note: Posits &amp; Quire →</button>
        </article>

        <div class="widget-card">
          <div class="widget-header">
            <h3>Live Bit-Level Posit + Quire Lab</h3>
            <span class="badge badge--measured">MATHEMATICAL STANDARD</span>
          </div>

          <div class="preset-row">
            ${[0.001, 0.375, 1.0, 3.14159, -42.5, 1024]
              .map(
                (v) =>
                  `<button type="button" class="preset-chip" data-posit-val="${v}" aria-pressed="${positState.value === v}">${v}</button>`,
              )
              .join('')}
          </div>

          <div class="slider-field" style="margin-bottom:12px">
            <label for="in-posit-num">
              <span>Inspect any real number</span>
              <input id="in-posit-num" type="number" step="any" value="${positState.value}" style="width:120px;padding:4px 8px;border-radius:8px;border:1px solid var(--line-strong);background:var(--bg);font-family:var(--font-mono);font-size:13px">
            </label>
          </div>

          <div class="legend-row">
            <span class="legend-dot"><i style="background:var(--rose)"></i>Sign</span>
            <span class="legend-dot"><i style="background:var(--gold)"></i>Regime (variable!)</span>
            <span class="legend-dot"><i style="background:var(--sky)"></i>Exponent</span>
            <span class="legend-dot"><i style="background:var(--teal)"></i>Fraction</span>
          </div>

          <div style="font-size:12.5px;color:var(--ink-2)">
            <strong>Posit&lt;8,2&gt;</strong> → <code class="mono">${p8.value.toPrecision(5)}</code>
            (rel err <code class="mono">${(p8.relError * 100).toFixed(2)}%</code>, k=${p8.regimeK}, ${p8.fractionBits} frac bits)
          </div>
          ${renderBits(p8.fields)}

          <div style="font-size:12.5px;color:var(--ink-2)">
            <strong>Posit&lt;16,1&gt;</strong> → <code class="mono">${p16.value.toPrecision(6)}</code>
            (rel err <code class="mono">${(p16.relError * 100).toFixed(4)}%</code>, ${p16.fractionBits} frac bits)
          </div>
          ${renderBits(p16.fields)}

          <div style="font-size:12.5px;color:var(--ink-2)">
            <strong>IEEE FP16</strong> → <code class="mono">${f16.value.toPrecision(6)}</code>
            (rel err <code class="mono">${(f16.relError * 100).toFixed(4)}%</code>, fixed 10 frac bits)
          </div>
          ${renderBits(f16.fields)}

          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
            <div style="font-size:13.5px;font-weight:700;margin-bottom:6px">
              Catastrophic Cancellation Demo: <code>(+${positState.largeMag}) + ${positState.steps}×${positState.smallDelta} − ${positState.largeMag}</code>
            </div>
            <p style="font-size:12.5px;color:var(--mute);margin:0 0 10px">
              True sum = <strong style="color:var(--ink)">${quire.exactExpected}</strong>. Watch sequential FP16 rounding wipe out small IMU/sensor updates while an exact Quire preserves them completely:
            </p>
            <div class="kpi-strip" style="margin:0">
              <div class="kpi-box">
                <div class="kpi-label">IEEE FP16</div>
                <div class="kpi-val" style="color:var(--coral)">${quire.fp16Result}</div>
                <div class="kpi-sub">${quire.fp16ErrorPct}% error!</div>
              </div>
              <div class="kpi-box">
                <div class="kpi-label">IEEE FP32</div>
                <div class="kpi-val">${quire.fp32Result}</div>
                <div class="kpi-sub">${quire.fp32ErrorPct}% error</div>
              </div>
              <div class="kpi-box" style="border-color:var(--line-active)">
                <div class="kpi-label">Posit16 + Quire</div>
                <div class="kpi-val" style="color:var(--teal)">${quire.quireResult}</div>
                <div class="kpi-sub">${quire.quireErrorPct}% error</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderLesson5() {
    const spec = asicState.specialization;
    const kpuActiveArea = Math.round(48 + (spec - 40) * 0.65);
    const kpuSramArea = Math.round(34 - (spec - 40) * 0.12);
    const kpuControlArea = Math.max(6, 100 - kpuActiveArea - kpuSramArea);

    return `
      <div class="lesson-grid">
        <article class="lesson-prose">
          <h2>Compile the exact mission stack straight to silicon</h2>
          <p>
            A smartphone or datacenter GPU must stay general enough to run thousands of unknown shaders, databases, and branches. That generality costs real silicon area: giant tag RAMs, branch predictors, warp schedulers, and unused precision lanes.
          </p>
          <div class="aha-callout">
            <strong>ONE AHA · BATTERY-CONSTRAINED EDGE</strong>
            <p>
              An autonomous drone, warehouse robot, or AR headset flies the <strong>exact same perception + state + control stack</strong> for its entire lifetime. Fabricating a custom KPU ASIC shaped to that exact graph cuts both compute watts and heatsink mass.
            </p>
          </div>
          <h3>Mixed precision without dark silicon</h3>
          <p>
            Instead of forcing INT8 vision and FP32 state estimation onto one compromised general-purpose core, a custom KPU partitions right-sized 64×64 INT8 vision tiles right beside deterministic Posit16+Quire state-estimation tiles — connected directly to camera/IMU ingress.
          </p>
          <button type="button" class="btn-primary" data-jump="apps/drone" style="margin-top:8px">Launch Drone Custom-ASIC Simulator →</button>
        </article>

        <div class="widget-card">
          <div class="widget-header">
            <h3>Silicon Die Area &amp; Power Allocation</h3>
            <span class="badge badge--model">CONCEPTUAL ARCHITECTURE MODEL</span>
          </div>

          <div class="slider-field" style="margin-bottom:16px">
            <label for="sl-spec">
              <span>Stack-to-silicon specialization (how fixed is the mission graph?)</span>
              <output>${spec}%</output>
            </label>
            <input id="sl-spec" type="range" min="40" max="100" step="2" value="${spec}">
          </div>

          <div class="bar-group">
            <div class="bar-row">
              <div class="bar-row-head"><span>General-Purpose Edge GPU SoC</span><code class="mono">~28% active mission math</code></div>
              <div class="bar-track" style="height:22px">
                <div class="bar-seg" style="width:28%;background:var(--gold)" title="Useful compute"></div>
                <div class="bar-seg" style="width:24%;background:var(--sky)" title="Caches & tags"></div>
                <div class="bar-seg" style="width:22%;background:var(--rose)" title="Schedulers & I-fetch"></div>
                <div class="bar-seg" style="width:26%;background:#39465c" title="Dark / unused generality"></div>
              </div>
            </div>

            <div class="bar-row">
              <div class="bar-row-head"><span>Custom-Stack KPU ASIC</span><code class="mono" style="color:var(--teal)">${kpuActiveArea}% active compute + Quire</code></div>
              <div class="bar-track" style="height:22px">
                <div class="bar-seg" style="width:${kpuActiveArea}%;background:var(--teal)" title="Right-sized INT8 + Quire arrays"></div>
                <div class="bar-seg" style="width:${kpuSramArea}%;background:var(--sky)" title="Tagless L1/L2/L3"></div>
                <div class="bar-seg" style="width:${kpuControlArea}%;background:var(--gold)" title="Credit & DMA engines"></div>
              </div>
            </div>
          </div>

          <div class="legend-row">
            <span class="legend-dot"><i style="background:var(--teal)"></i>Custom compute + Quire</span>
            <span class="legend-dot"><i style="background:var(--gold)"></i>General ALU / credits</span>
            <span class="legend-dot"><i style="background:var(--sky)"></i>SRAM / caches</span>
            <span class="legend-dot"><i style="background:var(--rose)"></i>Control / schedulers</span>
            <span class="legend-dot"><i style="background:#39465c"></i>Dark silicon</span>
          </div>

          <div class="kpi-strip">
            <div class="kpi-box">
              <div class="kpi-label">Active mission silicon</div>
              <div class="kpi-val" style="color:var(--teal)">${kpuActiveArea}%</div>
              <div class="kpi-sub">vs ~28% on general GPU</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Control / tag tax</div>
              <div class="kpi-val" style="color:var(--gold)">${kpuControlArea}%</div>
              <div class="kpi-sub">vs ~46% cache+scheduler</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const lessonHtml =
      currentLesson === 'von-neumann'
        ? renderLesson1()
        : currentLesson === 'credit-flow'
          ? renderLesson2()
          : currentLesson === 'memory-roles'
            ? renderLesson3()
            : currentLesson === 'posits-quire'
              ? renderLesson4()
              : renderLesson5();

    container.innerHTML = `
      <header class="page-hero">
        <div>
          <p class="kicker">FIRST-PRINCIPLES CURRICULUM</p>
          <h1>How a Knowledge Processing Unit works</h1>
          <p class="lead">
            Five hands-on lessons built from real cycle-accurate simulation traces and silicon physics — intuition first, live sliders and bit-level widgets beside every concept.
          </p>
        </div>
        <span class="badge badge--sim">5 INTERACTIVE LESSONS</span>
      </header>

      <div class="pill-tabs" role="tablist" aria-label="Curriculum lessons">
        ${LESSONS.map(
          (l) => `
          <button type="button" class="pill-tab ${l.id === currentLesson ? 'is-active' : ''}" data-lesson="${l.id}" aria-pressed="${l.id === currentLesson}">
            <span class="tab-num">${l.num}</span>
            <span>${esc(l.title)}</span>
          </button>
        `,
        ).join('')}
      </div>

      <div id="lesson-body">${lessonHtml}</div>
    `;

    wireLessonEvents();
  }

  function wireLessonEvents() {
    container.querySelectorAll('button[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopAutoPipe();
        currentLesson = btn.dataset.lesson;
        sound.switchMode();
        onNavigate('learn', currentLesson);
        render();
      });
    });

    container.querySelectorAll('button[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopAutoPipe();
        const [mode, sub] = btn.dataset.jump.split('/');
        sound.switchMode();
        onNavigate(mode, sub || '');
      });
    });

    // Lesson 1 handlers
    container.querySelectorAll('button[data-energy-prec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        energyState.precision = btn.dataset.energyPrec;
        sound.tick();
        render();
      });
    });
    const slReuse = container.querySelector('#sl-reuse');
    if (slReuse) {
      slReuse.addEventListener('input', () => {
        energyState.reuseFactor = Number(slReuse.value);
        render();
      });
    }

    // Lesson 2 handlers
    const btnStep = container.querySelector('#pipe-step');
    if (btnStep) {
      btnStep.addEventListener('click', () => {
        stepCreditPipeline();
        sound.step();
        render();
      });
    }
    const btnAuto = container.querySelector('#pipe-auto');
    if (btnAuto) {
      btnAuto.addEventListener('click', () => {
        if (pipeState.autoTimer) {
          stopAutoPipe();
        } else {
          pipeState.autoTimer = setInterval(() => {
            stepCreditPipeline();
            render();
          }, 650);
        }
        sound.tick();
        render();
      });
    }
    const btnBp = container.querySelector('#pipe-bp');
    if (btnBp) {
      btnBp.addEventListener('click', () => {
        pipeState.backpressure = !pipeState.backpressure;
        sound.select();
        render();
      });
    }
    const btnReset = container.querySelector('#pipe-reset');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        stopAutoPipe();
        pipeState.cycle = 0;
        pipeState.backpressure = false;
        pipeState.occ = [4, 2, 1, 1, 0];
        pipeState.completedTiles = 0;
        pipeState.lastEvent = 'Pipeline reset — ready to step.';
        sound.tick();
        render();
      });
    }

    // Lesson 3 handlers
    container.querySelectorAll('button[data-tile-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tileState.pair = btn.dataset.tilePair;
        sound.tick();
        render();
      });
    });

    // Lesson 4 handlers
    container.querySelectorAll('button[data-posit-val]').forEach((btn) => {
      btn.addEventListener('click', () => {
        positState.value = Number(btn.dataset.positVal);
        sound.tick();
        render();
      });
    });
    const inPosit = container.querySelector('#in-posit-num');
    if (inPosit) {
      inPosit.addEventListener('change', () => {
        const v = Number(inPosit.value);
        if (Number.isFinite(v)) {
          positState.value = v;
          render();
        }
      });
    }

    // Lesson 5 handlers
    const slSpec = container.querySelector('#sl-spec');
    if (slSpec) {
      slSpec.addEventListener('input', () => {
        asicState.specialization = Number(slSpec.value);
        render();
      });
    }
  }

  function mount(sub = '') {
    mounted = true;
    if (sub && LESSONS.some((l) => l.id === sub)) {
      currentLesson = sub;
    }
    render();
  }

  function setSub(sub) {
    if (sub && LESSONS.some((l) => l.id === sub) && sub !== currentLesson) {
      stopAutoPipe();
      currentLesson = sub;
      if (mounted) render();
    }
  }

  function setActive(isActive) {
    if (!isActive) stopAutoPipe();
  }

  return { mount, setSub, setActive };
}
