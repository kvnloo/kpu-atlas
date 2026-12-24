---
title: "The arrays finish long before the job"
subject: experiments
collection: "Measured here"
type: Result
updated: 2026-12-24
summary: "On this run, computing ends about 40% of the way through. Most of what remains is moving results to memory."
---

**Setup:** INT8, 128 × 192 multiplied by 192 × 128, on a 2 × 2 mesh with 64 × 64 arrays. **Total:** 3,841 cycles in kpu-sim's cycle-level model.

Each array is busy for 633 cycles, or 16% of the run. [Watch the recording](https://kpu-traces.vercel.app/).

This describes one workload and one schedule. It is not a general measure of KPU efficiency. The obvious follow-up is whether write-back can overlap more of the computation. See [[movement-first]], [[experiment-writeback]].
