---
title: "Interface contract: sync-server"
summary: "Lists the WebSocket protocol, agent tokens, presence, the HTTP routes, space tickets, board members, the configuration, and the log messages."
---
# Interface contract

## WebSocket

- URL: `ws://{host}:{PORT}`. The server speaks the Hocuspocus protocol through `@hocuspocus/server`.
- Document name: `board:{id}`. The full name must match `^board:[a-z0-9-]{1,64}$`.
- The `onAuthenticate` hook refuses a name that fails the pattern, with reason `invalid-board-name`.
- The hook also refuses a browser `Origin` outside the allowlist, with reason `origin-not-allowed`. A client with no `Origin` header may connect.
- The server drops a WebSocket message larger than the board cap plus 64 KiB, so one message can carry a full board (ADR-0030).
- A board's encoded state stays within 8 MiB (ADR-0016, ADR-0139). The server refuses an update that would grow it past that. It closes that document connection with reason `board-too-large`, and the client sees code 1000.
- After each store, the server compares the stored size with a rebuilt copy of the notes. At a ratio of 4, above 64 KiB, it resets the history after a 2-second edit pause. At a ratio of 8 it resets at once (ADR-0078). `HISTORY_RATIO`, `HISTORY_FORCE_RATIO`, `HISTORY_MIN_BYTES`, and `HISTORY_QUIET_MS` change these values.
- A reset closes every board connection with reason `board-reset`, and the client sees code 1000. Event streams close with code 4409. The client must drop its copy and load the board again.
- A sync step 1 makes the server encode the whole board, so it has caps (ADR-0090). Each socket may send 10 in 10 seconds, and each person 30 across sockets. Over a cap, the board connection closes with reason `sync-rate-limited`.
- A sync step 1 on a socket that holds more unsent bytes than the board cap closes the board connection with reason `slow-reader`.
- The updates of one person may hold 32 MiB in 10 seconds, over all connections (ADR-0130). The next one closes the board connection with reason `sync-rate-limited`.
- Each socket holds at most 8 board connections, and each person at most 32. A connection past a cap closes with reason `too-many-connections`. An agent token counts against its owner. With auth off, the shared `anonymous` id skips the person caps.
- The server refuses an update with a struct or delete from before a reset, with the same reason. While a reset runs, it refuses every update, and the note routes answer 409 `board-reset`. The edit route checks inside the write, so a 200 reply always means the edit stays (ADR-0083).
- Below 3/4 of the cap, a running estimate adds each update's bytes plus 32 for each struct and delete range. Past it, the server measures the real size once.
- After a measure, the estimate grows from the measured size. The server measures again only when the estimate would pass the cap (ADR-0039).
- An update that does not grow a full board still applies, so people can remove content.
- The hook refuses a missing or invalid access token with reason `unauthorised`, before the document loads.
- If the check can't run, the reason is `auth-unavailable` (ADR-0041). A key server error or a token store error causes it.
- A person who is not a member of the board gets reason `not-a-member`. A person who owns 200 boards and opens an unowned one gets `too-many-boards` (ADR-0093).
- A removal closes the person's connections to that board, and those of their agent tokens, with code 4403 and reason `not-a-member`. An agent socket stays open for its other boards.
- The server checks the membership again after a connection joins. If the check can't run, it tries twice more within a second, then closes with `auth-unavailable`.
- A refused client lists no notes.

## HTTP

- `GET /healthz` returns status 200 with the body `ok`, as `text/plain`. `HEAD` gets 200 with no body, and any other method gets 405. It sends `Cache-Control: no-store`.
- Any other path under `/api`, or an upgrade there that the event stream does not take, gets a JSON 404 `not-found`. An absolute-form request line routes by its path (ADR-0054).
- The `Bearer` scheme and the `application/json` media type match in any letter case.
- `POST`, `GET`, and `DELETE /api/v1/agent-tokens[/{id}]` issue, list, and revoke agent tokens. `openapi.yaml` describes each route, body, and status. `OPTIONS` answers a preflight, and answers to allowed origins carry `Access-Control-Allow-Origin` (ADR-0061).
- The token id path takes an id in any case. A method other than `DELETE` on it answers 405 (ADR-0042).
- `GET` and `POST /api/v1/boards/{id}/notes`, and `PATCH` and `DELETE /api/v1/boards/{id}/notes/{noteId}`, let agents read and edit notes.
- `/api/v1/boards/{id}/members[/{userId}]` and `/api/v1/boards/{id}/invites` serve board members to signed-in people.
- `GET /api/v1/boards/{id}/events` upgrades to the agent event stream.

