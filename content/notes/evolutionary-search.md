---
title: "Evolutionary search with code"
subject: methods
collection: "Search methods"
type: Note
updated: 2026-12-24
summary: "Keep a population of working designs, change them, score them and breed from the best."
---

[[alphaevolve|AlphaEvolve]] uses language models to propose the code changes. [[agentic-architect|Agentic Architect]] applies the idea to processor policies, and [[physical-evolution|physically constrained evolution]] adds hardware limits to model compression. [[rl-asic|Reinforcement learning]] is another route when the choices form a sequence.

**Use it when** candidates are cheap to test and the score is hard to game. **Avoid it when** each run takes hours or the evaluator is weak. A diverse population matters because the best next idea may come from a design that is not currently winning.

See [[evaluator-first]], [[pareto-now]], [[agents-vs-search]].
