---
title: "Data Contract: sync-server"
summary: "Defines the precise schema and relationships of data owned by this component."
status: "active"
version: "0.5.0"
---
# Data Contract - sync-server

**Component:** sync-server
**Feature:** 0000002-board-persistence
**Owner:** sync-server
**Schema Version:** 0.5.0

> This is the authoritative schema definition for this component's data. `board-model` defines the shape in code.

## Tables

Each board is one Yjs document. PostgreSQL stores its encoded state in `board_documents` (ADR-0005).

### Table `board_documents`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| name | text | no | none | primary key, a board name `board:{id}` |
| state | bytea | no | none | a Yjs update that holds the whole board |
| updated_at | timestamptz | no | `now()` | set on each store |
| title | text | no | `''` | a copy of the title inside `state` |

**Indexes:**
- Primary key on `name`.

### Table `board_history_archive`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | bigserial | no | sequence | primary key |
| name | text | no | none | a board name `board:{id}` |
| state | bytea | no | none | the stored state that a history reset replaced |
| archived_at | timestamptz | no | `now()` | set on insert |

**Indexes:**
- Primary key on `id`.
- `board_history_archive_name` on `(name, archived_at)`.

A history reset writes the archive row and the new `board_documents` state in one transaction (ADR-0077, ADR-0078). An operator restores a board by copying an archived state back by SQL. The same transaction trims the board's rows (ADR-0095). It keeps the 3 newest rows, and the last row of each of the 7 latest UTC days with a reset. A board holds at most 9 rows of up to 4 MiB.

### Table `schema_migrations`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | text | no | none | primary key, a four-digit migration id |
| applied_at | timestamptz | no | `now()` | none |

### Yjs root `notes` (`Y.Map<Y.Map>`)

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| key | string | no | random id | 1 to 64 characters of `[A-Za-z0-9_-]` |
| x | number | no | none | finite |
| y | number | no | none | finite |
| w | number | no | 200 | finite, 40 to 2000 |
| h | number | no | 120 | finite, 40 to 2000 |
| text | Y.Text | no | empty | at most 2,000 characters |
| colour | string | no | `#ffe58a` | matches `^#[0-9a-f]{6}$` |

**Indexes:**
- The map key is the note id.

**Relationships:**
- None.

### Table `agent_tokens`

One record per agent token (ADR-0022). The table never holds a token.

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key, the token's `jti` |
| owner_id | text | no | none | the Keycloak subject of the person who issued it |
| name | text | no | none | 1 to 64 printable characters |
| boards | text[] | no | none | 1 to 20 unique ids matching `^[a-z0-9-]{1,64}$` |
| access | text | no | none | `read` or `write` |
| created_at | timestamptz | no | `now()` | none |
| expires_at | timestamptz | no | none | at most 90 days after `created_at` |
| revoked_at | timestamptz | yes | none | set once by a revoke |

**Indexes:**
- Primary key on `id`.
- `agent_tokens_owner_id` on `owner_id`.

**Retention:** the daily clean-up deletes a record 30 days after `expires_at` (ADR-0141). A token without a record opens nothing.

### Table `board_members`

One row per person on a board (ADR-0093).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `user_id` |
| user_id | text | no | none | the Keycloak subject of the person |
| name | text | no | none | the person's name when they joined |
| role | text | no | none | `owner`, `member`, `commenter`, or `viewer` |
| added_at | timestamptz | no | `now()` | none |

**Indexes:**
- Primary key on `(board, user_id)`.
- `board_members_one_owner`, unique on `board` where the role is `owner`.
- `board_members_owned` on `user_id` where the role is `owner`.
- `board_members_user` on `user_id`.

### Table `board_invites`

One row per open invite. The table never holds an invite code.

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| code_hash | bytea | no | none | primary key, the SHA-256 hash of the code |
| board | text | no | none | a board name `board:{id}` |
| expires_at | timestamptz | no | none | 7 days after the owner creates it |
| role | text | no | `member` | `member`, `commenter`, or `viewer` |

**Indexes:**
- Primary key on `code_hash`.
- `board_invites_board` on `board`.

### Table `board_links`

The open link of a board (ADR-0143). The table never holds the code of the link.

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | primary key, a board name `board:{id}` |
| id | uuid | no | none | unique. The code holds it with a signature |
| role | text | no | none | `member`, `commenter`, or `viewer` |
| password | text | yes | none | a salt and a scrypt hash |
| epoch | integer | no | 1 | grows with each new password, and ends older guest tokens |
| expires_at | timestamptz | yes | none | the end of the link |
| created_at | timestamptz | no | `now()` | none |

### Table `board_pictures`

One row per picture of a board (ADR-0120).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `id` |
| id | text | no | none | the SHA-256 hash of the bytes in base64url |
| type | text | no | none | `image/png`, `image/jpeg`, `image/gif`, or `image/webp` |
| bytes | bytea | no | none | at most 5 MiB |
| added_at | timestamptz | no | `now()` | none |

**Indexes:**
- Primary key on `(board, id)`.

### Table `board_versions`

One row per older state of a board (ADR-0133).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | random | primary key |
| board | text | no | none | a board name `board:{id}` |
| name | text | no | `''` | at most 64 characters, empty for an automatic version |
| author_id | text | yes | none | the account that kept or named it |
| author | text | no | `''` | the name of that person |
| state | bytea | no | none | a Yjs update that holds the whole board |
| created_at | timestamptz | no | `now()` | when the board looked like this |

