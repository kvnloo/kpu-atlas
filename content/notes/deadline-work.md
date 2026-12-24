---
title: "A robot cares about the deadline"
subject: workloads
collection: "Embodied AI"
type: Note
updated: 2026-12-24
summary: "A late answer can be worse than a slightly less accurate one."
---

[[vla-characterization|Closed-loop profiling]] shows that overlapping inference with movement trades accuracy, speed and energy. [[deltoris|Deltoris]] uses similarity between control steps to do less work. [[vla-lowbit-failure|Low-bit failures]] show that task success must be checked directly.

Branes' [embodied AI workloads](https://github.com/branes-ai/embodied-ai-workloads) set out typical rates:

| Work | Typical rate |
|---|---|
| Policy and perception | 10 to 30 Hz |
| Predictive control | 100 Hz to 1 kHz |
| State estimation | 100 to 400 Hz |
| Pose-graph solve | 1 to 10 Hz |

Report the slowest runs as well as the average. See [[held-out-workloads]], [[two-phase-robots]].
