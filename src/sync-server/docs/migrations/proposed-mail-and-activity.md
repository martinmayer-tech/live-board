# Migration proposal: news by mail, calls from objects, and activity

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0148, decided by the agent

## Change

Migration 0014 creates these tables:

| Table | Holds |
|-------|-------|
| `mail_people` | the checked address of a person, their choice, and the code of the stop link |
| `board_followers` | the people who hear of each comment on a board |
| `board_activity` | who added, changed, and deleted how many objects, and when |

The table `board_notices` gets the column `mailed_at`, which may be empty. Its check on `kind` takes three more values. The older notices count as mailed, because people have seen them on the home page.

## Why

- A mail goes out once, also with several servers on one database.
- A list of the work has to outlive the process that saw it.

## Destructive operations

None. The check on `kind` allows every value that it allowed before.
