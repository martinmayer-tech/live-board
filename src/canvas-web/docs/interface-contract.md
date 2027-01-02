---
title: "Interface contract - canvas-web"
summary: "Inputs, outputs, cursors, voice, test identifiers, and the test hooks that canvas-web exposes."
---
# Interface contract

## Board name from the URL hash

`boardNameFromHash` in `src/board-name.ts` reads `location.hash`. It removes the leading `#` and lowercases the rest. If the result matches `^[a-z0-9-]{1,64}$`, the board name is `board:{id}`. Otherwise the board name is `board:lobby`.

- `#team-a` gives `board:team-a`.
- `#space={id}&invite={code}` joins a space (ADR-0147).
- `#{board}?at={id}` opens a board at one object or comment (ADR-0148). The page then takes `?at=` out of the address.
- An empty hash shows the home page (ADR-0121). `#lobby` opens `board:lobby`.

- `#team-a?invite={code}` names the same board and carries an invite code (ADR-0093).
- `#team-a?link={code}` carries an open link (ADR-0143). With `&embed` after it, another site shows the board inside its page.

A `hashchange` event remounts the board with the new name.

## Board members

- With sign-in on, an invite link joins the board before it opens. The code leaves the address once the server answers. If no answer comes, the code stays, so a reload tries again.
- The code sits in the address fragment, so no request line and no server log holds it.
- **Share** opens a panel with the member list. The owner also gets **Create invite link**, **Cancel open invites**, and a role and a **Remove** button per member.
- The server sends each new code once, so the panel shows the link until the panel closes, a removal, or a cancel.
- A person who may not open the board sees the refused page in place of the board. It names the cause and offers **Start a new board**, which opens a random board id.
- The refused page draws no note from the offline copy. The copy stays in the browser until sign-out.

## Open links

- **Share** holds the form for the open link, for the owner. It sets the role, the end, and a password.
- A visitor gives a name, and the password if the link has one. The page then opens the board with a guest token.
- The browser keeps the token until it ends, so a reload asks for nothing. On a shared computer, it keeps it for the tab only.
- A signed-in member enters as themselves, and the link leaves the address. Another signed-in person enters as a guest with their own name.
- The page of a guest keeps no offline copy. It hides history, templates of one's own, people, and voice.
- The page of a commenter sends comments to the server, and shows **Comment** in place of the tools.

## Sync URL

`VITE_SYNC_URL` sets the sync-server WebSocket URL. Vite reads it at build time. When it is unset or blank, the URL defaults to `ws://{hostname}:1234`, where `hostname` is `location.hostname`. The Dockerfile takes it as a build argument (ADR-0035). An image build stops with `set VITE_SYNC_URL` when it is blank. Compose passes `ws://localhost:1234` unless the host sets it (ADR-0086).

The image serves the page from `nginx-unprivileged` as user 101. Compose runs it read-only, with no capabilities and only `/tmp` writable (ADR-0086).

## Sign-in

`VITE_OIDC_AUTHORITY` sets the realm URL, and `VITE_OIDC_CLIENT_ID` sets the client, default `canvas-web`. Vite reads both at build time. A blank value counts as unset. With no authority, the page skips sign-in.

- oidc-client-ts runs the code flow with PKCE. Its redirect and sign-out return URL is the page origin.
- The sign-in state keeps the board hash, so the person returns to the same board.
- A callback that fails takes its query out of the address and puts the board hash back. The hash comes from the sign-in that this tab stored. After `authentication_expired` or `invalid_grant`, the page starts sign-in again, once (ADR-0094).
- A tab that gets the answer to another tab's sign-in says so and offers **Sign in**. The tab of a mail link lands there. If the tab already has a session, it keeps that session and its board address.
- The session lives in session storage. oidc-client-ts renews the token in the background.
- If sync-server refuses the token with `unauthorised`, the page drops the session and offers sign-in. Other refusals keep the session and show the banner (ADR-0036). For `auth-unavailable`, the banner says the server can't check sign-ins right now (ADR-0041).

## Content-Security-Policy

The build writes the policy into `index.html` as a `<meta http-equiv="Content-Security-Policy">` tag (ADR-0017). `contentSecurityPolicy` in `csp.ts` builds it from `VITE_SYNC_URL`, `VITE_OIDC_AUTHORITY`, `VITE_PROXIMITY_URL`, and `VITE_LIVEKIT_URL`.

