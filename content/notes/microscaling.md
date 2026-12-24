---
title: "Microscaling and 4-bit formats"
subject: numbers
collection: "Formats"
type: Note
updated: 2026-12-24
summary: "A small group of numbers shares one scale, so each number can use very few bits."
---

The [OCP Microscaling specification](https://www.opencompute.org/documents/ocp-microscaling-formats-mx-v1-0-spec-final-pdf) defines the MX family. NVFP4 is a related 4-bit format with smaller groups and finer scales.

- [[nvfp4-pretraining|NVFP4 pretraining]] brought 4-bit formats into large-model training.
- [[mxfp4-recipes|MXFP4 for inference]] shows that recipes do not transfer cleanly between formats.
- [[great-inversion|The Great Inversion]] explains why shared scales reward evenly sized values.
- [[four-over-six|Four Over Six]] improves how some blocks are scaled.
- [[mxgemmini|MxGemmini]] supports 25 format pairings in one processing unit.
- [[tensorbridge|TensorBridge]] brings NVFP4 weights to older GPUs.

For the KPU, the format conversion belongs in the [[combiner]]. See [[accumulation]].
