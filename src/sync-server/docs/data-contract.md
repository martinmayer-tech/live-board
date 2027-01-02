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
| sketch | jsonb | yes | none | a small drawing of the board without its words (ADR-0147) |
| words | text | yes | none | the words of each object on a line of its own, without private writing |
| word_items | text | yes | none | the id of the object of each line in `words` |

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

### Table `board_media`

One row per video or sound file of a board (ADR-0153).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `id` |
| id | text | no | none | 43 random characters that the page picks |
| size | integer | no | none | at most 50 MiB |
| type | text | yes | none | the type that the first part shows |
| author_id | text | no | none | the account or the guest who adds the file |
| done | boolean | no | `false` | true once every part is there |
| created_at | timestamptz | no | `now()` | none |

**Indexes:**
- Primary key on `(board, id)`.
- `board_media_open` on `created_at`, for rows that aren't done.

### Table `board_media_parts`

The bytes of each file, in parts of 2 MiB (ADR-0153).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board, id | text | no | none | a row of `board_media`, which takes its parts along when it goes |
| part | integer | no | none | from 0 |
| bytes | bytea | no | none | at most 2 MiB |

**Indexes:**
- Primary key on `(board, id, part)`.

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

One row per comment or object that a person hasn't seen yet (ADR-0137, ADR-0148).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `user_id` and `message` |
| user_id | text | no | none | the person whom the message names or answers |
| message | text | no | none | the id of the message |
| thread | text | no | none | the id of its thread, or of the object that calls the person |
| kind | text | no | none | `mention`, `answer`, `follow`, `object`, or `card` |
| author | text | no | none | the name of the sender, as the connection gives it |
| words | text | no | none | the start of the message, at most 200 characters |
| created_at | timestamptz | no | `now()` | the time when the server got the message |
| mailed_at | timestamptz | yes | none | the time of the mail that held it |

**Indexes:**
- Primary key on `(board, user_id, message)`.
- `board_notices_user` on `(user_id, created_at)`.
- `board_notices_age` on `created_at`.

### Table `mail_people`

One row per person who can get news by mail (ADR-0148).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| user_id | text | no | none | primary key |
| address | text | yes | none | the address that the sign-in service checked |
| choice | text | no | `soon` | `soon`, `daily`, or `never` |
| stop_code | text | no | none | unique, the secret of the stop link |
| mailed_at | timestamptz | yes | none | the time of the last mail |
| seen_at | timestamptz | no | `now()` | the last visit that gave the address |

### Table `board_followers`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key with `user_id` |
| user_id | text | no | none | the person who hears of each comment |

### Table `board_activity`

One row per person and stretch of work (ADR-0148). It holds no words of the board.

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key |
| board | text | no | none | a board name `board:{id}` |
| user_id | text | no | none | the person or agent |
| name | text | no | none | their name at the time |
| added, changed, deleted | integer | no | none | the numbers of objects |
| items | text[] | no | none | the last 100 objects that they added or changed |
| started_at, ended_at | timestamptz | no | none | a rest of 10 minutes or 60 minutes of work end a stretch |

**Indexes:**
- `board_activity_board` on `(board, ended_at DESC)`.
- `board_activity_age` on `ended_at`.

### Table `personal_templates`

One row per template that a person keeps (ADR-0139).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key |
| user_id | text | no | none | the account of the person, or `space:{id}` for a template of a space |
| name | text | no | none | 1 to 64 characters |
| file | text | no | none | a board file with its pictures, at most 5 MiB |
| created_at | timestamptz | no | `now()` | none |

**Indexes:**
- Primary key on `id`.
- `personal_templates_user` on `(user_id, created_at)`.

### Table `spaces`

A group with shared boards and templates (ADR-0147).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| id | uuid | no | none | primary key |
| name | text | no | none | 1 to 64 characters |
| created_at | timestamptz | no | `now()` | none |

### Table `space_members`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| space | uuid | no | none | primary key with `user_id`, and goes with the space |
| user_id | text | no | none | the account of the person |
| name | text | no | none | the person's name when they joined |
| role | text | no | none | `owner`, `member`, `commenter`, or `viewer` |
| added_at | timestamptz | no | `now()` | none |

**Indexes:**
- `space_members_one_owner`, unique on `space` where the role is `owner`.
- `space_members_user` on `user_id`.

### Table `space_invites`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| code_hash | bytea | no | none | primary key, the SHA-256 hash of the code |
| space | uuid | no | none | goes with the space |
| role | text | no | none | `member`, `commenter`, or `viewer` |
| expires_at | timestamptz | no | none | 7 days after the owner creates it |

### Table `space_boards`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | primary key, so a board is in one space at most |
| space | uuid | no | none | goes with the space |
| added_at | timestamptz | no | `now()` | none |

### Table `board_stars`

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| user_id | text | no | none | primary key with `board` |
| board | text | no | none | a board name `board:{id}` |

### View `board_access`

One row per person and board. It holds the higher one of their own role and their role through the space. The owner of a space counts as a member of its boards. Every check of a role reads this view.

### Table `board_deletions`

One row per board that its owner deleted (ADR-0125).

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| board | text | no | none | a board name `board:{id}`, primary key |
| deleted_by | text | no | none | the account of the owner |
| deleted_at | timestamptz | no | `now()` | none |
| purged_at | timestamptz | yes | none | the time when a server erased the contents |
| people | jsonb | yes | none | the members at the deletion, for the way back. The erase empties it |
| space | uuid | yes | none | the space that held the board |

**Indexes:**
- Primary key on `board`.
- `board_deletions_due` on `deleted_at`, for rows without `purged_at`.
- `board_deletions_by` on `deleted_by`, for rows without `purged_at`.

The person who deleted the board brings it back from their bin, while `purged_at` is empty (ADR-0147). One transaction deletes the row, and writes its people to `board_members` and its space to `space_boards`.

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
- The pictures of one board weigh at most 200 MiB, and its media files at most 500 MiB.
- A media file whose parts didn't all come goes after 24 hours.
- A store copies the row that it replaces to `board_versions`, unless the board has an automatic version from the last 5 minutes.
- A board holds at most 32 automatic versions and 30 named ones.
- A board holds at most 20 walks. Only the author gives a walk its sound, and only once.
- A person has at most 100 rows in `board_notices`. A row goes after 30 days, or with its message.
- A row of `board_activity` goes after 90 days, or with its board.
- A mail goes only to an address that the sign-in service checked, and only about boards that the person can open.
- A person has at most 30 rows in `personal_templates`, and only they read or delete them. A space has 30 as well, for everyone in it.
- An account owns at most 20 spaces. A space holds at most 200 people, 200 boards, and 20 open invites.
- Nobody owns a board through a space.
- Nobody opens or joins a board with a row in `board_deletions`. The row stays for good, unless the board comes back within 30 days.
- A server erases the state, the archive, the pictures, the media files, the versions, and the walks of a board 30 days after its deletion.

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
| M-014 | 0.14.0 | Create `spaces`, `space_members`, `space_invites`, `space_boards`, `board_stars`, and the view `board_access`. Add the digest to `board_documents`, and the people to `board_deletions` (migration `0013`) | applied | no |
| M-015 | 0.15.0 | Create `mail_people`, `board_followers`, and `board_activity`. Add `mailed_at` and three kinds to `board_notices` (migration `0014`) | applied | no |
| M-016 | 0.16.0 | Create `board_media` and `board_media_parts` (migration `0015`) | applied | no |
