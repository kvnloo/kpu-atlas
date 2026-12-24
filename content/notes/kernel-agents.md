---
title: "Agents that write kernels"
subject: compilers
collection: "Agents"
type: Note
updated: 2026-12-24
summary: "Agents can now tune expert kernels, but they need knowledge of the particular chip."
---

[[artisan|ARTISAN]] learns by comparing its work with a few expert kernels. [[cake|CAKE]] gives agents a typed schedule language with a verifier. [[npu-kernel-loop|A new-NPU case study]] had the loop measure the chip and build its own guide. [[kernelgenbench|KernelGenBench]] tests across six platforms.

[[agen-compiler|AGEN-Compiler]] asks a different question: why write each kernel when an agent can help build the compiler? For the KPU, that is the more reusable target. See [[search-memory]], [[solver-and-agent]].
