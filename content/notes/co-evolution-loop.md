---
title: "The co-evolution loop"
subject: loop
collection: "Core ideas"
type: Note
updated: 2026-12-24
summary: "The machine and its software take turns improving each other, and each accepted change becomes the starting point for the next."
---

A useful loop has five parts:

1. **Propose** a change to the chip, schedule, number format or model.
2. **Map** every workload again, so an old schedule does not hide a better machine.
3. **Run** it in a simulator or on hardware and record what happened.
4. **Check** it with something the proposer cannot edit.
5. **Keep** the change and the lesson.

[[chia|CHIA]] gives this shape a framework, writing design flows as cyclic graphs over simulators, RTL tools and agents. [[rsi-kernel|RSI-Kernel]] shows why the fifth step matters: written lessons made later searches cheaper. [[tensorlift|TensorLift]] closes another gap by deriving a compiler description from changed RTL.

Google reports the loop reaching silicon. A circuit proposed by AlphaEvolve was [integrated into next-generation TPUs](https://deepmind.google/blog/alphaevolve-impact/). Google described it as TPU brains helping design TPU bodies. See [[alphaevolve|AlphaEvolve]].

## For the KPU
kpu-sim can already play the **run** and **record** steps. The missing parts are an automatic remap, a locked checker and a shared store of results: [[run-ledger]], [[evaluator-first]], [[experiment-first-loop]].
