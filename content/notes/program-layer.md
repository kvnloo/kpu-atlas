---
title: "One program, several ways to run it"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "A KPU program describes communicating processes and the tiles they exchange."
---

The project calls this layer CSP, for communicating sequential processes. A [September 2026 decision](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/architecture/adr/0002-csp-interpretations-and-virtual-platform.md) made the point precise: CSP is the program, not one particular simulator.

This matters for a loop. The same program can be screened cheaply and then confirmed in detail, without rewriting it. See [[fidelity-levels]], [[schedule-as-data]].
