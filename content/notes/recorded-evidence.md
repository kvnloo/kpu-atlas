---
title: "Traces give the search a reason"
subject: methods
collection: "Fair tests"
type: Note
updated: 2026-12-24
summary: "A final cycle count says a design was slow. A trace can say what it waited for."
---

[[tracedse|TraceDSE]] and [[beacon|Beacon]] feed traces or detailed reports back into the search. [[dfit|DFIT]] argues that dataflow chips need better instrumentation because they expose so little by default.

kpu-sim is moving quickly here. As of December 2026 its [array record](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/02-simulation/aflow-format.md) includes the conditions each stream command waited on and the accesses each L2 bank port served.

See the [recorded run](https://kpu-traces.vercel.app/), [[run-ledger]], [[credit-flow]].
