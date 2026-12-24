---
title: "Let the agent frame it and the solver solve it"
subject: loop
collection: "Core ideas"
type: Note
updated: 2026-12-24
summary: "Agents are useful for writing the problem. Solvers are better at searching a precise one."
---

[[formulaic|Formulaic]] splits the work this way. [[agen-compiler|AGEN-Compiler]] asks agents to describe a chip once, then lets an analytical core derive each mapping. [[agentnas|AgentNAS]] does the same for model design: the agent creates the slots and ordinary search fills them. [[loom-compiler|Loom]] shows how far the solver half can go without an agent.

## For the KPU
The machine's credits, slots and fixed data path are explicit constraints. That makes scheduling a natural fit for a solver, with an agent proposing new constraint sets or block operators. See [[schedule-as-data]], [[static-data-path]].
