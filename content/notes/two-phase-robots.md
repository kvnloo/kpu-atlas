---
title: "Robot models have two personalities"
subject: workloads
collection: "Embodied AI"
type: Note
updated: 2026-12-24
summary: "Many vision-language-action models run a compute-heavy phase, then a memory-bound one."
---

[[vla-two-phase|Cross-accelerator profiling]] found the pattern across devices. [[vla-bottleneck|A Jetson study]] measured the action phase at up to 75% of latency. [[vla-pim|VLA-PIM]] splits the phases across a GPU and memory-side compute. [[vla-rising-precision|Rising precision]] reduces how many weight bits the action phase moves.

A useful KPU test needs both phases. A single large matrix multiply represents only the first. See [[deadline-work]], [[movement-first]].
