// Mode 4: Real kpu-sim Trace Comparator
// Side-by-side cycle-accurate L-CA trace replay + 527-run calibration scorecard.

import { TRACE_SCORECARD_DATA } from '../lib/physics-models.js';
import { sound } from '../lib/audio.js';

const PAIR_META = [
  {
    title: '128×128×192 · 2×2 mesh · tile 32 vs 64',
    short: '128×128×192 (t32 vs t64)',
    takeaway:
      'Analytical L-T2 guesses tile 32 wins (9,107 vs 9,392 cycles). Cycle-accurate L-CA proves tile 64 finishes 37% faster (3,841 vs 6,111 cycles) because 4× fewer output tiles cut mesh drain and DRAM writeback stalls.',
  },
  {
    title: '112×112×112 · 4×4 mesh · tile 28 vs 32',
    short: '112×112×112 (t28 vs t32)',
    takeaway:
      'Even when tile 32 incurs partial-tile padding and finishes compute later (759 ns vs 703 ns), L-CA completes total writeback faster (2,118 vs 2,262 cycles) — reversing the analytical L-T2 ranking.',
  },
  {
    title: '64×64×64 · 2×2 vs 4×4 mesh · tile 16',
    short: '64×64×64 (2×2 vs 4×4)',
    takeaway:
      'Scaling the checkerboard mesh from 4 tiles to 16 tiles cuts runtime 2.60× (2,080 → 801 cycles) and exposes how the bottom writeback tail grows relative to compute when more tiles share memory channels.',
  },
];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function formatCycle(ps) {
  return `${Math.round(ps / 1000).toLocaleString()} cyc`;
}

