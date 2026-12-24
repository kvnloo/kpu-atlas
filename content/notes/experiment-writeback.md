---
title: "Experiment: overlap the write-back"
subject: experiments
collection: "Proposed next"
type: Experiment
updated: 2026-12-24
summary: "**Question:** can results leave while later tiles are still computing?"
---

Try earlier result release, different tile orders and different output slot counts. Measure total cycles, DRAM activity and the causes of each stall.

**Watch for:** moving traffic earlier may starve the inputs. A shorter tail is useful only if the full run gets faster.

**Status:** proposed, not run. See [[run-writeback]], [[credit-flow]], [[combiner]].
