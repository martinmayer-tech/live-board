# Migration proposal: spaces, stars, the bin, and a digest of each board

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0147, decided by the agent

## Change

Migration 0013 creates these tables:

| Table | Holds |
|-------|-------|
| `spaces` | the id and the name of each space |
| `space_members` | the people of each space, with a role |
| `space_invites` | open invites, as the hash of each code |
| `space_boards` | the space of a board, one at most |
| `board_stars` | the boards that a person marked |

The view `board_access` gives the role of each person on each board. It takes the higher one of their own role and their role through a space.

The table `board_documents` gets three columns that may be empty. `sketch` holds a small drawing, and `words` holds the text of the objects. `word_items` names the object of each line.

The table `board_deletions` gets two columns that may be empty. `people` and `space` say who gets a board back.

## Why

- The home page lists many boards, so it can't open each one for a picture or a search.
- A space changes the access to many boards at once. A view keeps that in one place.

## Destructive operations

None.
