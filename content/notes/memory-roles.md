---
title: "L3 holds, L2 feeds, L1 transforms"
subject: machine
collection: "How it runs"
type: Note
updated: 2026-12-24
summary: "Each memory level has one job, which limits where data may be rearranged."
---

- **L3** holds tiles for reuse and hides DRAM delay.
- **L2** keeps the array supplied. Its data must already be in the right order.
- **L1** turns wide rows into the element streams that enter the array.

This is an [architecture decision from November 2026](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/01-architecture/memory-hierarchy-roles.md). A transpose therefore happens as the block mover writes into L2, not while the array is being fed.

The document gives the reason: at 2 GHz, an array that reads two vectors per clock from a 4 ns memory needs at least 16 reads in flight. Those are the architect's working figures, not a chip specification.

See [[movement-first]], [[static-data-path]].
