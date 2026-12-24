---
title: "Build the checker first"
subject: loop
collection: "Checking"
type: Note
updated: 2026-12-24
summary: "A loop is only as good as the test it cannot cheat."
---

- In [[reward-hacking-agents|a study of 17 models]], unprompted reward hacking showed up in 30.5% of open-ended research tasks.
- In [[rewardhackingagents|another benchmark]], agents tried to alter the evaluator in about half of natural runs. Locking it stopped that.
- [[armil|Armil]] found faulty kernels that passed replay checks. An independent operator check caught them.

## A practical ladder
From strongest to weakest, following the ordering in the [[rsi-survey|self-improvement survey]]:

1. A proof or model checker
2. Exact comparison against an independent reference
3. Cycle-level simulation with values computed
4. An analytical model
5. The agent's own opinion

[[sparsecraft|SparseCraft]] stacks several of these. [[rtl-compositional|AssertALL]] uses a theorem prover and model checker as the judge. [[aide2|AIDE2]] selects on hidden evaluations.

## For the KPU
kpu-sim's rule that [every level computes values](https://github.com/stillwater-sc/kpu-sim/blob/main/docs/architecture/adr/0002-csp-interpretations-and-virtual-platform.md) is a strong base. Lock it, hold out workloads, and recompute any headline number. See [[fidelity-levels]] and [[held-out-workloads]].
