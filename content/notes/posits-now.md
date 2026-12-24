---
title: "Where posits stand now"
subject: numbers
collection: "Formats"
type: Note
updated: 2026-12-24
summary: "Posits put more precision near one and less at the extremes."
---

They remain an active research option. [[flexposit|FlexPosit]] reports near-FP16 language-model accuracy with weights under 5 bits on average. [[euler-adas|EULER-ADAS]] builds a posit engine with a shared quire path and is open about the encoding cost.

Commercial 4-bit work has concentrated on block-scaled floating point, covered in [[microscaling]]. A fair KPU comparison should use equal storage, a stated accumulator and the full cost of encoding.

Stillwater's [Universal library](https://github.com/stillwater-sc/universal) and [MTL5](https://github.com/stillwater-sc/mtl5) make such tests practical in software first. See [[experiment-accumulator]].
