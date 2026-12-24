---
title: "Proving that timing cannot change the answer"
subject: compilers
collection: "Foundations"
type: Note
updated: 2026-12-24
summary: "A dataflow program should give the same result whichever block runs first."
---

[[wavelet|Wavelet]] proves properties of this kind for a compiler. [[rtl-compositional|AssertALL]] combines proof with model checking at the RTL level. These are strong checks because they cover cases a test may never hit.

For the KPU, a useful first property is small: under valid credits, no buffer slot is overwritten before its last reader finishes. See [[credit-flow]], [[evaluator-first]].
