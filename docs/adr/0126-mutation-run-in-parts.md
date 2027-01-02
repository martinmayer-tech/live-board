---
title: "ADR 0126: The mutation run of the page in parts"
summary: "Three CI jobs share the files of canvas-web, and one job gives the score of them all."
status: "accepted"
component: "canvas-web"
version: "0.103.0"
---
# ADR-0126 - The mutation run of the page in parts

**Feature:** 0000142-touch-and-trackpad
**Decided by:** agent
**Date:** 2026-12-31T16:10:36Z

## Context

ADR-0082 gives each mutation job 30 minutes. The run of `canvas-web` reached the limit on one pull request, and took 29 minutes 53 seconds on a later one. Faster tests helped, but each feature adds mutants.

## Decision

- `mutation-parts.ts` splits the files that the config mutates into parts of about equal size. The same files always give the same parts.
- App CI runs three parts in jobs beside each other. Each one keeps the 30-minute limit, and uploads its report.
- The job `mutation-score` counts the mutants of all reports, and fails below the floor in `stryker.config.json`.
- It also fails when a report is missing, empty, unfinished, or holds a file of another part.
- `pnpm run mutation` still runs the whole package on one machine.

### Later change

On 2027-01-02, one part of `canvas-web` reached the limit again, and `board-model` took 28 minutes. App CI now runs six parts of `canvas-web` and three of `board-model`. The jobs `mutation-model-part` and `mutation-model-score` hold the second package. The floors stay the same.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A longer limit | One line | Each pull request waits longer, and the run keeps growing | It moves the problem |
| Leave out mutants that rerun every test | A large cut | Text and tables lose their check | It weakens the gate |
| A nightly run | No wait | A drop lands before anyone sees it | ADR-0082 rejects it for the page |
| A floor for each part | No last job | A floor per part changes with each new file | One score keeps its meaning |

## Consequences

**Positive:** the run takes about a third of the time, and a fourth part needs two small edits.

**Negative:** four checks replace one, so the ruleset names them.

**Risks:** one part can hold most of the slow mutants. The time of each job shows it.