## Board list

`GET /api/v1/boards` lists the boards of a signed-in person, the last changed first (ADR-0121).

- Each board has `id`, `role`, `title`, and `updatedAt`, which is `null` for a board that nobody wrote on.
- An agent token gets 401. A person past 60 calls a minute gets 429. With auth off, the route answers 503 `membership-off`.

## Notices

`/api/v1/notices` holds the comments that name or answer a signed-in person, and that they haven't seen (ADR-0137).

- `GET` lists them, the newest first, as `{ notices: [{ board, title, thread, message, kind, author, words, at }] }`. Boards that the person left are out.
- `DELETE` clears all of them. `?board=` clears those of a board, and `&thread=` those of one thread.
- An agent token gets 401. A person past 120 requests a minute gets 429. With auth off, the routes answer 503 `membership-off`.
- A message gives notices only when its `author.id` is the account or the agent of the connection that sends it.

- An object that names a person gives a notice of kind `object`, and a card with their name one of kind `card` (ADR-0148). Names during private writing wait for its end.
- `/api/v1/boards/{id}/follow` switches notices of kind `follow` on with `POST` and off with `DELETE`. `GET` gives `{ following }`.

## News by mail

- The server mails a person what they didn't read for `MAIL_AFTER_MINUTES`. One mail holds all of it, with a link to each place (ADR-0148).
- `/api/v1/mail` gives `{ on, choice, address }` on `GET`, and takes `{ choice }` on `POST`. The choices are `soon`, `daily`, and `never`.
- `/api/v1/mail/stop?code=` is the link in each mail. `GET` shows a button, and `POST` stops the mails without a sign-in.
- The address comes from the `email` claim of a token with `email_verified`. No other address gets mail.

## Who did what

`GET /api/v1/boards/{id}/activity` lists who added, changed, and deleted how many objects, and when (ADR-0148). Each person who can open the board with an account reads it. It goes back 90 days.

## Templates

`/api/v1/templates` holds the board files that a signed-in person keeps as templates (ADR-0139). Nobody else sees them.

- `GET` lists them by name, without the files. `POST` with `{ name, file }` adds one of up to 5 MiB. The 31st gets 409 `too-many-templates`.
- `/api/v1/templates/{id}` gives the file on `GET`, and deletes it on `DELETE`. The template of another person gets 404.
- An agent token gets 401. A person past 120 requests a minute gets 429. With auth off, the routes answer 503 `membership-off`.
- The server keeps the file as text. The page checks it when it reads it, as with any board file.

## Open links and guests

The owner of a board opens it to everyone with a link (ADR-0143). The routes need `AGENT_TOKEN_SECRET`, and answer 503 `links-off` without it.

- `GET`, `POST`, and `DELETE /api/v1/boards/{id}/link` read, save, and close the link, for the owner alone. `POST` takes `{ role, expiresInDays, password }`. No `password` keeps the present one, and `null` takes it away.
- `POST /api/v1/guests` takes `{ code, name, password }` and gives a guest token for 7 days at most. It answers 403 `link-closed`, `password-needed`, or `password-wrong`. It takes 300 visits a minute, and 60 passwords a minute for each link.
- A guest token opens the WebSocket, the pictures, the role, and the comments of its board. Every other route refuses it.
- A closed link or a new password ends the visits with reason `role-changed`, and the token then fails as `unauthorised`. A new role applies to open visits at once. A passed end date closes with `token-expired`.
- The guests of one link share one budget of changes, and at most 200 connections.
- `GET /api/v1/boards/{id}/access` gives the role of a person or guest.

## Comments through the server

A person with the role `commenter` has a read-only connection, so the server writes their comments.

- `POST /api/v1/boards/{id}/threads` starts a thread. `POST …/threads/{threadId}` resolves it or opens it again.
- `POST …/threads/{threadId}/messages` answers. `DELETE …/messages/{messageId}` removes a message of one's own, and refuses others with 403 `not-yours`.
- The author is always the account or guest of the token. A viewer gets 403 `read-only`. A person past 60 comments a minute gets 429.

