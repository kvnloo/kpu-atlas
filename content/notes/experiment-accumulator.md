---
title: "Experiment: compare the sum, not only the format"
subject: experiments
collection: "Proposed next"
type: Experiment
updated: 2026-12-24
summary: "**Question:** for equal storage, which choice of input format and accumulator gives the best accuracy for its cost?"
---

Test MXINT8, MXFP8 and an 8-bit posit. Pair each with a narrow accumulator, a wide one and an exact reference. Use a matrix multiply, a robot action step and a small factorization.

Report task error, storage and accumulator width. Leave area and energy blank until synthesis provides them.

**Status:** proposed, not run. See [[accumulation]], [[posits-now]], [[physical-cost]].