export function createTracesView(container, { onNavigate }) {
  let mounted = false;
  let active = false;
  let pairs = null;
  let pairIdx = 0;
  let playing = true;
  let speed = 1;
  let tPs = 0;
  let rafId = null;
  let lastMs = 0;
  let canvases = [];
  let scrubberEl = null;
  let clockEl = null;
  let playBtn = null;
  let progressOutputs = [];

  function currentPair() {
    if (!pairs || !pairs.length) return null;
    return pairs[Math.max(0, Math.min(pairs.length - 1, pairIdx))];
  }

  function maxEndPs() {
    const pair = currentPair();
    if (!pair) return 1000;
    return Math.max(pair[0].end, pair[1].end, 1000);
  }

  function drawMeshCanvas(canvas, trace, timePs) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width || 480));
    const h = Math.max(220, Math.round(rect.height || 280));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#060910';
    ctx.fillRect(0, 0, w, h);

    const d = trace.d;
    const timelineH = 44;
    const padX = 48;
    const padTop = 26;
    const padBot = timelineH + 18;
    const gridW = w - padX * 2;
    const gridH = h - padTop - padBot;
    const cellSpan = Math.min(gridW / Math.max(1, d - 1), gridH / Math.max(1, d - 1));
    const originX = w / 2 - ((d - 1) * cellSpan) / 2;
    const originY = padTop + gridH / 2 - ((d - 1) * cellSpan) / 2;

    const nodePos = (idx) => {
      const r = Math.floor(idx / d);
      const c = idx % d;
      return { x: originX + c * cellSpan, y: originY + r * cellSpan };
    };

    // Static orthogonal mesh links
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
    ctx.lineWidth = 2;
    for (let r = 0; r < d; r++) {
      for (let c = 0; c < d; c++) {
        const a = nodePos(r * d + c);
        if (c + 1 < d) {
          const b = nodePos(r * d + c + 1);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        if (r + 1 < d) {
          const b = nodePos((r + 1) * d + c);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Active mesh hops along edges
    const clampedT = Math.min(timePs, trace.end);
    for (let i = 0; i < trace.edges.length; i++) {
      const [from, to, s, e] = trace.edges[i];
      if (clampedT < s || clampedT > e) continue;
      const u = (clampedT - s) / Math.max(1, e - s);
      const p0 = nodePos(from);
      const p1 = nodePos(to);
      const isReturn = from > to || s > trace.last * 0.85;
      const color = isReturn ? '#d7b986' : '#5be9d6';

      ctx.strokeStyle = isReturn ? 'rgba(215, 185, 134, 0.45)' : 'rgba(91, 233, 214, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      const px = p0.x + (p1.x - p0.x) * u;
      const py = p0.y + (p1.y - p0.y) * u;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, d === 2 ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Determine active & completed compute events per node
    const nodeActive = new Uint8Array(d * d);
    const nodeDoneCount = new Uint16Array(d * d);
    for (let i = 0; i < trace.events.length; i++) {
      const [nIdx, s, e] = trace.events[i];
      if (clampedT >= s && clampedT <= e) nodeActive[nIdx] = 1;
      else if (clampedT > e) nodeDoneCount[nIdx]++;
    }

    const finished = timePs >= trace.end;
    const nodeR = d === 2 ? 26 : 16;

    for (let idx = 0; idx < d * d; idx++) {
      const p = nodePos(idx);
      const isAct = nodeActive[idx] === 1;
      const doneN = nodeDoneCount[idx];

      if (isAct) {
        const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, nodeR * 1.9);
        glow.addColorStop(0, 'rgba(215, 185, 134, 0.55)');
        glow.addColorStop(1, 'rgba(215, 185, 134, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, nodeR * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = isAct
        ? '#d7b986'
        : finished
          ? 'rgba(79, 214, 154, 0.16)'
          : doneN > 0
            ? 'rgba(91, 233, 214, 0.14)'
            : 'rgba(18, 27, 43, 0.95)';
      ctx.strokeStyle = isAct
        ? '#f6e4bf'
        : finished
          ? '#4fd69a'
          : doneN > 0
            ? 'rgba(91, 233, 214, 0.55)'
            : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = isAct ? 2.5 : 1.5;

      const x0 = p.x - nodeR;
      const y0 = p.y - nodeR;
      const rad = d === 2 ? 9 : 6;
      ctx.beginPath();
      ctx.roundRect(x0, y0, nodeR * 2, nodeR * 2, rad);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isAct ? '#070a11' : '#e6ecf6';
      ctx.font = `600 ${d === 2 ? 12 : 10}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`T${idx}`, p.x, p.y);
    }

    // Bottom phase timeline bar scaled to the pair's shared maxEndPs()
    const sharedEnd = maxEndPs();
    const barX = 18;
    const barW = w - 36;
    const barY = h - 26;
    const barH = 10;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 5);
    ctx.fill();

    // Compute window (0 .. trace.last)
    const compW = (trace.last / sharedEnd) * barW;
    ctx.fillStyle = 'rgba(215, 185, 134, 0.52)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(2, compW), barH, 5);
    ctx.fill();

    // Writeback tail (trace.last .. trace.end)
    const endX = barX + (trace.end / sharedEnd) * barW;
    ctx.fillStyle = 'rgba(79, 214, 154, 0.45)';
    ctx.fillRect(barX + compW, barY, Math.max(1, endX - (barX + compW)), barH);

    // Individual DMA store completion ticks
    for (let i = 0; i < trace.stores.length; i++) {
      const st = trace.stores[i];
      const sx = barX + (st / sharedEnd) * barW;
      ctx.fillStyle = st <= timePs ? '#4fd69a' : 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(sx - 1, barY - 3, 2, barH + 6);
    }

    // Playhead
    const playX = barX + (Math.min(timePs, sharedEnd) / sharedEnd) * barW;
    ctx.fillStyle = '#f2f5fa';
    ctx.fillRect(playX - 1, barY - 5, 2, barH + 10);

    // Labels above timeline bar
    ctx.fillStyle = '#8b99b1';
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('Compute phase', barX, barY - 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = finished ? '#4fd69a' : '#8b99b1';
    ctx.fillText(
      finished ? `Done · ${trace.ca.toLocaleString()} cyc` : `Writeback tail · ${trace.stores.filter((s) => s <= timePs).length}/${trace.stores.length} stores`,
      barX + barW,
      barY - 8,
    );
  }

  function paintFrame() {
    const pair = currentPair();
    if (!pair) return;
    const sharedEnd = maxEndPs();
    if (scrubberEl) {
      scrubberEl.value = String(Math.round((tPs / sharedEnd) * 1000));
    }
    if (clockEl) {
      clockEl.textContent = `${formatCycle(tPs)} / ${formatCycle(sharedEnd)}`;
    }
    for (let i = 0; i < 2; i++) {
      if (canvases[i]) drawMeshCanvas(canvases[i], pair[i], tPs);
      if (progressOutputs[i]) {
        const tr = pair[i];
        const doneStores = tr.stores.filter((s) => s <= tPs).length;
        progressOutputs[i].textContent =
          tPs >= tr.end
            ? `Finished at ${tr.ca.toLocaleString()} cyc`
            : tPs <= tr.last
              ? `Computing (${Math.round((tPs / tr.end) * 100)}%)`
              : `Draining to DRAM (${doneStores}/${tr.stores.length} stores)`;
      }
    }
  }

  function tick(now) {
    rafId = null;
    if (!active || !mounted) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;
    if (playing && pairs) {
      const sharedEnd = maxEndPs();
      // Full trace completes in ~9.5 seconds at 1x speed
      const ratePsPerSec = (sharedEnd / 9.5) * speed;
      tPs += dt * ratePsPerSec;
      if (tPs > sharedEnd * 1.08) {
        tPs = 0;
      }
      paintFrame();
    }
    rafId = requestAnimationFrame(tick);
  }

  function render() {
    if (!pairs) {
      container.innerHTML = `
        <div class="surface-card">
          <p class="lead">Loading real <code>kpu-sim</code> cycle-accurate traces…</p>
        </div>
      `;
      return;
    }

    const pair = currentPair();
    const meta = PAIR_META[pairIdx] || PAIR_META[0];
    const [a, b] = pair;
    const winnerIdx = a.ca <= b.ca ? 0 : 1;
    const loserIdx = winnerIdx === 0 ? 1 : 0;
    const speedup = (pair[loserIdx].ca / pair[winnerIdx].ca).toFixed(2);
    const t2WinnerIdx = a.t2 <= b.t2 ? 0 : 1;
    const t2Wrong = t2WinnerIdx !== winnerIdx;

    container.innerHTML = `
      <header class="page-hero">
        <div>
          <p class="kicker">REAL CYCLE-ACCURATE TRACES · STILLWATER KPU-SIM</p>
          <h1>Watch Analytical Models Miss the Writeback Tail</h1>
          <p class="lead">
            Every pulse below is replayed directly from Stillwater <code>kpu-sim</code> L-CA execution logs — comparing tile sizes and mesh dimensions side by side on a shared clock.
          </p>
        </div>
        <span class="badge badge--sim">KPU-SIM L-CA TRACE</span>
      </header>

      <div class="pill-tabs" role="tablist" aria-label="Trace comparisons">
        ${PAIR_META.map(
          (m, i) => `
          <button type="button" class="pill-tab" data-pair="${i}" aria-pressed="${i === pairIdx}">
            <span class="tab-num">0${i + 1}</span>
            <span>${esc(m.short)}</span>
          </button>
        `,
        ).join('')}
      </div>

      <div class="trace-controls">
        <button type="button" id="tr-play" class="btn-primary">${playing ? 'Pause' : 'Play'}</button>
        <button type="button" id="tr-reset" class="btn-ghost">Reset</button>
        <input type="range" id="tr-scrub" class="trace-scrub" min="0" max="1000" value="0" aria-label="Scrub shared trace clock">
        <output id="tr-clock" class="mono" style="min-width:136px;text-align:right;font-size:13px;color:var(--ink);"></output>
        <div class="speed-group" role="group" aria-label="Playback speed">
          ${[0.5, 1, 2]
            .map(
              (sp) =>
                `<button type="button" data-tr-speed="${sp}" aria-pressed="${speed === sp}">${sp}×</button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="aha-callout" style="margin-top:0;margin-bottom:18px;">
        <strong>${esc(meta.title)} · ${t2Wrong ? 'L-T2 Analytical Ranking Reversed' : `${speedup}× L-CA Speedup`}</strong>
        <p>${esc(meta.takeaway)}</p>
      </div>

      <div class="trace-pair-grid">
        ${pair
          .map((tr, i) => {
            const isWin = i === winnerIdx;
            const wbPct = Math.round(((tr.end - tr.last) / tr.end) * 100);
            return `
            <article class="trace-card ${isWin ? 'is-winner' : ''}">
              <div class="widget-header" style="margin-bottom:8px;">
                <div>
                  <h3 class="mono" style="font-size:15px;">${esc(tr.tag)}</h3>
                  <div style="font-size:12.5px;color:var(--mute);">
                    ${tr.d}×${tr.d} mesh (${tr.d * tr.d} tiles) · tile ${tr.t}×${tr.t}
                  </div>
                </div>
                <span class="badge ${isWin ? 'badge--measured' : ''}">
                  ${isWin ? `Winner · ${speedup}× faster` : 'Slower in L-CA'}
                </span>
              </div>

              <div class="mono" data-tr-status="${i}" style="font-size:12px;color:${isWin ? 'var(--teal)' : 'var(--gold)'};min-height:18px;"></div>
              <canvas class="trace-canvas" data-tr-canvas="${i}" aria-label="Animated mesh trace for ${esc(tr.tag)}"></canvas>

              <div class="kpi-strip" style="margin-bottom:0;">
                <div class="kpi-box">
                  <div class="kpi-label">L-CA Measured</div>
                  <div class="kpi-val" style="color:${isWin ? 'var(--mint)' : 'var(--ink)'};">${tr.ca.toLocaleString()}</div>
                  <div class="kpi-sub">cycles total</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-label">L-T2 Analytical</div>
                  <div class="kpi-val">${tr.t2.toLocaleString()}</div>
                  <div class="kpi-sub">${t2WinnerIdx === i ? 'L-T2 predicted winner' : 'L-T2 predicted slower'}</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-label">Writeback Tail</div>
                  <div class="kpi-val" style="color:var(--gold);">${wbPct}%</div>
                  <div class="kpi-sub">${tr.counts.DMA} DMA · ${tr.counts.MESH} mesh hops</div>
                </div>
              </div>
            </article>
          `;
          })
          .join('')}
      </div>

      <section class="surface-card">
        <div class="widget-header">
          <div>
            <h3>527-Run Cycle-Accurate Calibration Scorecard</h3>
            <p style="margin:4px 0 0;font-size:13.5px;color:var(--ink-2);">
              Across ${TRACE_SCORECARD_DATA.totalCompleted} completed L-CA runs (${TRACE_SCORECARD_DATA.shapes} matrix shapes), the simple analytical L-T2 estimator drops to 43% accuracy on rectangular shapes because it ignores output drain contention.
            </p>
          </div>
          <span class="badge badge--sim">${esc(TRACE_SCORECARD_DATA.provenance)}</span>
        </div>

        <div class="table-wrap">
          <table class="contrast-table">
            <thead>
              <tr>
                <th>Benchmark Split</th>
                <th>Tile Choices</th>
                <th>L-T2 Analytical</th>
                <th>Output-Volume Rule</th>
                <th>Takeaway</th>
              </tr>
            </thead>
            <tbody>
              ${TRACE_SCORECARD_DATA.rows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${esc(r.split)}</strong></td>
                  <td class="mono">${r.choices}</td>
                  <td class="mono">${esc(r.t2Correct)}</td>
                  <td class="mono" style="color:var(--teal);">${esc(r.ruleCorrect)}</td>
                  <td style="color:var(--ink-2);">${esc(r.note)}</td>
                </tr>
              `,
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
          <button type="button" class="btn-ghost" data-jump="learn/memory-roles">Learn why writeback dominates →</button>
          <button type="button" class="btn-ghost" data-jump="knowledge/run-writeback">Read calibration note →</button>
          <button type="button" class="btn-ghost" data-jump="chip">Inspect 2×2 die in 3D →</button>
        </div>
      </section>
    `;

    canvases = [
      container.querySelector('canvas[data-tr-canvas="0"]'),
      container.querySelector('canvas[data-tr-canvas="1"]'),
    ];
    progressOutputs = [
      container.querySelector('[data-tr-status="0"]'),
      container.querySelector('[data-tr-status="1"]'),
    ];
    scrubberEl = container.querySelector('#tr-scrub');
    clockEl = container.querySelector('#tr-clock');
    playBtn = container.querySelector('#tr-play');

    container.querySelectorAll('button[data-pair]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.dataset.pair);
        if (next === pairIdx) return;
        pairIdx = next;
        tPs = 0;
        sound.select();
        onNavigate('traces', String(pairIdx));
        render();
      });
    });

    playBtn?.addEventListener('click', () => {
      playing = !playing;
      playBtn.textContent = playing ? 'Pause' : 'Play';
      sound.tick();
    });

    container.querySelector('#tr-reset')?.addEventListener('click', () => {
      tPs = 0;
      paintFrame();
      sound.tick();
    });

    scrubberEl?.addEventListener('input', () => {
      playing = false;
      if (playBtn) playBtn.textContent = 'Play';
      tPs = (Number(scrubberEl.value) / 1000) * maxEndPs();
      paintFrame();
    });

    container.querySelectorAll('button[data-tr-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        speed = Number(btn.dataset.trSpeed);
        container.querySelectorAll('button[data-tr-speed]').forEach((b) => {
          b.setAttribute('aria-pressed', String(Number(b.dataset.trSpeed) === speed));
        });
        sound.tick();
      });
    });

    container.querySelectorAll('button[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [mode, sub] = btn.dataset.jump.split('/');
        sound.switchMode();
        onNavigate(mode, sub || '');
      });
    });

    paintFrame();
  }

  async function mount(sub = '') {
    mounted = true;
    const parsed = Number(sub);
    if (sub !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed < PAIR_META.length) {
      pairIdx = parsed;
    }
    render();
    try {
      const res = await fetch('./assets/trace-data.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      pairs = await res.json();
      tPs = 0;
      render();
      lastMs = performance.now();
      if (active && !rafId) {
        rafId = requestAnimationFrame(tick);
      }
    } catch (err) {
      container.innerHTML = `<div class="surface-card"><p>Unable to load trace data: ${esc(err.message)}</p></div>`;
    }
  }

  function setSub(sub) {
    const parsed = Number(sub);
    if (sub !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed < PAIR_META.length && parsed !== pairIdx) {
      pairIdx = parsed;
      tPs = 0;
      if (mounted && pairs) render();
    }
  }

  function setActive(isNowActive) {
    active = isNowActive;
    if (active && mounted && pairs) {
      lastMs = performance.now();
      paintFrame();
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else if (!active && rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  return { mount, setSub, setActive };
}
