---
title: "The roofline still explains a lot"
subject: methods
collection: "Models of performance"
type: Note
updated: 2026-12-24
summary: "Speed is limited either by arithmetic or by how fast data arrives."
---

`attainable speed = min(peak compute, bandwidth × operations per byte)`

The original model comes from [Williams, Waterman and Patterson](https://doi.org/10.1145/1498765.1498785). Recent work uses it for design, not just diagnosis: [[codesign-scaling|co-design scaling laws]] combine a roofline with a training-loss model, and [[msa2|MiniMax Sparse Attention 2]] raises arithmetic intensity instead of only removing operations.

## What it misses
A roofline describes a steady rate. It does not show start-up, waiting for a credit, or a long write-back at the end. The recorded KPU run has all three. See [[run-writeback]], [[recorded-evidence]].
