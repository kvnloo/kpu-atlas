// Bars & Sinks readout: one honest line per cell, in the same units as the
// sheet. Real crops are calibrated to the checkpoint RMS exactly like
// cropStats(targetRms); synthetic crops show the normalised value the sheet
// shows. "outlier" only at >= 3 sigma.
export const OUTLIER_SIGMA = 3

export function terrainReading(info, targetRms = null) {
  const sigma = Math.abs(info.raw) / (info.rms || 1)
  const signed =
    targetRms && targetRms > 0
      ? (info.raw / (info.rms || 1)) * targetRms
      : info.isInt8
        ? info.raw / 127
        : info.raw
  const digits = targetRms && targetRms > 0 ? 4 : 3
  return {
    kind: info.raw >= 0 ? 'bar' : 'sink',
    text: `${signed >= 0 ? '+' : '−'}${Math.abs(signed).toFixed(digits)}`,
    sigma,
    outlier: sigma >= OUTLIER_SIGMA,
  }
}

export function terrainReadHtml(info, peak, targetRms = null) {
  const r = terrainReading(info, targetRms)
  const lead = peak ? `<em>${r.kind === 'bar' ? 'tallest' : 'deepest'}</em> ` : ''
  return (
    lead +
    `<b>(${info.row}, ${info.col})</b> <span>${r.text}</span>` +
    `<span>${r.sigma.toFixed(1)}σ${r.outlier ? ' · <i>outlier</i>' : ''}</span>`
  )
}
