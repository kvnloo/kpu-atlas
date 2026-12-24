// Mode 3: Custom-ASIC Applications Lab
// Grounded in Kevin + Theo Omtzigt's discussions on battery-constrained drones & embodied missions.

import {
  APPS_CATALOG,
  BRANES_MEASURED_EVIDENCE,
  simulateApplication,
} from '../lib/physics-models.js';
import { sound } from '../lib/audio.js';

const APP_ORDER = ['drone', 'robot', 'ar', 'satellite'];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function renderRooflineSvg(sim) {
  const W = 620;
  const H = 228;
  const padL = 58;
  const padR = 20;
  const padT = 22;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Log-log mapping: AI in [0.5 .. 128], GOPS/s in [10 .. 4000]
  const xMap = (ai) => {
    const lo = Math.log10(0.5);
    const hi = Math.log10(128);
    const u = (Math.log10(Math.max(0.5, Math.min(128, ai))) - lo) / (hi - lo);
    return padL + u * plotW;
  };
  const yMap = (gops) => {
    const lo = Math.log10(10);
    const hi = Math.log10(4000);
    const u = (Math.log10(Math.max(10, Math.min(4000, gops))) - lo) / (hi - lo);
    return padT + plotH - u * plotH;
  };

  // Roofline curves: KPU (high on-chip BW 160 GB/s, 2800 GOPS/s peak) vs Edge GPU (50 GB/s effective, 1800 GOPS/s)
  const kpuKnee = 2800 / 160; // 17.5
  const gpuKnee = 1800 / 50; // 36
  const kpuPath = `M ${xMap(0.5).toFixed(1)} ${yMap(0.5 * 160).toFixed(1)} L ${xMap(kpuKnee).toFixed(1)} ${yMap(2800).toFixed(1)} L ${xMap(128).toFixed(1)} ${yMap(2800).toFixed(1)}`;
  const gpuPath = `M ${xMap(0.5).toFixed(1)} ${yMap(0.5 * 50).toFixed(1)} L ${xMap(gpuKnee).toFixed(1)} ${yMap(1800).toFixed(1)} L ${xMap(128).toFixed(1)} ${yMap(1800).toFixed(1)}`;

  const xTicks = [1, 4, 16, 64];
  const yTicks = [20, 100, 500, 2000];

  const dots = sim.rooflinePoints
    .map((pt, idx) => {
      const kx = xMap(pt.aiKpu);
      const ky = yMap(Math.max(14, pt.gopsKpu));
      const gx = xMap(pt.aiGpu);
      const gy = yMap(Math.max(14, pt.gopsGpu));
      return `
        <line x1="${gx.toFixed(1)}" y1="${gy.toFixed(1)}" x2="${kx.toFixed(1)}" y2="${ky.toFixed(1)}" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3 3" />
        <circle cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" r="4.5" fill="#d7b986" />
        <circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="5.5" fill="#5be9d6" stroke="#070a11" stroke-width="1.5" />
        <text x="${(kx + 8).toFixed(1)}" y="${(ky + (idx === 1 ? -6 : 4)).toFixed(1)}" fill="#e6ecf6" font-size="11" font-family="Instrument Sans, sans-serif">${esc(pt.label)}</text>
      `;
    })
    .join('');

  return `
    <svg class="roofline-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Roofline comparison of Custom KPU versus Edge GPU kernels">
      ${yTicks
        .map(
          (v) => `
        <line x1="${padL}" y1="${yMap(v).toFixed(1)}" x2="${W - padR}" y2="${yMap(v).toFixed(1)}" stroke="rgba(255,255,255,0.07)" />
        <text x="${padL - 8}" y="${(yMap(v) + 4).toFixed(1)}" text-anchor="end" fill="#8998b2" font-size="10.5" font-family="IBM Plex Mono, monospace">${v}</text>
      `,
        )
        .join('')}
      ${xTicks
        .map(
          (v) => `
        <line x1="${xMap(v).toFixed(1)}" y1="${padT}" x2="${xMap(v).toFixed(1)}" y2="${H - padB}" stroke="rgba(255,255,255,0.07)" />
        <text x="${xMap(v).toFixed(1)}" y="${H - padB + 16}" text-anchor="middle" fill="#8998b2" font-size="10.5" font-family="IBM Plex Mono, monospace">${v}</text>
      `,
        )
        .join('')}

      <path d="${gpuPath}" fill="none" stroke="#d7b986" stroke-width="2" stroke-dasharray="6 4" opacity="0.85" />
      <path d="${kpuPath}" fill="none" stroke="#5be9d6" stroke-width="2.4" />
      ${dots}

      <text x="${W / 2}" y="${H - 6}" text-anchor="middle" fill="#8998b2" font-size="11" font-family="IBM Plex Mono, monospace">Operational Intensity (Ops / DRAM Byte)</text>
      <text x="14" y="${H / 2}" transform="rotate(-90 14 ${H / 2})" text-anchor="middle" fill="#8998b2" font-size="11" font-family="IBM Plex Mono, monospace">GOPS / s</text>

      <rect x="${padL + 10}" y="${padT + 4}" width="10" height="3" fill="#5be9d6" />
      <text x="${padL + 26}" y="${padT + 9}" fill="#5be9d6" font-size="11" font-family="IBM Plex Mono, monospace">Custom KPU (on-chip static reuse)</text>
      <rect x="${padL + 10}" y="${padT + 20}" width="10" height="3" fill="#d7b986" />
      <text x="${padL + 26}" y="${padT + 25}" fill="#d7b986" font-size="11" font-family="IBM Plex Mono, monospace">Edge GPU (LPDDR5 cache-bound)</text>
    </svg>
  `;
}

