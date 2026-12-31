---
title: "ADR 0120: Pictures beside the document"
summary: "`sync-server` keeps each picture under the hash of its bytes. The board document holds the hash alone."
status: "accepted"
component: "sync-server"
version: "0.99.0"
---
# ADR-0120 - Pictures beside the document

**Feature:** 0000138-pictures-and-export
**Decided by:** agent
**Date:** 2026-12-31T09:09:25Z

## Context

People paste screens, photos, and sketches. A board document has a limit of 4 MiB, and each page loads it whole. One photo can weigh more than that.

## Decision

- `POST /api/v1/boards/{id}/pictures` stores a picture and answers with the SHA-256 hash of its bytes. `GET` on that hash returns it.
- Only members reach either route. An agent token gets 401.
- The server reads the type from the first bytes. It takes PNG, JPEG, GIF, and WebP, and never SVG, which can hold scripts.
- A picture weighs at most 5 MiB, and the pictures of a board 200 MiB. The page makes a larger one smaller first.
- An `image` element holds the hash, a place, a size, and words for people who can't see it.
- The page fetches pictures with the person's token and shows them from memory, so the policy gains `blob:` for images alone.
- A board file in JSON carries its pictures, since a hash means nothing on another board.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Pictures inside the document | No new route | A few photos fill the board | The limit is 4 MiB |
| Object storage | Cheap for large files | One more service to run and guard | PostgreSQL holds boards already |
| Addresses of pictures on the web | No storage | Shows each visitor to another site, and links die | Privacy |

## Consequences

**Positive:** the same picture twice takes the space of one, and browsers may keep it for good.

**Negative:** a deleted picture stays in the database, since undo or a restored board may need it. A paste from another board shows an empty box.

**Risks:** database backups grow. The limit of each board holds that in check.
