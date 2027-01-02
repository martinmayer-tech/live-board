---
title: "Scope: sync-server"
summary: "Defines what sync-server includes, excludes, and defers."
---
# Scope

## In scope

- A Hocuspocus server on the port set by `PORT`.
- Board name checks in `onAuthenticate`.
- A `GET /healthz` endpoint.
- JSON logs for connect, disconnect, refusal, start, and stop.
- A Docker image and the `sync-server` Compose service.
- Storage of each board in PostgreSQL.
- Access token checks on each connection.
- Stamped cursor presence on Yjs awareness.
- A rate cap on awareness updates per connection.
- Tickets for the voice space of a board, and the end of voice for a removed person (0000121).
- Agent tokens: the issue, list, and revoke routes, and agent connections within their scope (0000030).
- The agent note routes and event stream under `/api/v1/boards/{id}` (0000031).
- Board owners, members, and one-time invites, with a membership check on every way into a board (0000095).
- The pictures of each board, for its members (0000138).
- A new owner for a board, chosen by the present one (0000150).
- Older versions of each board, for its members (0000149).
- A notice for each person whom a comment names or answers (0000153).
- The templates that each person keeps for themselves (0000155).
- The list of a person's boards with their titles, and the role `viewer` (0000139).
- Deleted boards, and the erase of their contents after 30 days (0000143).
- Every object and comment of a board for agents, in batches (0000140).
- Recorded walks through each board, with a voice (0000162).
- The contents of a board for its members, for a backup (0000168).
- The videos and sounds of each board, and previews of web pages (0000169).
- News by mail, names on objects, followed boards, and who did what (0000164).
- Spaces, stars, the bin, and the search over boards (0000163).
- An open link per board, guests with no account, and comments for people who can't edit (0000159).

## Out of scope

- Sign-in pages and a token page.
- Presence for REST agents, and note resize and colour changes over HTTP.
- Audio, voice states, and relays for voice.
- Storing presence.
- Note deletion.
- Roles other than owner, member, commenter, and viewer.
- Rendering the board.

## Deferred

- A storage quota per person across boards.