**Indexes:**
- Primary key on `id`.
- `board_versions_board` on `(board, created_at)`.

### Table `board_walks`

One row per recorded walk through a board (ADR-0146).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key |
| board | text | no | none | a board name `board:{id}` |
| title | text | no | none | at most 80 characters |
| author_id | text | no | none | the account or the guest that recorded it |
| author | text | no | `''` | the name of that person |
| length_ms | integer | no | none | at most 300,000 |
| track | jsonb | no | none | the steps, as `readTrack` of `board-model` reads them |
| sound_type | text | yes | none | `audio/webm`, `audio/ogg`, or `audio/mp4` |
| sound | bytea | yes | none | the voice, at most 8 MiB |
| created_at | timestamptz | no | `now()` | when the server got it |

**Indexes:**

- `board_walks_board` on `(board, created_at)`.

### Table `board_notices`

One row per comment that a person hasn't seen yet (ADR-0137).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `user_id` and `message` |
| user_id | text | no | none | the person whom the message names or answers |
| message | text | no | none | the id of the message |
| thread | text | no | none | the id of its thread |
| kind | text | no | none | `mention` or `answer` |
| author | text | no | none | the name of the sender, as the connection gives it |
| words | text | no | none | the start of the message, at most 200 characters |
| created_at | timestamptz | no | `now()` | the time when the server got the message |

**Indexes:**
- Primary key on `(board, user_id, message)`.
- `board_notices_user` on `(user_id, created_at)`.
- `board_notices_age` on `created_at`.

### Table `personal_templates`

One row per template that a person keeps (ADR-0139).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key |
| user_id | text | no | none | the account of the person |
| name | text | no | none | 1 to 64 characters |
| file | text | no | none | a board file with its pictures, at most 5 MiB |
| created_at | timestamptz | no | `now()` | none |

**Indexes:**
- Primary key on `id`.
- `personal_templates_user` on `(user_id, created_at)`.

### Table `board_deletions`

One row per board that its owner deleted (ADR-0125).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key |
| deleted_by | text | no | none | the account of the owner |
| deleted_at | timestamptz | no | `now()` | none |
| purged_at | timestamptz | yes | none | the time when a server erased the contents |

**Indexes:**
- Primary key on `board`.
- `board_deletions_due` on `deleted_at`, for rows without `purged_at`.

To bring a board back while `purged_at` is empty, an operator deletes its row. The operator then adds the owner to `board_members` in the same transaction.

## Invariants

- Only `board-model` functions write the `notes` root.
- A reader skips a note that breaks a constraint.
- A reader cuts merged text to 2,000 characters.
- A note id is unique. `createNote` refuses an id that exists.
- Only `sync-server` writes `board_documents`, through the Hocuspocus database extension.
- A store replaces the whole state of one board. It waits at most 10 s after an edit.
- The token routes write `agent_tokens`, and the daily clean-up deletes old records (ADR-0141). A revoke sets `revoked_at` once and never clears it.
- A board has one owner at most. The first signed-in person to open a board with no member becomes its owner.
- An account owns at most 200 boards. A board holds at most 100 members and 20 open invites.
- An invite admits one person, then the server deletes it. A removal deletes every open invite of the board.
- The pictures of one board weigh at most 200 MiB.
- A store copies the row that it replaces to `board_versions`, unless the board has an automatic version from the last 5 minutes.
- A board holds at most 32 automatic versions and 30 named ones.
- A board holds at most 20 walks. Only the author gives a walk its sound, and only once.
- A person has at most 100 rows in `board_notices`. A row goes after 30 days, or with its message.
- A person has at most 30 rows in `personal_templates`, and only they read or delete them.
- Nobody opens or joins a board with a row in `board_deletions`. The row stays for good.
- A server erases the state, the archive, the pictures, the versions, and the walks of a board 30 days after its deletion.

## Migration History

| ID | Version | Description | Status | Destructive |
|----|---------|------------|--------|------------|
| M-001 | 0.1.0 | Initial `notes` root | applied | no |
| M-002 | 0.2.0 | Create `board_documents` and `schema_migrations` (migration `0001`) | applied | no |
| M-003 | 0.3.0 | Create `agent_tokens` (migration `0002`) | applied | no |
| M-004 | 0.4.0 | Create `board_history_archive` (migration `0003`) | applied | no |
| M-005 | 0.5.0 | Create `board_members` and `board_invites` (migration `0004`) | applied | no |
| M-006 | 0.6.0 | Create `board_pictures` (migration `0005`) | applied | no |
| M-007 | 0.7.0 | Add the role `viewer`, a role on invites, and `board_documents.title` (migration `0006`) | applied | no |
| M-008 | 0.8.0 | Create `board_deletions` (migration `0007`) | applied | no |
| M-009 | 0.9.0 | Create `board_versions` (migration `0008`) | applied | no |
| M-010 | 0.10.0 | Create `board_notices` (migration `0009`) | applied | no |
| M-011 | 0.11.0 | Create `personal_templates` (migration `0010`) | applied | no |
| M-012 | 0.12.0 | Create `board_links`, and add the role `commenter` (migration `0011`) | applied | no |
| M-013 | 0.13.0 | Create `board_walks` (migration `0012`) | applied | no |
