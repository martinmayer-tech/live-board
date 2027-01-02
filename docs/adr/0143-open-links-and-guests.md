---
title: "ADR 0143: A link lets anyone in, with a signed guest token"
summary: "An owner opens a board with one link. Guests get a token from the server, commenters write through it, and named sites may frame the page."
status: "accepted"
component: "sync-server, canvas-web"
version: "0.117.0"
---
# ADR-0143 - A link lets anyone in, with a signed guest token

**Feature:** 0000159-open-links
**Decided by:** agent
**Date:** 2027-01-02T07:15:21Z

## Context

Each person needed an account and an invite, so most visitors never saw a board. A member changed everything or nothing. No other site could show a board.

## Decision

- Each board has one open link at most. Its code holds the id of the link and a signature, so the owner copies it again at any time. The table holds no code.
- The server trades the code, and a password if there is one, for a guest token of 7 days at most. `AGENT_TOKEN_SECRET` signs it. Its type and audience keep it apart from agent tokens.
- A token names the link and its epoch. A new password raises the epoch, and a closed link has no row, so old tokens fail at once. The role comes from the link, never from the token.
- A new link ends after 30 days unless the owner picks another end.
- A person with the role `commenter` has a read-only connection. The server writes their comments, and takes the author from the token.
- No site may frame the page. `VITE_EMBED_ORIGINS` names those that may, and the image build writes them into the nginx settings.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Guest accounts in Keycloak | One kind of token | An account per visit, and someone must delete them | A guest leaves nothing behind |
| The link code as the token | No second token | No name, no end per visit, and the password goes along each time | A token holds the name |
| Check each comment inside the sync messages | No new routes | The server must read each binary change to prove that it holds one comment | One mistake there lets a commenter edit |
| A list of framing sites at run time | No new build | The file system of the image is read-only (ADR-0086) | The other addresses are build settings too |

## Consequences

**Positive:** a whole room enters with one link and a name. A reviewer comments without the right to edit.

**Negative:** comments of a commenter need the server, so they don't work offline. A guest has no voice, since the voice service admits accounts only.

**Risks:** a guest picks any name. "(guest)" after it shows that nobody checked it.