export function createAppsView(container, { onNavigate }) {
  let currentApp = 'drone';
  let mounted = false;
  const appParams = {};
  for (const id of APP_ORDER) {
    const p = APPS_CATALOG[id].presets[0];
    appParams[id] = {
      presetId: p.id,
      batteryWh: p.batteryWh,
      propulsionW: p.propulsionW,
      visionFps: p.visionFps,
      eskfHz: p.eskfHz,
      stackFit: p.stackFit,
    };
  }

  function render() {
    const spec = APPS_CATALOG[currentApp];
    const params = appParams[currentApp];
    const sim = simulateApplication(currentApp, params);
    const { kpu, gpu, cpu } = sim.platforms;
    const maxW = Math.max(kpu.totalW, gpu.totalW, cpu.totalW, 1);
    const isHours = kpu.runtimeMin >= 180;
    const fmtTime = (p) => (isHours ? `${p.runtimeHours} hr` : `${p.runtimeMin} min`);
    const fmtGain = () =>
      isHours
        ? `+${(sim.enduranceGainMin / 60).toFixed(2)} hr (+${sim.enduranceGainPct}%)`
        : `+${sim.enduranceGainMin} min (+${sim.enduranceGainPct}%)`;

    container.innerHTML = `
      <header class="page-hero">
        <div>
          <p class="kicker">CUSTOM-ASIC MISSION LAB</p>
          <h1>Where custom KPU silicon beats general-purpose chips</h1>
          <p class="lead">
            When a machine carries a strict battery or thermal budget and runs a fixed software stack — like an autonomous drone, warehouse VLA robot, AR glasses, or LEO micro-satellite — compiling the stack straight to a custom KPU removes dark silicon, cache misses, and heatsink weight.
          </p>
        </div>
        <span class="badge badge--model">${sim.provenance}</span>
      </header>

      <div class="pill-tabs" role="tablist" aria-label="KPU application scenarios">
        ${APP_ORDER.map((id, idx) => {
          const item = APPS_CATALOG[id];
          return `
            <button type="button" class="pill-tab ${id === currentApp ? 'is-active' : ''}" data-app="${id}" aria-pressed="${id === currentApp}">
              <span class="tab-num">0${idx + 1}</span>
              <span>${esc(item.name)}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="apps-layout">
        <div class="apps-sidebar">
          <div class="surface-card">
            <p class="mono" style="font-size:11.5px;color:var(--teal);margin:0 0 6px">${esc(spec.kicker)}</p>
            <h2 style="font-family:var(--font-serif);font-style:italic;font-weight:400;font-size:26px;margin:0 0 8px">${esc(spec.name)}</h2>
            <p style="font-size:13.5px;color:var(--ink-2);margin:0 0 14px">${esc(spec.tagline)}</p>

            <div class="preset-row" role="group" aria-label="Mission presets">
              ${spec.presets
                .map(
                  (pr) =>
                    `<button type="button" class="preset-chip" data-preset="${pr.id}" aria-pressed="${params.presetId === pr.id}">${esc(pr.label)}</button>`,
                )
                .join('')}
            </div>

            <div class="control-row" style="margin-top:12px">
              ${spec.sliders
                .map(
                  (sl) => `
                <div class="slider-field">
                  <label for="app-sl-${sl.key}">
                    <span>${esc(sl.label)}</span>
                    <output>${params[sl.key]} ${sl.unit}</output>
                  </label>
                  <input id="app-sl-${sl.key}" data-param="${sl.key}" type="range" min="${sl.min}" max="${sl.max}" step="${sl.step}" value="${params[sl.key]}">
                </div>
              `,
                )
                .join('')}
            </div>
          </div>

          <div class="aha-callout" style="margin:0">
            <strong>WHY CUSTOM SILICON MATTERS HERE</strong>
            <p>${esc(spec.whyKpu)}</p>
          </div>
        </div>

        <div class="apps-main">
          <div class="kpi-strip" style="margin:0">
            <div class="kpi-box" style="border-color:var(--line-active)">
              <div class="kpi-label">Custom KPU endurance</div>
              <div class="kpi-val" style="color:var(--teal)">${fmtTime(kpu)}</div>
              <div class="kpi-sub">${fmtGain()} vs Edge GPU</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Compute + thermal saved</div>
              <div class="kpi-val" style="color:var(--gold)">${sim.powerSavedW} W</div>
              <div class="kpi-sub">${kpu.computeW} W vs ${gpu.computeW} W (+${gpu.penaltyW} W mass)</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">p99 Control latency</div>
              <div class="kpi-val">${kpu.p99LatencyMs} ms</div>
              <div class="kpi-sub">${kpu.meetsDeadline ? 'Inside' : 'Over'} ${kpu.deadlineMs} ms budget</div>
            </div>
            <div class="kpi-box">
              <div class="kpi-label">Stack compute load</div>
              <div class="kpi-val">${sim.totalGopsPerSec.toLocaleString()}</div>
              <div class="kpi-sub">GOPS/s sustained</div>
            </div>
          </div>

          <div class="compare-cards">
            ${[kpu, gpu, cpu]
              .map(
                (p) => `
              <div class="arch-card ${p.id === 'kpu' ? 'is-hero' : ''}">
                <h4>${esc(p.name)}</h4>
                <p class="arch-sub">${esc(p.sub)}</p>
                <div class="arch-metric"><span>Mission endurance</span><strong style="color:${p.id === 'kpu' ? 'var(--teal)' : 'var(--ink)'}">${fmtTime(p)}</strong></div>
                <div class="arch-metric"><span>Compute power</span><strong>${p.computeW} W</strong></div>
                ${
                  currentApp === 'drone'
                    ? `<div class="arch-metric"><span>Heatsink hover penalty</span><strong>+${p.penaltyW} W</strong></div>`
                    : ''
                }
                <div class="arch-metric"><span>Total system draw</span><strong>${p.totalW} W</strong></div>
                <div class="arch-metric"><span>p99 latency</span><strong style="color:${p.meetsDeadline ? 'var(--mint)' : 'var(--coral)'}">${p.p99LatencyMs} ms ${p.meetsDeadline ? '✓' : '✗'}</strong></div>
                <div class="arch-metric"><span>Active silicon</span><strong>${p.siliconUtilPct}%</strong></div>
                ${
                  currentApp === 'ar'
                    ? `<div class="arch-metric"><span>1.5W temple ceiling</span><strong style="color:${p.thermalOk ? 'var(--mint)' : 'var(--coral)'}">${p.thermalOk ? 'Safe ✓' : 'Throttles ✗'}</strong></div>`
                    : ''
                }
              </div>
            `,
              )
              .join('')}
          </div>

          <div class="surface-card">
            <div class="widget-header">
              <h3>Total System Power Breakdown</h3>
              <span class="badge badge--model">${sim.provenance}</span>
            </div>
            <div class="bar-group" style="margin:0">
              ${[kpu, gpu, cpu]
                .map((p) => {
                  const pProp = (p.propulsionW / maxW) * 100;
                  const pComp = (p.computeW / maxW) * 100;
                  const pPen = (p.penaltyW / maxW) * 100;
                  return `
                    <div class="bar-row">
                      <div class="bar-row-head">
                        <span>${esc(p.name)}</span>
                        <code class="mono">${p.totalW} W total (${p.computeSharePct}% compute/thermal)</code>
                      </div>
                      <div class="bar-track" style="height:16px">
                        <div class="bar-seg" style="width:${pProp.toFixed(1)}%;background:#4a5a75" title="Base / Propulsion"></div>
                        <div class="bar-seg" style="width:${pComp.toFixed(1)}%;background:${p.id === 'kpu' ? 'var(--teal)' : 'var(--gold)'}" title="Compute silicon"></div>
                        ${pPen > 0.2 ? `<div class="bar-seg" style="width:${pPen.toFixed(1)}%;background:var(--coral)" title="Heatsink/fan hover mass penalty"></div>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <div class="legend-row" style="margin-top:10px;margin-bottom:0">
              <span class="legend-dot"><i style="background:#4a5a75"></i>Airframe / Base system</span>
              <span class="legend-dot"><i style="background:var(--teal)"></i>Custom KPU compute</span>
              <span class="legend-dot"><i style="background:var(--gold)"></i>General GPU/CPU compute</span>
              ${currentApp === 'drone' ? '<span class="legend-dot"><i style="background:var(--coral)"></i>Heatsink/fan hover thrust tax</span>' : ''}
            </div>
          </div>

          <div class="surface-card">
            <div class="widget-header">
              <h3>Software Stack → Silicon Pipeline &amp; Roofline</h3>
              <span class="badge badge--sim">MIXED PRECISION CO-DESIGN</span>
            </div>
            ${renderRooflineSvg(sim)}
            <div class="stack-pipeline">
              ${spec.stackStages
                .map(
                  (st) => `
                <div class="stack-stage">
                  <div class="stage-rate">${esc(st.rate)}</div>
                  <h5>${esc(st.name)}</h5>
                  <p style="color:var(--gold);font-family:var(--font-mono);font-size:11.5px;margin-bottom:4px">${esc(st.precision)}</p>
                  <p>${esc(st.detail)}</p>
                </div>
              `,
                )
                .join('')}
            </div>
          </div>

          <div class="surface-card" style="border-color:rgba(79,214,154,0.35)">
            <div class="widget-header">
              <h3>Empirical Edge Hardware Ground Truth</h3>
              <span class="badge badge--measured">${BRANES_MEASURED_EVIDENCE.provenance}</span>
            </div>
            <p style="font-size:13.5px;color:var(--ink-2);margin:0 0 8px">${esc(BRANES_MEASURED_EVIDENCE.summary)}</p>
            <p style="font-size:13.5px;color:var(--ink);margin:0 0 12px">${esc(BRANES_MEASURED_EVIDENCE.precisionFinding)}</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
              <button type="button" class="part-jump" data-jump="learn/posits-quire">Explore Posit + Quire Lab →</button>
              <button type="button" class="part-jump" data-jump="knowledge/two-phase-robots">Note: Two-Phase Robots →</button>
              <button type="button" class="part-jump" data-jump="knowledge/deadline-work">Note: Deadline Work →</button>
            </div>

            <details class="epistemic-box">
              <summary>Transparent model formulas &amp; assumptions</summary>
              <ul style="padding-left:18px;margin:6px 0 0">
                ${sim.formulas.map((f) => `<li style="margin-bottom:4px">${esc(f)}</li>`).join('')}
              </ul>
              <p style="margin:8px 0 0">
                Note: Mission power and endurance outputs are transparent first-order analytical estimates (<code>ANALYTICAL MODEL</code>), not taped-out physical silicon measurements.
              </p>
            </details>
          </div>
        </div>
      </div>
    `;

    wireEvents();
  }

  function wireEvents() {
    container.querySelectorAll('button[data-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentApp = btn.dataset.app;
        sound.switchMode();
        onNavigate('apps', currentApp);
        render();
      });
    });

    container.querySelectorAll('button[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spec = APPS_CATALOG[currentApp];
        const pr = spec.presets.find((p) => p.id === btn.dataset.preset);
        if (!pr) return;
        appParams[currentApp] = {
          presetId: pr.id,
          batteryWh: pr.batteryWh,
          propulsionW: pr.propulsionW,
          visionFps: pr.visionFps,
          eskfHz: pr.eskfHz,
          stackFit: pr.stackFit,
        };
        sound.tick();
        render();
      });
    });

    container.querySelectorAll('input[data-param]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.param;
        appParams[currentApp][key] = Number(input.value);
        appParams[currentApp].presetId = null;
        render();
      });
    });

    container.querySelectorAll('button[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [mode, sub] = btn.dataset.jump.split('/');
        sound.switchMode();
        onNavigate(mode, sub || '');
      });
    });
  }

  function mount(sub = '') {
    mounted = true;
    if (sub && APPS_CATALOG[sub]) {
      currentApp = sub;
    }
    render();
  }

  function setSub(sub) {
    if (sub && APPS_CATALOG[sub] && sub !== currentApp) {
      currentApp = sub;
      if (mounted) render();
    }
  }

  return { mount, setSub };
}
