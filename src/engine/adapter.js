export const N = 6;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const two = (n) => String(Math.max(0, Math.round(n))).padStart(2, "0");
export const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function rgb(hex) {
  const clean = String(hex || "#5be9d6").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16) || 0x5be9d6;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const num = (n) => Number(n || 0).toLocaleString("en-US");
export const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
export const short = (n) => {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
};
export const formatNs = (ps) => `${Math.round((Number(ps) || 0) / 1000).toLocaleString("en-US")} ns`;

export function titleFor(id) {
  return String(id || "").replace(/[-_]/g, " ");
}

export function surfaceData(p) {
  const n = (p?.rows || 12) * (p?.cols || 12);
  const out = new Float32Array(n);
  const seed = (p?.layer || 1) * 17 + (p?.id?.length || 3) * 13;
  for (let i = 0; i < n; i++) {
    out[i] = Math.sin(i * 0.43 + seed) * Math.cos(i * 0.19 - seed * 0.3);
  }
  return out;
}

export function makeFallbackGraph() {
  const nodes = [];
  for (let i = 1; i <= 6; i++) {
    nodes.push({
      id: `layer-${i}`,
      layer: i,
      x: -5 + (i - 1) * 2,
      y: 0,
      z: 0,
      w: 0.24,
      h: 2.8,
      d: 2.8,
      rows: 16,
      cols: 16,
      color: "#5be9d6",
      opacity: 0.9,
      t: (i - 1) / 5,
      weights: new Int8Array(256),
    });
  }
  return {
    mode: "model",
    layerCount: 6,
    hasCustomWeights: true,
    nodes,
    plates: nodes,
    cables: [],
    dots: [],
    labels: [],
  };
}