- `default-src`, `script-src`, and `style-src` allow `'self'` only. No source allows eval or inline script.
- `connect-src` allows `'self'`, the sync URL origin, and the authority origin. With no sync URL, it allows `ws://*:1234` and `wss://*:1234`. It adds the WebSocket origin of the voice service, and the WebSocket and HTTP origins of the media server (ADR-0103). Without those settings, it allows no voice host.
- `frame-src` allows `'self'` and the authority origin, so silent renewal can finish (ADR-0050). `form-action` allows the authority origin. `frame-src` also allows the players of YouTube, Vimeo, Loom, and Spotify, unless `VITE_PLAYERS` is `off` (ADR-0153). With none of these, it is `'none'`.
- `img-src` allows `'self'` and `blob:`, for pictures that the page fetched itself (ADR-0120). `media-src` allows the same, for videos and sounds. `worker-src` allows `'self'` only.
- `object-src` is `'none'`, and `base-uri` is `'self'`.
- nginx also sends `nosniff`, `Referrer-Policy: same-origin`, and a `Permissions-Policy` that leaves only the microphone. The browser asks for the page each time, and keeps the files under `/assets/` (ADR-0134).
- A build stops when an address of another computer has no TLS.
- nginx sends `Content-Security-Policy: frame-ancestors 'none'` on every response, because a meta tag can't carry that directive.
- `VITE_EMBED_ORIGINS` names the sites that may frame the page, with spaces between them. `frame-rule.ts` writes them into the nginx settings during the image build, and a bad value stops it (ADR-0143).

## Build output

`vite.config.ts` sets Rolldown `codeSplitting` groups (ADR-0021).

- `react` holds `react`, `react-dom`, and `scheduler`.
- `sync` holds `yjs`, `y-indexeddb`, `y-protocols`, `lib0`, and `@hocuspocus/*`.
- `auth` holds `oidc-client-ts`.
- PixiJS stays out of the groups, so its renderer chunks load on demand.
- `App.tsx` imports `board-view.ts` on demand, which keeps the drawing code out of the page's own chunk.
- LiveKit is one chunk of 613 084 bytes, which the page fetches only on a voice join. It has its own limit of 650 000 bytes (ADR-0103).
- The PDF reader is one chunk of 499 778 bytes, which the page fetches with the first PDF file. Its worker, fonts, and licence stand under `/assets/pdf-{version}/` (ADR-0153).
- `bundle-report.ts` exports `CHUNK_LIMIT_BYTES` (500 000), `LIVEKIT_LIMIT_BYTES`, `oversizeChunks(chunks)`, `firstLoad(html)`, `staticImports(script)`, and `rendererPreloads(html)`. The build tests use them.

## Outputs

canvas-web opens a `HocuspocusProvider` for the board name. The provider syncs a Yjs document with sync-server and sends the access token.

## Cursors

- canvas-web sends its pointer in world units as the awareness field `cursor`, at most once per 50 ms (20 per second).
- It sends `null` on `pointerleave`. The last move before a pause always goes out.
- It draws each remote cursor as a DOM element `.remote-cursor` in the overlay. It never draws its own.
- The label shows the stamped name as text content only. The arrow and label take the stamped colour.
- Cursors ignore pointer events, so they never block a click on a note.
- A camera change redraws every cursor. An awareness change redraws only the people that it names, at most once per frame (ADR-0132).
- It draws the frame around the selection of each other person as `.remote-area`, with their name.
- Words show beside the pointer for 8 seconds. A reaction rises from the pointer for 2 seconds. A person without a pointer sends the middle of their view while they speak or react.
- Each `.remote-cursor` carries `data-voice` with `off`, `on`, or `muted`. A muted peer's label shows "(muted)" after the name.

## Voice

`BoardVoice` in `src/board-voice.ts` runs voice for one open board through the `proximity-client` SDK (ADR-0103). The voice bar sits at the bottom left.

### Joining the space

- The page joins the space `board:{id}` after the first `authenticated` event of the board connection. The first opening of a board claims it, so an earlier ticket request would find no member.
- Each join sends the sign-in token and a one-time ticket from `POST /api/v1/boards/{id}/space-ticket`. The ticket request follows no redirect and fails after 8 seconds.
- `BoardPage` owns the connection, so a history reset or a renewed token keeps the call. A page that closes, or a person kept off the board, leaves the space.
- If a join fails, the page tries again after 5 seconds. Each wait doubles, up to 60 seconds, and half of it is random. **Join voice** tries at once.
- The page stops for good when the service or `sync-server` answers `removed`, `not-a-member`, `origin-not-allowed`, `unknown-app`, or `space-tickets-off`. An address or a space name that can't work stops it too.

