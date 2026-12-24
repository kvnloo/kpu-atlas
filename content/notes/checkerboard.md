---
title: "The checkerboard mesh"
subject: machine
collection: "How it scales"
type: Note
updated: 2026-12-24
summary: "Compute tiles alternate with memory tiles, and neighbouring memory tiles pass data across the chip."
---

A tile can load data once and send it on, rather than have every compute tile return to DRAM. The project has an open request for a [2 × 2 and 4 × 4 checkerboard demo](https://github.com/stillwater-sc/kpu-sim/issues/880) showing activity, traffic and a schedule together.

The [simulation here](https://kpu-traces.vercel.app/) covers the 2 × 2 case. See [[scaling-run]], [[movement-first]].
