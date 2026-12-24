---
title: "Models shaped by the machine"
subject: models
collection: "Architecture"
type: Note
updated: 2026-12-24
summary: "Removing operations helps only if the machine becomes faster as a result."
---

[[msa2|MiniMax Sparse Attention 2]] was designed around the matrix unit and memory movement. [[sparse-moe|Sparse-quantized experts]] uses sparsity patterns the chip already supports. [[pipeline-native|Pipeline-Native Transformers]] changes layer dependencies to suit memory bandwidth. [[codesign-scaling|Co-design scaling laws]] estimate accuracy and latency together.

**A KPU-shaped model** would favour regular block sizes, high reuse and few long-distance dependencies. That is a hypothesis to test, not a result. See [[experiment-kpu-shaped-model]], [[roofline-now]].