### Voice controls

- **Join voice** joins voice in the space. The SDK then loads LiveKit and asks for the microphone. The button waits until the page is in the space, or until a first try failed.
- **Mute** and **Unmute** change whether others hear the person. **Leave voice** turns the microphone off.
- If the connection to the service drops, the bar shows "Reconnecting voice" to everyone, and lists nobody. The SDK brings voice and the list back.
- If the visit ends instead, voice stays off until the next click, so no microphone opens by itself. The reason stays in the bar until that click.

The bar shows fixed sentences and never a text from a server.

| Sentence | Cause |
|---|---|
| Voice needs sign-in | The build has no sign-in. No button shows |
| This server has no voice service | No `VITE_PROXIMITY_URL`, `space-tickets-off`, or a service without audio. No button shows |
| Microphone blocked | The person or the browser refused the microphone |
| No free microphone | No microphone, or another program holds it |
| The microphone went away | The microphone stopped during the call |
| Voice is full right now | The service reached a limit of voices |
| Voice has no audio right now | The media server did not answer |
| The server ended your voice | The media server removed the person, or the service ended the call with no other sentence |
| Too many people are on this board for voice | The space is full |
| You have too many boards open for voice. Close a tab. | The person reached the limit of connections |
| The voice service refused your sign-in | The service refused the token or the ticket twice |
| You no longer have voice on this board | The person is no longer a member. No button shows |
| The voice service does not know this page | The service's list lacks this origin or app. No button shows |
| The address of the voice service is wrong | The browser can't open the address. No button shows |
| Voice is out of reach right now | Any other failure |

### Position

`VoicePosition` in `src/voice-position.ts` picks where a person speaks and listens from (ADR-0010).

- It is the own cursor, else the last own cursor, else the world point under the centre of the view.
- Before the first cursor, the start of the view and each camera change move the person.
- The page sends its position right before a voice join, and then only while in voice. People out of voice share no position with the service.

The SDK places each voice and decides who hears whom. The distances of the board are in `deploy/proximity/apps.json`: full volume to 300 units, a fade from 1500 to 2000, and a close at 2400.

### Who is in voice

- The bar lists each other person in voice by name, also for people out of voice (ADR-0091). A muted person reads `(muted)`, and a person with no cursor reads `(off board)`.
- The list and the cursor labels hold one entry per user id. A person with several tabs reads as muted only if no tab in voice sends sound.
- Names come from the service and go through `visibleName` of `board-model`.
- A move of another person changes no view, so React renders nothing.

### Build settings

- `VITE_PROXIMITY_URL` sets the address of the voice service. Blank means no voice, and it has no default.
- `VITE_LIVEKIT_URL` sets the address of the media server for the page's policy. It must equal `LIVEKIT_PUBLIC_URL` of the service.
- The image build stops with only one of the two.

## Note editor

- Enter commits and closes the editor. Shift+Enter adds a line, and Escape commits and closes too. Undo takes the words back (ADR-0140).
- During an input method composition, the editor ignores Enter and Escape (ADR-0036).
- When the editor closes by a key, the canvas takes focus, so Delete and Backspace reach the selected note.

## Drawing toolkit (ADR-0113)

| Gesture | Result |
|---|---|
| Press an item | Selects it, with its group. Shift adds or removes it |
| Drag an item | Moves the selection and snaps it to its neighbours. Control or Command stops the snap, and Alt moves a copy |
| Drag a handle | Resizes the selection. Shift keeps its shape |
| Drag empty board | Pans. With Shift, it selects what the box touches |
| Drag with the pen or highlighter | Draws a stroke. Shift makes it straight |
| Drag with the eraser | Deletes the strokes it touches |
| Drag a frame by its name or edge | Moves it with what lies wholly inside |
| Drag a dot beside an object | Draws a connector. A click adds a joined copy |
| Drag an end of a connector | Joins it to another object, or lets it go |
| Double-click empty board | Adds a note |
| Double-click an item, or press Enter | Opens its text |

