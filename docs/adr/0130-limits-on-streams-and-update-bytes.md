---
title: "ADR 0130: Limits on streams and update bytes"
summary: "One feed serves all event streams of a board, slow readers skip lists, and each person has caps on streams and on update bytes."
status: "accepted"
component: "sync-server"
version: "0.106.0"
---
# ADR-0130 - Limits on streams and update bytes

**Feature:** 0000145-lighter-server
**Decided by:** agent
**Date:** 2026-12-31T20:54:59Z

## Context

Each event stream built the full note list for itself, up to ten times a second. A person with 50 tokens could hold 250 streams. A reader that never read left whole lists in memory. A person could also send a full board again without end, and the server measured each copy.

## Decision

- One feed per board builds the message once in each window of 100 ms, for every stream.
- A stream with more than 1 MiB unread gets no list. Once it has read them, it gets the latest one.
- All tokens of one person hold at most 25 open streams. The next upgrade gets 429 `too-many-streams`.
- The updates of one person may hold 32 MiB in 10 seconds, over all connections. The next one closes the board connection with `sync-rate-limited`.
- With auth off, everyone shares one id, so the caps per person stay out.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A byte cap per connection | Small | A person opens 32 connections | The cap per person covers them all |
| Count only bytes that the board holds already | People who add much meet no cap | One new note in a full copy passes it | It leaves the gap open |
| Streams that carry changes only | Small messages | Each agent has to keep state | The list is what agents rely on |

## Consequences

**Positive:** the cost of a change no longer grows with the number of streams that build a list.

**Negative:** an agent that reads slowly misses lists between two others.

**Risks:** 32 MiB is eight boards at the size cap. A person who brings more offline boards back at once waits for the next window.
