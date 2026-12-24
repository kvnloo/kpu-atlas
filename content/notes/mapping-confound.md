---
title: "Better chip or better mapping?"
subject: methods
collection: "Fair tests"
type: Note
updated: 2026-12-24
summary: "A new design can look better only because someone found it a better schedule."
---

Change the hardware, and the best tile sizes and order may change too. Reusing the old mapping punishes the new design. Tuning only the new design flatters it.

[[agen-compiler|AGEN-Compiler]] tackles this by deriving mappings for every candidate with the same machinery. [[accelforge|AccelForge]] includes fast mappers for the same reason.

**Rule:** remap every design with the same method and the same budget, then report both the old-map and best-map results. See [[scaling-run]], [[experiment-joint-sweep]].