| Key | Result |
|---|---|
| 2 | Shows the selection |
| P, M, E, S | Pen, highlighter, eraser, stamp |
| X | Code block. Inside it, Enter starts a line, Tab adds two spaces, and Escape ends it |
| V, H, N, T, L, F, R, O, D | Select, move around, note, text, connector, frame, rectangle, ellipse, diamond |
| Control or Command with an arrow key | Adds a joined copy on that side |
| Control or Command with Z, Shift+Z, A, C, X, V, D | Undo, redo, select all, copy, cut, paste, duplicate |
| Control or Command with G, Shift+G | Group, ungroup |
| `[` and `]` | Send to back, bring to front. With Control or Command, one step |
| Arrow keys | Move by 1, or by 10 with Shift |
| Tab, Shift+Tab, Escape | Next item, previous item, clear the selection |
| +, -, 0, 1 | Zoom in, zoom out, 100%, whole board |

- A locked item doesn't move, change, or go until someone unlocks it.
- Undo takes back the person's own changes only.
- Pasted lines become one note each. A single line, or long text, becomes a text block.

## Test identifiers

| `data-testid` | Element | Shown when |
|---|---|---|
| `board-canvas` | PixiJS canvas | The board mounts |
| `note-editor` | Textarea over a note | A note is in edit mode |
| `note-selection` | Outline around the selection | An item is selected and not in edit mode |
| `ink-pen`, `ink-highlighter`, `ink-eraser` | Drawing tools | A drawing tool is in use |
| `stamp-{name}` | One stamp | The stamp panel is open |
| `choice-search`, `icon-choices`, `emoji-choices` | The search for icons and emoji, and what it finds | The stamp panel is open |
| `note-tools`, `notes-from-list` | The colour of the next note, and the way to a list | The note tool is in use |
| `note-list`, `note-list-text`, `note-list-add` | The dialog that turns lines into notes | A person opened it |
| `code-language`, `code-dark` | The language and the ground of a code block | The code panel is open |
| `open-doc`, `fit-doc` | The way into a document, and the button that shows its whole text on the board | A document is selected |
| `doc-window`, `doc-editor`, `doc-reader` | The wide view, and the text to write or to read | A document is open |
| `doc-level`, `doc-{look}`, `doc-undo` | The looks of the text, and undo | A person writes in a document |
| `doc-read`, `doc-download`, `doc-print`, `doc-close` | The reading view, the Markdown file, the print, and the way back | A document is open |
| `plan`, `plan-window` | The way into the plan, and the plan itself | The board holds a task |
| `plan-lanes`, `plan-table`, `plan-time` | The choice of a view | The plan is open |
| `plan-words`, `plan-person`, `plan-tag`, `plan-by` | The filters, and the grouping | The plan is open |
| `plan-side`, `plan-show` | The chosen tasks, and the way to them on the board | A writer chose a task in the plan |
| `plan-bar`, `grip-start`, `grip-end` | A task on the timeline, and its two ends | The timeline shows |
| `poll-effort` | The button that gives the task the points of the poll | A poll about a task ended |
| `bend`, `bend-new` | A bend of a line, and a place to pull out a new one | A writer chose one line |
| `jumps`, `no-bends` | The choice to jump over lines, and the way to take out all bends | The panel of a line is open |
| `style-lanes`, `lane-name`, `lane-add`, `lanes-down` | The panel of lanes, a name, a new lane, and the way of the lanes | A writer chose one frame |
| `layers`, `layers-panel`, `layer` | The way into the layers, the panel, and one layer | The board is open |
| `layer-new`, `layer-add`, `layer-hide`, `layer-lock`, `layer-take`, `layer-none` | A new layer, its switches, and the way in and out for the selection | The panel of layers is open |
| `diagram-examples` | One example for each kind of diagram | The diagram window is open |
| `part-{name}` | One part of the session panel: `timer`, `writing`, `vote`, `view`, `poll`, `turns`, `groups`, or `music` | The session panel is open |
| `poll`, `poll-count`, `poll-result`, `poll-range` | The question, how many people answered, and the result | A poll runs or ended |
| `turns`, `room`, `music`, `nameless-note` | The pills of turns, of the group, of music, and of hidden names | The activity runs |
| `show-pointers` | The choice to show the pointers of others | The list of keys is open |
| `more-emoji`, `emoji-search` | The way to any emoji as a reaction | The bar of words is open |
| `present`, `present-panel`, `slide-notes`, `notes-field`, `slide-plays` | The list of slides, and what each one holds | Always, and the rest in the open panel |
| `player-laser`, `player-notes`, `player-everyone`, `speaker` | The red light, the window of the speaker, and the talk for everyone | Frames play |
| `talk-screen`, `talk-place`, `talk-leave`, `talk-note`, `talk-join` | The talk of someone else, and the way back to it | Someone presents to everyone |
| `walk`, `walk-record`, `walk-bar`, `walk-pause`, `walk-place`, `walk-pointer` | The recorded walks, and the controls while one records or plays | The panel is open, or a walk runs |
| `link-code` | The QR code of the open link | The board has one |
| `grid`, `grid-snap` | The look of the grid, and the choice to snap | The list of keys is open |
| `guest-door`, `guest-name`, `guest-password`, `guest-enter` | The questions to a visitor of an open link | The link is in the address, and no guest token is |
| `link-panel`, `open-link`, `save-link`, `close-link`, `copy-link`, `copy-embed` | The form for the open link | The owner opens **Share**. The embed code needs `VITE_EMBED_ORIGINS` |
| `link-days`, `link-locked`, `link-password` | The end and password of the link | With the form |
| `session-toggle`, `session-panel` | Session menu and its button | The board draws. The panel shows when open |
| `people` | The other people. A press follows one | Someone else is on the board |
| `timer`, `private-note`, `vote-note`, `following-note` | What the group does now | It goes on |
| `vote-badge` | The dots on one item | A vote runs or has ended |
| `tool-parts`, `part-{name}` | Screens and parts | The board draws. The parts show when their panel is open |
| `style-link`, `link-frame` | The frame that the selection opens | Shapes or text are selected |
| `play`, `player`, `hotspot` | The player and its links | The board holds a frame |
| `pin`, `thread`, `message` | A comment thread | Someone commented. The thread shows when open |
| `comments-toggle`, `thread-list` | The list of threads | The board draws. The list shows when open |
| `tool-picture`, `files-panel`, `add-file`, `add-web`, `add-voice`, `picture-file`, `picture-notice` | The menu for files, web pages, and voice notes | The board draws. The notice shows during an upload or after a failure |
| `stop-file` | Stops the upload of a video or a sound | One runs |
| `web-dialog`, `web-address`, `web-add` | The window for a web address | The person chose **Web page** |
| `voice-recorder`, `voice-finish`, `voice-drop` | The recorder of a voice note | The person chose **Voice note** |
| `play-media`, `open-page`, `read-page`, `crop` | Actions of a card, a video, or a picture | One such object is selected |
| `media-panel`, `media-play`, `media-frame`, `media-close` | The player beside the board | A person pressed play |
| `pdf-dialog`, `pdf-range`, `pdf-page`, `pdf-status`, `pdf-add` | The pages of a PDF file | A writer opened one |
| `crop-dialog`, `crop-part`, `crop-{handle}`, `crop-number-{side}`, `ratio-{name}`, `corners-{name}`, `crop-whole`, `crop-done` | The window that crops a picture | The person chose **Crop** |
| `share`, `share-menu`, `board-file` | Files out and in | The board draws. The menu shows when open |
| `home`, `new-board`, `start-{template}`, `board-card` | The home page, its starts, and one card per board | The address names no board |
| `home-link`, `board-title` | The way home, and the board name | The board draws |
| `board-remove`, `board-remove-yes`, `board-remove-no` | Delete, leave, or forget a board, and the question before it | The home page lists a board |
| `save-png`, `save-pdf`, `save-svg`, `save-json` | Saves the selection or the board. The PDF has a page for each frame | The menu for files is open |
| `keep-template`, `template-name`, `template-keep` | Keeps the selection or the board as a template | A signed-in person opened the menu for files |
| `view-all`, `view-starred`, `view-space`, `view-bin`, `board-order`, `board-star`, `board-move`, `board-space` | Which boards show, their order, their stars, and the space of a board | A person is signed in. The order shows for everyone |
| `space-new`, `space-name`, `space-board`, `space-more`, `space-panel`, `space-invite`, `space-link`, `space-rename`, `space-delete`, `space-leave`, `space-sure`, `space-refused` | A space, its people, and its invite link | A person is signed in |
| `mail-choice`, `mail-address` | When news comes by mail, and where to | The server sends mail |
| `board-names` | The members after an `@` in the text of an object | A member writes |
| `call`, `follow` | The objects that call the person, and the choice to hear of each comment | The list of comments is open |
| `work-toggle`, `work`, `work-row` | Who did what on the board | A person is signed in |
| `copy-place`, `lost-banner` | The link of one object, and the word that its object is gone | One object is selected, or a link leads nowhere |
| `bin`, `bin-restore`, `found-inside`, `found-place`, `template-for` | The bin, the objects that a search finds, and whom a new template is for | A person is signed in |
| `theme`, `install` | The colours of the page, and a button that installs it | The home page, or the window of the keys. The button shows when the browser can install |
| `own-templates`, `own-template`, `template-remove`, `template-remove-yes` | The templates of the person | The gallery is open and the person has some |
| `copy-board` | Copies the board to a new one | The menu for files is open |
| `view-only` | The words "View only" | The person is a viewer |
| `diagram-open`, `diagram-dialog`, `diagram-text`, `diagram-add` | A diagram from text | The gallery of a board is open |
| `lay-down`, `lay-right`, `lay-map` | A layout for joined boxes | The arrange panel is open, and a connector joins two of the boxes |
| `sort-notes` | The orders that the chosen notes can take | The arrange panel is open for two notes or more |
| `keys`, `key-list` | The list of keys | A board is open |
| `selection-status` | What is selected, for a screen reader | A board is open |
| `template-gallery`, `template-{id}` | Gallery, and one template | Someone opened the gallery |
| `link-top`, `link-right`, `link-bottom`, `link-left` | Dots that start a connector | One unlocked object is selected |
| `line-start`, `line-end` | Ends of a connector | One unlocked connector is selected |
| `style-bar` | Controls for the selection | An item is selected and not in edit mode |
| `style-shape`, `style-ends`, `style-colour`, `style-line`, `style-letters`, `style-arrange` | Buttons that open a panel | Every selected item has that style, and one is unlocked |
| `note-delete` | **Delete note** or **Delete 3 items** button in the style bar | The selection isn't locked |
| `tool-select`, `tool-hand`, `tool-note`, `tool-text`, `tool-connector`, `tool-frame`, `tool-templates`, `tool-pen`, `tool-stamps`, `tool-shapes` | Tool rail buttons | The board draws |
| `undo`, `redo`, `zoom-level`, `zoom-fit` | View bar buttons | The board draws |
| `empty-hint` | Text "Double-click to add a note" | The board has no items and draws |
| `connection-banner` | Alert with `data-kind` `refused` and the refusal sentence, or `offline` and "Disconnected, retrying" | The server refused the board, or the provider is not connected |
| `board-error` | Alert that says the board can't start or its drawing surface stopped | The board start failed or took over 10 seconds, or the WebGL context is lost |
| `sign-in` | **Sign in** button | Sign-in is on and the person has no session |
| `started-elsewhere` | Text that points back to the first tab | This tab got the answer to another tab's sign-in |
| `user-name` | The signed-in person's name | The person has a session |
| `sign-out` | **Sign out** button | The person has a session |
| `account-bar` | Name, **Share**, **Agent tokens**, and **Sign out** | The person has a session and a board is open |
| `members-toggle` | **Share** button with `aria-expanded` | The account bar shows |
| `shared-computer` | The choice that other people use this computer too | Signed out |
| `hand-over` | The question before a board gets a new owner | The owner chose **Make owner** |
| `members-panel` | Member list, and the owner's invite buttons | The person opened **Share** |
| `invite-link` | The new invite link | The owner created an invite |
| `refused-page` | Alert with the refusal sentence | The server refused the person, or refused their invite |
| `new-board` | **Start a new board** button | The refused page shows |
| `text-tools` | Buttons that mark text: bold, italic, lists, and a link | A person writes in an object other than a frame |
| `tag`, `new-tag`, `unsign` | The tags of the board, a new tag, and a button that takes the name off | The person opened **Tags and writer** on notes |
| `web-link` | A web address from the text of an object | The person opened **Links in the text**, or a viewer chose the object |
| `mention-list` | The members whose names fit | A signed-in person typed `@` in a comment |
| `mention` | A name in a message | The message names someone |
| `news`, `notice`, `news-clear` | The comments that name or answer the person, and a button that clears them | The home page has notices |
| `cell-mark` | An outline of the chosen cell | The person clicked a cell of a table |
| `rowAbove`, `rowBelow`, `deleteRow`, `columnLeft`, `columnRight`, `deleteColumn`, `wider`, `narrower`, `table-head` | Buttons for rows, columns, and the head row | The person opened **Rows and columns** on a table |
| `status-todo`, `status-doing`, `status-review`, `status-blocked`, `status-done`, `task-person`, `task-me`, `task-due` | The status, person, and day of a task | The person opened **Status, person, and day** on tasks |
| `find-bar`, `find-words`, `find-count`, `find-next` | Search on the board | The person opened the search |
| `replace-words`, `replace-one`, `replace-all` | Other words for the found ones | A writer opened the search |
| `commands`, `palette`, `palette-words`, `command-{id}` | The button for the command list, the list, its field, and one choice | The board is open. The list shows after Ctrl+K |
| `rows-dialog`, `rows-notes`, `rows-tasks`, `rows-table`, `rows-named`, `rows-count`, `rows-preview`, `rows-add` | What the rows of a file become | A writer opened a CSV file |
| `backup`, `backup-save`, `backup-step`, `backup-open`, `backup-file`, `backup-notice`, `backup-board` | A backup, and the boards in one | The home page is open. `backup-save` needs a sign-in |
| `talk-bar`, `talk-words`, `talk-send`, `my-words` | Words and reactions | The person opened the bar |
| `find`, `talk`, `map` | Buttons for search, talk, and the small map | Always |
| `history` | Button for the version history | Always |
| `versions`, `version-stage`, `version`, `version-back`, `version-copy`, `versions-close` | The window of the history | The person opened it |
| `small-map` | Map of the whole board | The person turned it on |
| `remote-area` | Frame around the selection of another person | A peer has a selection |
| `reaction` | Rising emoji | A person reacted in the last 2 seconds |
| `remote-cursor` | Arrow and name label of another person | A peer has a cursor on the board |
| `voice-join` | **Join voice** button, disabled while it joins or the space is not ready | The person is out of voice, and the page offers voice |
| `voice-mute` | **Mute** or **Unmute** button with `aria-pressed` | The person is in voice |
| `voice-leave` | **Leave voice** button | The person is in voice |
| `voice-error` | Alert with the sentence of a failure | Voice failed |
| `voice-note` | Sentence that says why the page has no voice | The build has no sign-in, or no voice service exists |
| `voice-status` | Text "Reconnecting voice" | The audio or the connection to the space is away for a moment |
| `voice-roster` | List of the other people in voice, with marks | Another person is in voice |

