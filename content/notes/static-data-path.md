---
title: "Fixed path, flexible program"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "The array's data path is fixed at design time. The program is broken into blocks that suit it."
---

One L2 row fills one L1 stream buffer, which feeds one lane of a square array. The [execution model](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/01-architecture/kpu-execution-model.md) ties those three sizes together instead of treating them as separate settings.

On 24 December 2026 the model gained support for arrays narrower than a 64-byte transfer, such as a 4 × 4 INT8 array.

For co-evolution this shrinks the search in a useful way. Do not search row width, buffer depth and array size separately. Search array size and program decomposition. See [[solver-and-agent]], [[experiment-joint-sweep]].