## Board members

Each board has one owner and up to 99 other members (ADR-0093). The routes take a Keycloak access token. `openapi.yaml` describes each body and status.

- The first signed-in person to open a board with no recorded member owns it. Only the WebSocket claims a board. No HTTP route and no agent token does.
- `GET /members` gives the caller's role and the member list, owner first. Any member may read it.
- `POST /members` takes `{ invite }` and joins the board. A used, expired, cancelled, or unknown code gets 403 `invite-invalid`, and a full board 409 `board-full`. A person who already is a member keeps their role, and the code stays open.
- `POST /members/{userId}` with the role `owner` hands the board on. The former owner stays as a member. A person who owns 200 boards gets no further one, and the answer is 409 `too-many-boards` (ADR-0134).
- `DELETE /members/{userId}` removes a member and voids every open invite of the board. The owner can't leave and gets 409 `owner-stays`.
- A member or viewer may send `DELETE /members/{userId}` for their own account, to leave the board (ADR-0125).
- `DELETE /api/v1/boards/{id}` deletes the board for everyone. Only the owner may, and others get 403 `not-owner`. Each open connection closes with `not-a-member`.
- `POST /members/{userId}` takes `{ role }`, `member` or `viewer`, and changes the role of a member (ADR-0121). It closes their connections to the board with code 4410 and reason `role-changed`. A page then joins again.
- A viewer connects read-only. They can't add pictures, and their agent tokens only read.
- `POST /invites` gives a code once. It lasts 7 days and admits one person. A board holds at most 20 open invites, and the next gets 409 `too-many-invites`.
- `DELETE /invites` voids every open invite of the board.
- `POST /invites` may take `{ role }`. Without a body, the invite is for a `member`.
- Only the owner removes people and handles invites. A member gets 403 `not-owner`, and anyone else 403 `not-a-member`.
- A person may make 30 changes a minute over the `POST` and `DELETE` routes. The next one gets 429 `too-many-requests`.
- With auth off, every route answers 503 `membership-off`, and the server checks no membership.
- If the store can't answer, the routes give 503 `auth-unavailable`.

## Agent API

Agents read and edit notes with an agent token as a bearer token (ADR-0023). A person token gets 401.

- The board must be in the token's scope, or the route answers 403 `out-of-scope`.
- The token's owner must be a member of the board, or the route answers 403 `not-a-member` (ADR-0093).
- `POST`, `PATCH`, and `DELETE` need `write` access, or the route answers 403 `read-only`.
- A note body holds `x` and `y`, and may hold `w`, `h`, `text`, and `colour`. A change holds `text`, a position with `x` and `y`, or both.
- `text` holds at most 2,000 UTF-16 code units, so an emoji counts as 2 (ADR-0044).
- A body past its cap gets 413 `body-too-large` once the server has read and dropped the rest. Past 1 MiB, the server closes the connection (ADR-0044).
- The server applies each edit to a copy of the board through `board-model`. The size cap checks the update first, and an edit past it gets 413 `board-too-large`.
- A direct connection applies the update, so people on the board see it at once. The store follows within 2 to 10 seconds, as after an edit of a person (ADR-0129).
- A list reads a loaded board from memory, and an unloaded board from its stored state.
- Each token may make 20 requests per second on these routes and stream upgrades. All tokens of one person share 60. The next gets 429 `too-many-requests`.
- The note calls of one person may handle 8 MiB of board data per second (ADR-0096). The first edit of a board counts the whole board, because the server copies it. Later ones count their own bytes while the copy lives (ADR-0129). A read counts the notes, or the stored board if nobody has it open. The next call gets the same 429.
- With auth off, only the limit per token applies.
- Bodies may hold 16 KiB.
- The event stream needs the same checks on its upgrade, and refuses with an HTTP error and a JSON code. Once it registers, it checks the token again and closes with 4401 if a revoke landed meanwhile (ADR-0053). An outage closes it with 4503 `auth-unavailable`. A board in a history reset refuses the stream with 409 `board-reset` (ADR-0092).
- It sends `{ "type": "notes", "notes": [...] }` on open and after changes, at most 10 times per second. It takes no messages. Any data frame closes it with 1008 `no-messages`, and a frame over 1 KiB with 1009.
- A token holds at most 5 open streams (ADR-0029), and all tokens of one person 25 (ADR-0130). The next upgrade gets 429 `too-many-streams`.
- A stream with more than 1 MiB unread skips lists. It gets the latest one once it has read the others.
- A socket error closes only its own stream and logs `agent stream error` at `warn`.
- A revoke closes the token's streams with code 4401 and reason `token-revoked`.