## Test hooks

The hooks exist on the Vite dev server only. A production build drops them (ADR-0018).

### `window.__board`

canvas-web sets `window.__board` after it creates the PixiJS view. It removes the hook on unmount.

- `listNotes()` returns the notes from board-model.
- `listItems()` returns every item from board-model.
- `camera()` returns the camera as `{ x, y, zoom }`.
- `setNoteText(id, text)` writes the note text through board-model.
- `remoteCursors()` returns each drawn remote cursor as `{ name, colour, x, y, voice }`. `x` and `y` are in world units.

### `window.__voice`

canvas-web sets `window.__voice` when a page that offers voice mounts. It removes the hook on unmount. Out of the space, the lists are empty.

- `status()` returns `off`, `joining`, `on`, or `reconnecting`.
- `muted()` returns the mute flag.
- `peerId()` returns the id of this page in the space, or `undefined` out of it.
- `people()` returns everyone in the space, this person included.
- `hearing()` returns the peer ids whose voices play now.
- `levels()` returns `{ left, right, total }` in dB. The ears cover 2 to 8 kHz, where the head shadows sound.
- `targets()` returns the listener and the place and gain of each voice.
- `stats()` returns a promise of the received bytes and audio energy per peer.

## History reset recovery

- On close reason `board-reset`, the page keeps its notes if it had unsent changes, clears its offline copy, and opens a new sync (ADR-0078).
- After the first sync, it reapplies those notes with `reapplyNotes`. A banner with `data-testid="reset-banner"` states how many notes it reapplied.

## The app and its files

- `/manifest.json` and the icons beside it let a browser install the page (ADR-0140).
- `/sw.js` is the service worker of the built page. It keeps the files of the page, and never an answer of a server.
- The worker asks the network for the page first. It uses its own copy without a network, or when the server answers 5xx.
- The browser keeps the order of the boards under `live-board:order`.
- The browser keeps the choice of colours under `live-board:theme`, as `system`, `light`, or `dark`.
