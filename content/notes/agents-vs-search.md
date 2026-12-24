---
title: "What agents can and cannot do yet"
subject: loop
collection: "Limits"
type: Note
updated: 2026-12-24
summary: "Agents are good at building and searching. The evidence for independent architectural judgment is weaker."
---

- [[agentdse|AgentDSE]] matched or beat other methods with up to 100x fewer simulator calls.
- [[archeval-v1|ArchEval v1]] found agents to be better coders than architects. None beat the human-improved baselines in more than half its runs.
- [[archeval-v05|ArchEval v0.5]] found that performance falls when the simulator harness is removed.
- [[autoturing|AutoTuring]] found that meaningful names help, but a critic loop makes up most of the difference.
- [[hsco-bench|HSCO-Bench]] found full system integration hard for current models.

These results use different tasks, models and budgets, so they do not add up to one ranking.

**Working rule:** use an agent when each run is expensive and leaves a readable trace. Compare it with random and conventional search at the same budget. See [[solver-and-agent]], [[human-role]].