### Objects and comments

These routes make the same checks as the note routes, and share their limits (ADR-0122).

- `GET /items` gives the title and every object, from back to front. The list leaves out each field at its default.
- `POST /items` takes `{ items }` with 1 to 1,000 objects, in at most 512 KiB. An `id` names an object for the `from`, `to`, and `link` of others in the call. The answer holds the real ids in the same order.
- `PATCH /items` takes `{ changes }`, each with an `id` and new fields. `DELETE /items?ids=a,b` takes up to 200 ids.
- Each call lands whole or not at all. A bad object gets 400 `invalid-request` with a `detail` that names it. A locked object changes only when the change sets `locked`.
- No agent adds an `image`, or sets `z`, `by`, or `author`. A new note carries the name of the token as `author` (ADR-0135).
- `GET /comments` gives the threads. A message holds the name of its writer, never their id.
- `POST /comments` takes `text` with `thread`, `on`, or `x` and `y`. `PATCH /comments/{thread}` takes `{ resolved }`.
- While people write in private, no agent route gives the objects of that round. An agent on the WebSocket still gets the whole document.

## Agent tokens

People issue agent tokens through the routes above, with their Keycloak access token as a bearer token (ADR-0022). A token name holds visible text only (ADR-0052).

- A token is an HS256 JWT signed with `AGENT_TOKEN_SECRET`. Its claims are `iss` `sync-server`, `aud` `agent`, `sub` the owner, `jti` the token id, `boards`, `access`, and `exp`.
- A request names 1 to 20 unique board ids, access `read` or `write`, and an expiry of 1 to 90 days. The default expiry is 30 days.
- The person must be a member of every board they name, or the issue gets 403 `not-a-member` (ADR-0093).
- Each person holds at most 50 live tokens. The 51st request gets 409. The store counts and creates in one step, so parallel issues hold the cap.
- The issue response shows the token once, with `Cache-Control: no-store`. Lists show records only.
- An agent token, a missing token, or a bad token gets 401 on every route. A disallowed `Origin` gets 403.
- Without `AGENT_TOKEN_SECRET`, every route answers 503.
- On the WebSocket, an HS256 token goes to the agent check and any other token to the Keycloak check.
- The agent check needs a valid signature and a live record. The board must be in the token's scope. Otherwise the reason is `unauthorised`. A token store error gives `auth-unavailable`.
- A `read` token opens its boards read-only, so the server drops its document updates.
- The connection user is `{ userId: "agent:{id}", name, agentTokenId }`.
- A revoke closes each open WebSocket of the token with code 4401 and reason `token-revoked` (ADR-0042).
- A token past its expiry closes each WebSocket and event stream it opened, with code 4401 and reason `token-expired`. The page reconnects with a fresh token (ADR-0083).
- An open WebSocket takes a renewed token and moves its expiry, so the socket stays open (ADR-0092). The token must name the same user, agent token, and access.
- A renewed token that fails its check closes the board with code 4401 and reason `unauthorised`. If the check can't run, the old expiry stays, and the log holds `token renewal not checked`.
- The server checks one renewed token at a time on each connection, at most once a second. It keeps only the newest one that waits.
- An agent WebSocket gets a second token check once it joins the board. A revoked token closes it with 4401, and an outage with 4503 `auth-unavailable` (ADR-0092).
- A note write checks the token again after its body arrives. A revoke during the upload gets 401.

## Space tickets

`POST /api/v1/boards/{id}/space-ticket` gives a member a ticket for the voice space of the board (ADR-0103). The proximity service issues it, and the space has the name of the document, `board:{id}`.

