---
title: "Move less before multiplying faster"
subject: machine
collection: "How it scales"
type: Note
updated: 2026-12-24
summary: "On many current workloads, the wait for data matters more than the arithmetic."
---

[[vla-bottleneck|Robot-model profiling]] found a memory-bound phase taking up to 75% of latency. [[xdna-flashattention|FlashAttention on XDNA]] doubled throughput by keeping scores in local memory. [[pipeline-native|Pipeline-Native Transformers]] changes the model itself to cut critical-path traffic.

In the recorded KPU run, the arrays finish about 40% of the way through. More arithmetic alone would not remove the remaining write-back. See [[run-writeback]], [[roofline-now]].
