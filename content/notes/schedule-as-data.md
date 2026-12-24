---
title: "Treat the schedule as something to solve"
subject: compilers
collection: "Scheduling"
type: Note
updated: 2026-12-24
summary: "On a dataflow chip, placement and movement are visible, so software can reason about them before running."
---

[[loom-compiler|Loom]] turns hardware limits into constraints and solves the schedule. [[taulang|TauLang]] writes time into the language. [[aiehalide|AIEHalide]] finds a layout that fits before ranking speed. [[tileloom|TileLoom]] brings existing tile programs to spatial chips. [[spmw|SPMW]] keeps the grid visible during compilation.

The shared idea is to keep the machine's structure in view. Flattening it too early makes the compiler rediscover what the programmer already knew.

See [[program-layer]], [[solver-and-agent]], [[static-data-path]].