- The answer is 201 `{ ticket, expiresAt }` with `Cache-Control: no-store`. The request has no body.
- An agent token, a missing token, or a bad token gets 401. A person who is no member, or a disallowed `Origin`, gets 403. The route never claims a board.
- The server checks the membership again after the ticket arrives, so a removal meanwhile gives 403 `not-a-member`.
- A person past 10 requests a minute gets 429 `rate-limited`. So does a person past a cap of the service.
- Without the settings of the service, or with auth off, the answer is 503 `space-tickets-off`. A failed or slow service or Keycloak gives 503 `space-unavailable` within 5 seconds.
- A removal through the member route also calls the service, which voids open tickets and ends the person's voice. The answer doesn't wait for it. A failed call repeats after 1 second, then after longer waits of up to 30 seconds. The tries end when one works or the person is a member again. A server that stops tries once more.
- A second `DELETE` of a person who has no role still answers 404. It also calls the service again, in case an earlier answer got lost.
- At most 1,000 removals wait for another try. A removal past that gets one try.

## Pictures

`POST /api/v1/boards/{id}/pictures` stores the picture in its body. `GET /api/v1/boards/{id}/pictures/{hash}` returns it (ADR-0120).

- A new picture gets 201 `{ id }`, the SHA-256 hash of its bytes in base64url. The same bytes give the same id.
- The bytes decide the type. Anything but PNG, JPEG, GIF, or WebP gets 415 `unsupported-media-type`.
- A body past 5 MiB gets 413 `body-too-large`. A board past 200 MiB of pictures gets 409 `too-many-pictures`.
- An agent token, a missing token, or a bad token gets 401. A person who is no member gets 403, and no route claims a board.
- A person past 60 new pictures or 1,200 reads a minute gets 429. A failed database gives 503.
- With auth off, anyone may add and read, as on the board itself.
- A picture carries `private, immutable` caching, `nosniff`, and a policy that lets it run nothing.

## Media and previews

The routes under `/api/v1/boards/{id}/media` hold the videos and sounds of a board in parts (ADR-0153).

- `POST` with `{ id, size }` begins a file, and answers the number of parts. `POST .../{media}/{part}` adds one part of 2 MiB.
- The first part decides the type. Anything but MP4, WebM, OGG, WAV, FLAC, or MP3 gets 415 `unsupported-media-type`.
- A file holds at most 50 MiB, and a board 500 MiB. Past that, the answer is 413 `body-too-large` or 409 `too-many-files`.
- Only writers add files. Everyone who can open the board reads them, a guest too. An agent token gets 401.
- A file counts once it is whole. The server drops one that isn't whole after 24 hours.
- `POST /api/v1/boards/{id}/previews` with `{ url }` reads the title, the words, and the picture of a web page.
- The server asks public addresses on ports 80 and 443 only. It sends no cookie, and no name of a person or a board.
- `LINK_PREVIEWS=off` turns the previews off. The route then gets 503 `previews-off`.

## Versions

The routes under `/api/v1/boards/{id}/versions` hold older states of a board (ADR-0133).

- `GET` lists them as `{ versions: [{ id, name, author, createdAt, canDelete }] }`, the newest first. An empty `name` marks a version that no person named.
- `POST` with `{ name }` keeps the board as it is now, and answers 201 with the version. Without a name, the version counts as an automatic one.
- `GET /{versionId}` answers with the state, one Yjs update as `application/octet-stream`.
- `POST /{versionId}` with `{ name }` names the version, and `DELETE /{versionId}` deletes a named one. Both answer 204.
- A viewer reads only, and gets 403 `read-only` for the rest. A member deletes what they named, and the owner deletes any named version. Others get 404.
- A board past 30 names gets 409 `too-many-versions`. A person past 60 requests a minute gets 429.
- A store without versions gives 503 `versions-off`. Tokens and origins follow the picture routes.

## Walks

The routes under `/api/v1/boards/{id}/walks` hold recorded walks through a board (ADR-0146).

- `GET` lists them as `{ walks: [{ id, title, author, ms, hasSound, createdAt, mayDelete }] }`, the newest first.
- `POST` with `{ title, track }` keeps a walk, and answers 201 with its `id`. A track past 512 KiB gets 413.
- `POST /{walkId}/sound` adds the voice as raw bytes of WebM, Ogg, or MP4, up to 8 MiB. Only the author adds it, once.
- `GET /{walkId}` answers with `{ track }`, and `GET /{walkId}/sound` with the bytes.
- `DELETE /{walkId}` deletes a walk of one's own. The owner deletes any walk. Others get 404.
- People and guests who can't edit only play, and get 403 `read-only` for the rest.
- A board past 20 walks gets 409 `too-many-walks`. A person past 20 changes or 120 reads a minute gets 429.

