---
title: "ADR 0128: The mutation run of the server in parts"
summary: "Six nightly jobs share the files of sync-server, one job gives the score, and a newer commit stops the run of an older one."
status: "accepted"
component: "sync-server"
version: "0.105.0"
---
# ADR-0128 - The mutation run of the server in parts

**Feature:** 0000144-steady-checks
**Decided by:** agent
**Date:** 2026-12-31T20:26:57Z

## Context

The nightly mutation run of `sync-server` has a limit of 180 minutes. On 2026-12-31, five runs overlapped after five merges, and two of them stopped at the limit without a score. The others took 169 to 176 minutes.

## Decision

- The script of ADR-0126 moves to `.github/scripts/`, and both packages use it.
- Six jobs share the files of `sync-server`. Each one stops after 120 minutes.
- One job gives the score of all six, against the present floor of 66%.
- A newer commit on `main` stops the run of an older one. The newest commit holds the older changes, so its score covers them.
- Tests that waited for the two-second store pause now set a pause of 300 ms.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A longer limit | One line | GitHub stops a job after 6 hours, and the run keeps growing | It moves the problem |
| Run it on each pull request | A drop shows before the merge | Six more long jobs on each change | ADR-0082 keeps slow runs off pull requests |
| Leave the run of each commit | A score for each merge | Runs pile up and slow each other | The newest score is the one that counts |

## Consequences

**Positive:** the run has room to grow, and a seventh part needs two small edits.

**Negative:** several merges in a row leave one score, for the last of them.

**Risks:** `server.ts` fills one part by itself. If it nears the limit, the file needs a split.
