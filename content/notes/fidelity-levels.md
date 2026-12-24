---
title: "Four levels of detail"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "The simulator can treat a tile move as one step or follow every protocol event."
---

| Level | Detail | Best question |
|---|---|---|
| L-B | whole block move | Is the answer right? |
| L-T1 | one timed tile move | Does the order work with limited buffers? |
| L-T2 | individual reads and writes | Where is the bottleneck? |
| L-CA | each cycle | What exactly happened? |

The [model's rule](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/architecture/adr/0002-csp-interpretations-and-virtual-platform.md) is that every level computes values, not only timing.

Use the cheap levels to reject bad ideas and L-CA to confirm survivors. See [[calibrated-models]], [[evaluator-first]].