## Contents

`GET /api/v1/boards/{id}/file` gives what a board holds, for a backup (ADR-0152).

- It answers `{ title, format, version, items }`, the parts of a board file without its pictures.
- Every member reads it, a viewer too. Others get 403 `not-a-member`, and an agent token gets 401.
- Private writing stays out. So do the accounts that a text names.
- A person past 60 reads a minute gets 429. A failed database gives 503.

## Configuration

- A blank value counts as unset for every setting (ADR-0035).
- `PORT` sets the listening port. The default is 1234. Port 0 asks for a free port.
- A value outside 0 to 65535, or a value that isn't a whole number, stops startup.
- A bad setting logs `settings refused` with the setting names and exits 1.
- `HOST` sets the listening interface. The default is `127.0.0.1`. Compose sets `0.0.0.0` inside the container.
- `ALLOWED_ORIGINS` is a comma-separated list of browser origins. The default is `http://127.0.0.1:5173` and `http://localhost:5173`.
- `DATABASE_URL` is a `postgres:` or `postgresql:` URL of at most 2,048 characters. Any other value stops startup.
- With `DATABASE_URL` set, the server applies pending migrations, then listens. If PostgreSQL is unreachable, it logs `error` and exits 1.
- The pool holds at most 5 connections. A connection waits at most 5 s, and a query runs at most 10 s (ADR-0083).
- One more connection listens for revokes and removals from other servers on the same database. After each connect, it checks every open connection. A lost link connects again after 250 ms, then after longer pauses of up to 5 s (ADR-0099).
- With `DATABASE_URL` unset, boards live in a map inside the process until it ends (ADR-0027).
- `AGENT_TOKEN_SECRET` signs agent tokens. It needs 32 to 512 characters, or startup stops. Empty or unset turns agent tokens off.
- Without `DATABASE_URL`, agent token records live in memory, so a restart voids every agent token.
- `SMTP_HOST` names the mail server, and turns news by mail on. It needs `SMTP_FROM`, `PAGE_URL`, and `API_URL`. Without one of them, the server doesn't start (ADR-0148).
- `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_AUTH`, `SMTP_SSL`, and `SMTP_STARTTLS` mean the same as for Keycloak. `MAIL_AFTER_MINUTES` is 10 by default.
- `LINK_PREVIEWS` is `on` or `off`. The default is `on` (ADR-0153).
- `PROXIMITY_URL` is the internal `http` or `https` URL of the proximity service, and `PROXIMITY_CLIENT_SECRET` the secret of its backend client. One without the other stops startup. Both unset leave boards without voice (ADR-0103).
- `PROXIMITY_CLIENT_ID` is that client, `live-board-backend` by default.
- `AUTH_DISABLED=true` ignores these three settings.

## Token checks

- The client sends an access token from realm `live-board` as the Hocuspocus `token`.
- jose checks the RS256 signature against the realm JWKS, and the issuer, audience, and expiry. A token with no `exp` claim fails (ADR-0042).
- The connection context keeps `user` as `{ userId, name }`. `userId` comes from `sub`.
- `OIDC_ISSUER` sets the issuer. It must be an `http` or `https` URL. The server drops trailing slashes.
- A token passes with its issuer written with or without the trailing slash.
- `OIDC_AUDIENCE` sets the audience, default `sync-server`.
- `OIDC_JWKS_URL` sets the key URL. The default is `{issuer}/protocol/openid-connect/certs`.
- `OIDC_TOKEN_URL` sets where the server gets its own token for the proximity service. The default is `{issuer}/protocol/openid-connect/token`.
- With no `OIDC_ISSUER`, the server needs `AUTH_DISABLED=true` or it exits 1.
- `AUTH_DISABLED=true` wins over `OIDC_ISSUER`. The server then logs a warning and admits clients with no token.

## Presence

Clients send cursors as Yjs awareness states on the board connection. The `beforeHandleAwareness` hook checks each inbound update before peers see it (ADR-0008).

