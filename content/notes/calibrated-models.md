---
title: "A simulator needs an error bar"
subject: methods
collection: "Models of performance"
type: Note
updated: 2026-12-24
summary: "A fast model is useful once you know how wrong it tends to be."
---

[[scalesim-tpu|SCALE-Sim TPU]] compares simulated matrix multiplies with a real TPU v4. [[tokensim|TokenSimV3]] reports its error against production clusters. [[accelforge|AccelForge]] offers an independent modelling framework.

kpu-sim's design has [each finer level calibrate the coarser one](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/architecture/adr/0002-csp-interpretations-and-virtual-platform.md). That checks levels against each other. It does not replace a comparison with RTL or silicon.

Until that exists, describe results as simulated cycles, not hardware performance. See [[fidelity-levels]], [[experiment-second-model]].
