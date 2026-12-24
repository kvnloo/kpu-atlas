---
title: "MLIR as the meeting point"
subject: compilers
collection: "Foundations"
type: Note
updated: 2026-12-24
summary: "MLIR lets a compiler keep several levels of a program, from tensors down to hardware operations."
---

That suits co-evolution because a hardware change can be handled at the level where it matters. [[tileloom|TileLoom]] uses MLIR to target spatial chips. [[tensorlift|TensorLift]] works upwards from RTL to a tensor-level description. [[mlirbench|MLIRBench]] checks whether language models understand what MLIR programs do.

Start with the [MLIR language reference](https://mlir.llvm.org/docs/LangRef/). See [[schedule-as-data]], [[program-layer]].
