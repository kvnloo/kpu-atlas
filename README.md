# KPU Atlas

**Interactive 3D Knowledge Processing Unit (KPU) simulator, first-principles spatial dataflow curriculum, custom-ASIC mission lab, real cycle-accurate trace comparator, and curated research atlas.**

Live site: **https://kvnloo.github.io/kpu-atlas/**

---

## Five Connected Views

1. **3D Chip (`#chip`)** — Explorable Three.js Digital Loom (`loom.glb`) driven directly by a real Stillwater `kpu-sim` cycle-accurate 2×2 execution trace (`3,841` cycles). Click any memory tile, compute array, streamer, router, or DMA channel to inspect its live duty cycle, stall cause, and role.
2. **Learn (`#learn`)** — Five interactive first-principles lessons:
   - *The Energy Wall* — compare Von Neumann cache/DRAM movement against spatial dataflow (`pJ/MAC`).
   - *Credit-Based Dataflow* — step through a 5-stage deterministic pipeline and inject downstream backpressure with zero cache misses.
   - *Hold · Feed · Transform* — explore static memory roles and why output writeback can dominate total runtime.
   - *Posits & Exact Quire* — bit-level `Posit<8,2>` / `Posit<16,1>` vs `FP16` encoder plus a live catastrophic-cancellation demo.
   - *Stack-to-Silicon ASICs* — reallocate die area from dark silicon & caches into tailored mission tiles.
3. **Applications (`#apps`)** — Interactive custom-ASIC mission lab for **Autonomous Drones** (with heatsink hover-mass penalty and flight-endurance simulation), **Warehouse VLA Robots**, **Spatial AR Glasses**, and **LEO Micro-Satellites**, complete with a live SVG Roofline chart and transparent formulas.
4. **Traces (`#traces`)** — Side-by-side cycle-accurate `kpu-sim` L-CA replay across 2×2 and 4×4 meshes showing where analytical L-T2 models miss writeback contention, alongside the 527-run calibration scorecard.
5. **Knowledge (`#knowledge`)** — Interactive Canvas 2D constellation graph indexing 115 curated public KPU notes and papers linked by explicit `[[wikilinks]]`.

---

## Epistemic Provenance

Every panel in KPU Atlas tags its data source so measured simulator traces and analytical teaching models are never conflated:

| Badge | Meaning |
| --- | --- |
| `[KPU-SIM L-CA TRACE]` | Exact cycle-accurate execution traces exported from Stillwater `kpu-sim` (`scene.json`, `activity.json`, `trace-data.json`, 527-run calibration). |
| `[MEASURED BRANES WORKLOADS]` | Hardware benchmark findings across 76 matched FP32 embodied workloads on Jetson Orin Nano, Apple M2, and Ventuno Q. |
| `[PUBLISHED LITERATURE MODEL]` | Horowitz (ISSCC 2014) energy-per-operation scaling & IEEE/Posit Standard 2022 bit-exact arithmetic. |
| `[ANALYTICAL MODEL]` | Parametric battery, thermal, and hover-mass calculators in the Applications & Curriculum labs with transparent formulas. |

---

## Local Development

```bash
npm install
npm test          # Unit tests + knowledge graph integrity + leak scan
npm run build     # Bundles dist/ via esbuild + builds dist/assets/kb.json
npm run verify:e2e # Headless Chrome audit across 1440×900, 768×1024, and 390×844
```

---

## Attribution & License

- Code & site: **MIT License** ([LICENSE](./LICENSE))
- Architecture traces, 3D Digital Loom model (`loom.glb`), and KPU research corpus originate from **Stillwater Supercomputing / Branes AI** (`kpu-sim`) by Dr. E. Theodore L. Omtzigt and collaborators.
