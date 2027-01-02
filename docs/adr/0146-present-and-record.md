---
title: "ADR 0146: A talk plays on every page, and a walk records the view and a voice"
summary: "Frames hold notes and an order, a talk is one session field, and recorded walks live in a table of their own."
status: "accepted"
component: "board-model, canvas-web, sync-server"
version: "0.120.0"
---
# ADR-0146 - A talk plays on every page, and a walk records the view and a voice

**Feature:** 0000162-present-and-record
**Decided by:** agent
**Date:** 2027-01-02T08:04:45Z

## Context

Frames played on one page only, in the order of their places. A person who missed a meeting had no way to hear it explained.

## Decision

- A frame holds the notes of the speaker, a place in the order, and a mark that keeps it out of the talk.
- The notes, the next slide, and the time show in a window of their own. The page draws into that window, so its security policy stays the same.
- A talk is one field of the session root: the connection of the presenter, and the frame that shows. Each page draws the slide itself. A talk without its presenter shows nothing.
- A walk is a list of views and pointer places, with up to ten steps a second. The browser adds the voice as a sound file.
- Walks live in the table `board_walks`. A board holds 20 walks, each with 5 minutes and 8 MiB at most.
- The author or the owner deletes a walk. The erase of a deleted board takes its walks along.
- The page draws the QR code of an open link itself with `uqr`, so no other service learns the link.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Record the screen as a video | It plays anywhere | Large files, and a screen permission | Steps are small and stay sharp at any size |
| Walks in the board document | No new route | The sound would go to each page | The board has a size cap |
| Share the screen for a talk | Shows anything | Needs the voice service, and blurs text | Each page has the board already |
| Record the camera too | A face helps | Much more data, and a new permission | A later feature can add it |

## Consequences

**Positive:** a person presents to a room, and to people who come later.

**Negative:** a walk shows the board as it is when it plays. Work that moved since then is no longer where the voice says.

**Risks:** a browser may not play the sound format of another one. The walk then plays without its voice, and the page says so.
