---
title: "ADR 0117: A session in the board"
summary: "The timer, private writing, votes, and the leader live in two shared maps. Each page hides what isn't for its person."
status: "accepted"
component: "board-model"
version: "0.96.0"
---
# ADR-0117 - A session in the board

**Feature:** 0000135-workshop-tools
**Decided by:** agent
**Date:** 2026-12-31T08:43:05Z

## Context

A facilitator needs a timer, private writing, votes, and one shared view. Each of them must reach everyone, and must last through a reload. The server only relays and stores the document. It can't show each person a different one.

## Decision

- A `session` map holds the timer, the round of private writing, the vote, and the leader. A `ballots` map holds one count for each person and item.
- A timer stores the time when it ends, so nobody writes while it runs.
- During private writing, a new item carries a mark of its round and writer. Other pages cover the text and lock the item. The mark is a short hash, so it shows no name.
- A page shows only the person's own dots until the vote ends.
- Every page drops dots past the limit in the same order, so a page that cheats gains nothing.
- The presence of a person carries the view they see. A follower shares none, so two people can't chase each other.
- Undo leaves the session alone.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Hide private text on the server | Nobody can read it early | The server must edit each update for each person | A large change to the sync path, for a workshop aid |
| Encrypt private text | Hides it from other pages | A lost key loses the text | Losing ideas is worse than an early look |
| Keep the session in presence | No history | A reload loses the vote | A vote must last |

## Consequences

**Positive:** the server doesn't change, apart from the view in the presence.

**Negative:** private writing and open votes are a courtesy, not a secret. A person with the tools of a developer, or an agent, can read them.

**Risks:** a computer with a wrong clock shows a wrong time on the timer.
