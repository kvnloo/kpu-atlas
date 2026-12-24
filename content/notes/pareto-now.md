---
title: "Pareto fronts, used honestly"
subject: methods
collection: "Search methods"
type: Note
updated: 2026-12-24
summary: "A design is on the Pareto front when nothing else is better on every goal at once."
---

For a chip, the goals are usually latency, energy, area and accuracy. A single combined score hides the trade.

- Report the front, not only the winner.
- State every constraint that made a design illegal.
- Repeat noisy measurements before removing a point.
- Test the chosen design on workloads the search never saw.

[[sparsecraft|SparseCraft]] compares methods by hypervolume, the area a front covers. [[vla-characterization|Robot workload profiling]] found no setup that won on every target. [[imc-joint|Generalist in-memory design]] optimizes across several workloads rather than one.

See [[held-out-workloads]], [[mapping-confound]].
