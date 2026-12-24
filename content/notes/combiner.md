---
title: "The Combiner"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "The Combiner handles results on their way from the array back to L2."
---

It can merge partial sums, add a bias, apply an activation, rescale values and convert to a block number format. The [design document](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/01-architecture/combiner.md) says it replaces a separate accumulator memory, with partial results living in L2.

The planned block formats are OCP Microscaling, with MXINT8 first and MXFP8 next. That puts two live research questions in one unit: [[accumulation]] and [[microscaling]].
