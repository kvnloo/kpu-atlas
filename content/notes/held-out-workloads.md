---
title: "Keep some workloads hidden"
subject: methods
collection: "Fair tests"
type: Note
updated: 2026-12-24
summary: "A loop will specialize to whatever it can see."
---

[[sparsecraft|SparseCraft]]'s transfer tests show its designs specialize to their workload. [[imc-joint|Joint in-memory design]] searches across a basket to reduce that effect. [[aide2|AIDE2]] checks its gains on held-out benchmarks.

A small starting basket for the KPU:

- large dense matrix multiply
- small matrix multiply, where start-up costs dominate
- one robot action-head step
- a small LU or Cholesky factorization
- a transpose, which is mostly movement

Hide at least one shape and one operator from the search. See [[deadline-work]], [[pareto-now]].
