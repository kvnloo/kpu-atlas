---
title: "One ledger for every run"
subject: methods
collection: "Fair tests"
type: Note
updated: 2026-12-24
summary: "Put each run in one table before asking an agent to explain it."
---

[[coco|Coco]] registers simulation sweeps in a common database so every quoted number has a source. A KPU run needs at least:

| Field | Why |
|---|---|
| simulator commit | behaviour changes daily |
| machine description | mesh, array, buffers, clocks |
| program and shape | the actual work |
| mapping method and budget | avoids unfair comparisons |
| number format and accumulator | affects results |
| cycles, busy time and wait causes | the outcome and the reason |
| checks passed | whether it counts |

See [[search-memory]], [[evaluator-first]], [[mapping-confound]].
