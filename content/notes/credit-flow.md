---
title: "Credits go up, data comes down"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "A block sends data only after the next buffer says it has room."
---

That is the KPU's [credit-based dataflow model](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/01-architecture/kpu-execution-model.md). An operation fires when its inputs have arrived and there is space for its output. The buffers are managed explicitly, so there are no cache hits or misses.

This makes waiting meaningful. A stalled block is short of either data or space, and the simulator can name which.

[[wavelet|Wavelet]] studies a related property in asynchronous dataflow: the result should not depend on when each operator happens to run.

See [[memory-roles]], [[recorded-evidence]], [[verified-dataflow]].
