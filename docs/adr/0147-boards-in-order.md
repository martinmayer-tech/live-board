---
title: "ADR 0147: A space lends its roles to its boards, and each store writes a digest"
summary: "A view joins both ways into a board. The server keeps a sketch and the words of each board for the home page and the search."
status: "accepted"
component: "board-model, canvas-web, sync-server"
version: "0.121.0"
---
# ADR-0147 - A space lends its roles to its boards, and each store writes a digest

**Feature:** 0000163-boards-in-order
**Decided by:** agent
**Date:** 2027-01-02T08:31:45Z

## Context

A group shared each board one by one. A person found a board by its title alone, and a deleted board was gone.

## Decision

- A space has people with roles, boards, and templates. A board is in one space at most.
- The role of a person on a board is the higher one of their own role and their role in the space. The view `board_access` holds this rule for every check.
- Nobody owns a board through a space. The owner of a space edits its boards.
- Only the owner of a board puts it in a space. They or the owner of the space take it out.
- After each change, every server checks its open connections again.
- With each store, the server writes a sketch and the words of the board. Private writing stays out of both.
- The search compares words in the database, over the boards that the person can open. The words travel in the body of the request.
- A deletion keeps the people and the space for 30 days, so the bin gives the roles back. Invites and the open link stay void.
- Tests that build the page and measure it stay out of mutation runs. Stryker enlarges the code, so the size says nothing there. The unit tests still hold them.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Copy the people of a space to each board | One table to read | Two lists that drift apart | A view can't drift |
| Send a picture from the page | It looks like the board | Each page uploads, and private notes could show | The server knows what is private |
| A full-text index | Fast over many boards | One language for each index, and whole words only | A person has a few hundred boards |
| Boards in several spaces | More freedom | A person can't tell who gets in | One space is clear |

## Consequences

**Positive:** one invite opens all boards of a team. A person finds a word on any board.

**Negative:** the search doesn't find a word written with other accents.

**Risks:** a space opens a board to many people. The list of people names everyone who comes through the space.
