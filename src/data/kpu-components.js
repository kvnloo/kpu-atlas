// Level-3 Component Deep-Dive: matrix statistics, Posit<8,2> cell inspection,
// and interactive high-DPI signed weight / PE / SRAM heatmap renderer.
import { encodePosit } from "../lib/physics-models.js";
import { OUTLIER_SIGMA } from "../ui/terrain-read.js";

export function computeMatrixStats(weights, scale = 1) {
  const arr = weights || new Int8Array(0);
  const n = arr.length || 1;
  let min = Infinity;
  let max = -Infinity;
  let sumSq = 0;
  let nearZero = 0;
  let pos = 0;
  let neg = 0;
  let peakIdx = 0;
  let peakAbs = -1;

  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sumSq += v * v;
    if (Math.abs(v) <= 8) nearZero++;
    if (v > 0) pos++;
    else if (v < 0) neg++;
    if (Math.abs(v) > peakAbs) {
      peakAbs = Math.abs(v);
      peakIdx = i;
    }
  }
  const rmsRaw = Math.sqrt(sumSq / n) || 1;
  let outliers = 0;
  for (let i = 0; i < arr.length; i++) {
    if (Math.abs(arr[i]) / rmsRaw >= OUTLIER_SIGMA) outliers++;
  }
  return {
    count: arr.length,
    min: Number.isFinite(min) ? (min / 127) * scale : 0,
    max: Number.isFinite(max) ? (max / 127) * scale : 0,
    rmsRaw,
    rms: (rmsRaw / 127) * scale,
    sparsityPct: Math.round((nearZero / n) * 100),
    posPct: Math.round((pos / n) * 100),
    negPct: Math.round((neg / n) * 100),
    outliers,
    peakIdx,
    peakRaw: arr[peakIdx] || 0,
    peakSigma: Math.abs(arr[peakIdx] || 0) / rmsRaw,
  };
}

export function cellInfoAt(plate, row, col) {
  if (!plate || !plate.weights) return null;
  const rows = plate.rows || 16;
  const cols = plate.cols || 16;
  const r = Math.max(0, Math.min(rows - 1, row));
  const c = Math.max(0, Math.min(cols - 1, col));
  const idx = r * cols + c;
  const raw = plate.weights[idx] ?? 0;
  const stats = computeMatrixStats(plate.weights, plate.scale || 1);
  const scaled = (raw / 127) * (plate.scale || 1);
  const sigma = Math.abs(raw) / (stats.rmsRaw || 1);
  const posit = encodePosit(scaled, 8, 2);
  return {
    row: r,
    col: c,
    index: idx,
    raw,
    scaled,
    sigma,
    outlier: sigma >= OUTLIER_SIGMA,
    kind: raw >= 0 ? "bar (+)" : "sink (−)",
    positBits: posit.bitString,
    positVal: posit.value,
    positRegime: posit.regime,
  };
}

function cellColorRgb(raw, rmsRaw) {
  const m = Math.min(1, Math.abs(raw) / 127);
  const sigma = Math.abs(raw) / (rmsRaw || 1);
  if (sigma >= OUTLIER_SIGMA) {
    return [245, 168, 72];
  }
  if (raw >= 0) {
    const r = Math.round(14 + m * 54);
    const g = Math.round(28 + m * 195);
    const b = Math.round(42 + m * 188);
    return [r, g, b];
  }
  const r = Math.round(24 + m * 145);
  const g = Math.round(18 + m * 68);
  const b = Math.round(46 + m * 186);
  return [r, g, b];
}

export function drawComponentHeatmap(canvas, plate, { hoverCell = null, selectedCell = null } = {}) {
  if (!canvas || !plate?.weights) return;
  const rows = plate.rows || 16;
  const cols = plate.cols || 16;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || 320;
  const cssH = canvas.clientHeight || 164;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#060a12";
  ctx.fillRect(0, 0, cssW, cssH);

  const pad = 4;
  const cw = (cssW - pad * 2) / cols;
  const ch = (cssH - pad * 2) / rows;
  const stats = computeMatrixStats(plate.weights, plate.scale || 1);
  const active = plate.activeCells;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const raw = plate.weights[idx] ?? 0;
      const [R, G, B] = cellColorRgb(raw, stats.rmsRaw);
      const x = pad + c * cw;
      const y = pad + r * ch;
      ctx.fillStyle = `rgb(${R},${G},${B})`;
      ctx.fillRect(x + 0.5, y + 0.5, Math.max(1, cw - 1), Math.max(1, ch - 1));
      if (active?.has(idx)) {
        ctx.fillStyle = "rgba(255, 224, 140, 0.42)";
        ctx.fillRect(x + 0.5, y + 0.5, Math.max(1, cw - 1), Math.max(1, ch - 1));
      }
    }
  }

  const drawRing = (cell, color, lw) => {
    if (!cell) return;
    const x = pad + cell.col * cw;
    const y = pad + cell.row * ch;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(2, cw - 1), Math.max(2, ch - 1));
  };
  drawRing(selectedCell, "#d7b986", 2);
  if (hoverCell && (!selectedCell || hoverCell.row !== selectedCell.row || hoverCell.col !== selectedCell.col)) {
    drawRing(hoverCell, "#ffffff", 1.5);
  }
  ctx.restore();
}
