---
title: "Precision can change over time"
subject: numbers
collection: "Formats"
type: Note
updated: 2026-12-24
summary: "The best precision may depend on the step being run, not only the layer."
---

[[vla-rising-precision|A robot accelerator]] raises weights from 2 to 4 bits as the action is refined, because later steps soften earlier errors. [[vla-lowbit-failure|A separate robot study]] gives the warning: rounding one sensitive layer took success from 97 of 100 to zero.

[[mxgemmini|MxGemmini]] can switch format per instruction, which makes such schedules possible in hardware. See [[deadline-work]], [[schedule-as-data]].
