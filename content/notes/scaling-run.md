---
title: "Four times the tiles, 1.5 times the speed"
subject: experiments
collection: "Measured here"
type: Result
updated: 2026-12-24
summary: "The same 128 × 128 matrix multiply took 4,383 cycles on 2 × 2 and 2,858 on 4 × 4."
---

The larger mesh has four times the compute tiles and ran about 1.53 times faster. A small problem leaves less work to spread around, while start-up and data movement remain.

This is one shape under the example schedules, not a scaling law. A larger problem and a fresh mapping could look quite different. See [[mapping-confound]], [[checkerboard]], [[experiment-joint-sweep]].
