---
title: "What is a KPU?"
subject: machine
collection: "Start here"
type: Note
updated: 2026-12-24
summary: "A KPU, or Knowledge Processing Unit, is Stillwater's accelerator design for matrix-heavy work. Data arriving, not a list of instructions, decides when each part runs."
---

The design studied here is simulated in the open [kpu-sim](https://github.com/stillwater-sc/kpu-sim) project. Compute tiles sit beside memory tiles, and blocks of data move between them under explicit limits.

## Four good ways in

1. **See it run:** [watch one matrix multiply](https://kpu-traces.vercel.app/), then read [[run-writeback]].
2. **Understand the machine:** [[credit-flow]], [[memory-roles]], [[static-data-path]].
3. **Follow the research:** [[co-evolution-loop]], [[evaluator-first]], [[agents-vs-search]].
4. **Pick something to test:** [[experiment-first-loop]].

## How to read this atlas

Each dot is one entry. Lines are links written in the notes. Paper entries summarize the abstract and link to the source. Experiments marked **proposed** have not been run.
