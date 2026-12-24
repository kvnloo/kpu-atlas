---
title: "Experiment: the smallest honest loop"
subject: experiments
collection: "Proposed next"
type: Experiment
updated: 2026-12-24
summary: "**Question:** can an automated loop find a faster legal schedule than the current example, without touching the checker?"
---

1. Freeze kpu-sim, the value checks and four public shapes. Keep two shapes hidden.
2. Let each method change only block size, tile order and buffer allocation.
3. Compare random search, a solver and an agent with the same number of cycle-level runs.
4. Record every trial, including illegal ones.

**Success:** at least 10% fewer cycles on both hidden shapes, with every value check passing.

**Status:** proposed, not run. See [[co-evolution-loop]], [[evaluator-first]], [[agents-vs-search]].
