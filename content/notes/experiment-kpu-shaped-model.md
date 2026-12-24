---
title: "Experiment: a model shaped for the KPU"
subject: experiments
collection: "Proposed next"
type: Experiment
updated: 2026-12-24
summary: "**Question:** at the same parameter count and simulated latency, does a block-regular model reach better accuracy?"
---

Start with a very small transformer. Fix the data and training budget. Compare a standard version with one using KPU-sized blocks and shorter dependencies. Repeat each with several random seeds.

**Success:** lower held-out loss at equal or lower simulated latency, in every seed.

**Status:** proposed, not run. See [[hardware-shaped-models]], [[codesign-scaling|co-design scaling laws]].