- Each connection binds the first awareness client id it sends. The hook drops states for any other id.
- A client id belongs to the first connection on the board that holds it, until that connection leaves (ADR-0031). The hook drops states and removals for an id that another connection holds, with reason `other-client`.
- A state that isn't a plain object drops as `malformed`, and the connection stays open.
- The hook replaces `user` with the connection user: `id`, `name`, and a colour from `colourForUser`.
- It keeps only `user`, `cursor`, `view`, `area`, `words`, and `reaction` (ADR-0132). It drops any state with a malformed cursor, and any state over 1024 bytes of JSON.
- Each connection may send 30 awareness updates per second (`AWARENESS_RATE_LIMIT`). Over the cap, the hook drops the update but keeps removals, so a leaving peer still disappears.
- With `AUTH_DISABLED=true`, the user id becomes `anonymous-{clientId}` and the name `Anonymous`.
- Nothing stores presence. Hocuspocus removes a state when its connection closes.

## Spaces, the bin, and the search

- A person opens a board with the higher one of their own role and their role in its space (ADR-0147). The owner of a space edits its boards, and owns none of them.
- After each change of a space, every server checks its open connections again. It closes those without a way in, and changes the role of the others.
- The server writes a sketch and the words of a board with each store. Older boards get theirs in the background after a start, one by one.
- A search reads the boards that the person can open. It ignores letter case, and not accents.
- A deleted board stays in the bin of the person who deleted it for 30 days.

## Storage

- The server loads a board from `board_documents` when the first client opens it.
- It stores a board 2 s after the last edit, and at most 10 s after the first unstored edit.
- A failed store logs `store failed` with the board name. The board stays loaded, and the server retries the store every 5 s until it works (ADR-0038).
- A clean stop on `SIGINT` or `SIGTERM` stores every open board before exit.
- If a stop can't store a board, it logs `boards not stored` with the board names and exits 1.

## Logs

Each log line is one JSON object written by `pino` to standard output. The `msg` field names the event.

- `connect`: `documentName`, `socketId`, `userId`. The log never holds the token or the name.
- `disconnect`: `documentName`, `socketId`, `clientsCount`.
- `refused`: `documentName`, cut to 70 characters, or `reason` `unauthorised`, `auth-unavailable`, `not-a-member`, or `too-many-boards`. A size refusal logs `documentName` and `reason` `board-too-large`, once per connection. Level `warn`.
- `listening`: `port`.
- `stopping`: `signal`.
- `migrated`: `migration`, the id of each migration applied.
- `database ready`: `databaseHost`. The log never holds the full URL.
- `DATABASE_URL is unset, so boards live only in memory`: level `warn`.
- `database pool error`: `err`. Level `error`.
- `token checks on`: `issuer`.
- `AUTH_DISABLED is true, so any client can open any board`: level `warn`.
- `agent tokens`: `agentTokens` `on` or `off`. The log never holds the secret.
- `agent token issued` and `agent token revoked`: `userId` and `tokenId`. The log never holds a token.
- `agent token route failed`: `err`. Level `error`.
- `board members`: `userId`, `documentName`, `action`, and `memberId` for a removal or a change of role. The action is `join`, `remove`, `role-member`, `role-viewer`, `invite`, or `cancel-invites`. The log never holds a code or a name.
- `revocation listener ready` and `revocation listener lost`, the latter with `reason`. `bad revocation notice` marks a message that the server ignored.
- `space`: `userId`, `space`, and `action`, with `memberId` or `board` where one applies. The log never holds a name or a code.
- `member route failed`: `err`. Level `error`.
- `agent edit`: `tokenId`, `documentName`, and `action` `create`, `update`, or `delete`. The log never holds note text.
- `agent stream open` and `agent stream closed`: `tokenId` and `documentName`.
- `agent route failed` and `agent stream failed`: `err`. Level `error`.
- `presence-dropped`: `documentName` and `reason` `malformed`, `other-client`, or `too-large`. Level `warn`. It logs once per connection and reason, with no names or positions.
- `rate-limited`: `documentName` and `kind` `awareness`. Level `warn`. It logs once per connection.
- `space tickets`: `spaceTickets` `on` or `off`.
- `proximity call failed`: `step` `token`, `ticket`, or `removal`, and `reason`, a status or an error code. Level `warn`. The log never holds a token, a ticket, or the secret.
- `space removal still open`: `space` and `userId`. Level `error`, once after 10 minutes. The tries go on.
- `space removal lost at stop`: `space` and `userId`. Level `error`. The last try at a stop failed, so the person may still be in voice.
- `too many open space removals`: `open`. Level `error`. The removal got one try only.
- `space ticket route failed`: `err`. Level `error`.
