---
title: "Board model interface contract"
summary: "The exported functions, types, constants, and error cases of board-model."
---
# Interface contract

The package exports these names from `src/index.ts`. Write functions run in one Yjs transaction.

## Types

- `Note`: `id`, `x`, `y`, `w`, `h`, `text`, `colour`.
- `NewNote`: callers pass `x` and `y`. The other fields are optional.

## createNote(doc: Y.Doc, input: NewNote): string

Adds a note and returns its id. Defaults: `w` 200, `h` 120, `text` `""`, `colour` `#ffe58a`. Without `id`, it generates 21 characters.

Every writer turns each lone surrogate into U+FFFD before it stores text, so all replicas read the same characters (ADR-0033).

Throws `BoardModelError` when:

- `x` or `y` is not finite, or lies past 1e9 from zero (ADR-0084).
- `w` or `h` is not finite or is outside 40 to 2,000.
- `text` is over 2,000 characters.
- `colour` does not match `^#[0-9a-f]{6}$`.
- `id` is not 1 to 64 characters of A-Z, a-z, 0-9, `_`, or `-`.
- `id` already exists.

## moveNote(doc: Y.Doc, id: string, x: number, y: number): void

Sets `x` and `y`. Throws `BoardModelError` when either is not finite or lies past 1e9 from zero, or the note is missing.

## setNoteText(doc: Y.Doc, id: string, text: string): void

Replaces the text. Writes nothing when the text matches and holds no embed. The written range never splits a surrogate pair (ADR-0026). If the text holds an embed, it replaces the whole text, which drops the embed (ADR-0033). Throws `BoardModelError` when `text` is over 2,000 characters and longer than the current text, the note is missing, or the note has no text field.

## beginTextEdit(doc: Y.Doc, id: string): TextEdit

Starts an editor session on a note's text (ADR-0026). `TextEdit.text` holds the text at the start. `TextEdit.commit(next)` writes only the range where `next` differs from that text, mapped onto the current text. Edits that others made outside that range survive. `commit` reads CR and CRLF in the start text as LF, as a textarea does, and keeps them outside the range (ADR-0043). An unchanged text writes nothing. If the text held an embed at the start or holds one now, `commit` replaces the whole text.

`commit` writes once. It returns `false` on a later call, or when the note or its text is gone. It throws `BoardModelError` when `next` is over 2,000 characters and longer than the start text. `beginTextEdit` records the text items in one walk (ADR-0043). `beginTextEdit` throws it when the note is missing.

## deleteNote(doc: Y.Doc, id: string): boolean

Removes the note in one transaction and returns `true`. Returns `false` and writes nothing when no note has the id. Never throws `BoardModelError` (ADR-0019).

## listNotes(doc: Y.Doc): Note[]

Returns valid notes sorted by `id`. Skips entries with a missing or invalid field, or a position past 1e9. A `text` field must be exactly a `Y.Text`, so a `Y.XmlText` makes the note invalid. `text` holds only the string parts, without embeds. Cuts `text` to 2,000 characters, or 1,999 when the cut would split a surrogate pair. Never throws `BoardModelError`.

## History reset (ADR-0078)

- `rebuildBoard(doc)` returns a new document with the same notes and no overwrite history. Its `meta` map holds the retired clocks under `retiredClocks`.
- `retiredClocks(doc)` returns the merged state vector of every replaced history, or an empty map.
- `holdsRetired(update, retired)` is true when an update holds a struct or delete below a retired clock, or does not decode.
- `historyRatio(doc)` returns the stored size, the rebuilt size, and their ratio.
- `reapplyNotes(target, local)` writes each local note that the target lacks or differs on, field by field, and returns the count.

## Elements (ADR-0112)

- `SHAPES`, `ALIGNS`, `NO_PAINT`, `MAX_ELEMENT_SIZE`, and `Z_LIMIT` export the element limits.
- `createElement(doc, input)` adds an element and returns its id. It throws `BoardModelError` for an unknown kind or a field that breaks its rule.
- `listElements(doc)` returns valid elements. It never throws.

| Kind | Fields beside `id`, `kind`, `x`, `y`, `w`, `h`, `z`, `group`, `locked` |
|------|------|
| `shape` | `shape`, `text`, `fill`, `stroke`, `strokeWidth`, `dashed`, `textColour`, `fontSize`, `bold`, `align` |
| `text` | `text`, `textColour`, `fontSize`, `bold`, `align` |
| `frame` | `x`, `y`, `w`, `h`, `text`, `fill`. It lies behind the other kinds, and stores no contents (ADR-0115) |
| `ink` | `x`, `y`, `w`, `h`, `points`, `stroke`, `strokeWidth`, `highlight` |
| `stamp` | `x`, `y`, `w`, `h`, `stamp` |
| `icon` | `path`, `name`, `stroke`, `link` (ADR-0144) |
| `code` | `text`, `language`, `dark`, `fontSize` (ADR-0144) |
| `connector` | `from`, `to`, `fromSide`, `toSide`, `fromX`, `fromY`, `toX`, `toY`, `route`, `startHead`, `endHead`, `text`, `stroke`, `strokeWidth`, `dashed`, `textColour`, `fontSize`, `bold` |

A connector stores no box. `from` and `to` hold an object id, or `""` for a loose end.

## Marks, tags, and writers (ADR-0135)

- `parseText(text)` returns styled lines, and `isStyled(lines)` says whether they hold a mark.
- `plainText(text)` returns the words alone, and `linksIn(text)` each web address once.
- `tagsOf(tags)` and `joinTags(list)` read and write the field `tags`: at most `MAX_TAGS` tags of `MAX_TAG_LENGTH` characters.
- A note may hold `author`, the display name of its writer. `addFacts(doc, items, author)` signs the notes of an agent.

## Tables and tasks (ADR-0136)

- `cellsOf(text)` and `joinCells(rows)` read and write the field `cells` of a `table`. A table holds up to 100 rows, 20 columns, and 10,000 characters.
- `columnShares(columns, count)` returns the share of each column. `joinShares(widths)` writes them.
- `insertRow`, `deleteRow`, `insertColumn`, and `deleteColumn` take the document, the id, and a place. They return `false` when the table is full, or has one row or column left.
- `beginCellEdit(doc, id, row, column)` edits one cell as `beginTextEdit` edits a text. Changes around the cell move it.
- A `card` holds `status`, one of `STATUSES`, `person`, and `due`, a day such as 2026-12-31.

## Comments (ADR-0119, ADR-0137)

- `startThread(doc, pin, author, text, at, to)` and `reply(doc, id, author, text, at, to)` write a message. `to` lists the people whom it names, at most `MAX_MENTIONS`.
- `listThreads(doc)` returns the threads. A message holds `to` only when it names someone.

## Layouts (ADR-0138)

`layOutBoxes(boxes, links, direction)` places boxes in layers. It returns the place of each box and the sides of each link. Past `MAX_DIAGRAM_NODES` boxes or 500 links, it returns no sides.

## Connectors (ADR-0114)

- `ROUTES`, `LINE_HEADS`, and `LINK_SIDES` export the choices.
- `listItems` gives each connector a box, and its ends as `startX`, `startY`, `startSide`, `endX`, `endY`, and `endSide`.
- `connectorPoints(line)` returns the line as points, and `middleOf(points)` returns the place of the label.
- `anchorOf(target, side)` returns the point where a connector meets an object. `sideToward(from, to)` picks a side.
- `movePatch(item, dx, dy)` returns the patch that moves an item. For a connector, it moves only the loose ends.

## Session (ADR-0117)

- `readSession(doc)` returns the timer, the round, the vote, and the leader. A bad value reads as nothing.
- `castVote` adds or removes one dot, and `readBallots` counts the valid ones.
- `startPoll`, `answerPoll`, `closePoll`, and `clearPoll` run a poll, and `readPollResult` counts its answers (ADR-0145). `rangeOf` gives the average and the range of an estimate.
- `startTurns` and `nextTurn` give turns by chance. `startRooms` spreads people over frames, and `roomOf` names the frame of one.
- `setMusic` and `setNameless` set the music and the work without names.
- `setTalk` shows a frame on every page, or ends the talk (ADR-0146). `readTrack`, `walkStep`, and `walkAt` check, build, and play the track of a recorded walk.
- `authorMark` makes the value of `by`, which a new item carries during private writing.
- The presence of a person may hold `view`, the box that they see.

## Comments (ADR-0119)

- `listThreads(doc)` returns the threads that a page can show, from the oldest to the newest.
- `startThread`, `reply`, `resolveThread`, `deleteMessage`, and `deleteThread` change them.
- `placeOf(pin, items)` returns where a thread is now.

## Pictures (ADR-0120)

- An `image` element holds `picture`, the SHA-256 hash of the bytes in base64url. `alt` says what it shows, in at most 300 characters.
- `itemsToJson(items, pictures)` puts the bytes of pictures in a board file. `picturesFromJson(json)` reads them, and drops every other value.
- `crop` holds the part that shows, as `x,y,w,h` in ten-thousandths. `cropOf(text)` reads it, and `joinCrop(crop)` writes it. `corners` is `square`, `round`, or `circle` (ADR-0153).

## Web pages and media (ADR-0153)

- A `web` element holds `url`, `title`, `about`, `site`, and the picture `cover`. `isWebAddress(text)` takes only `http` and `https` addresses without a name or a password.
- A `media` element holds `file`, `type`, `name`, `seconds`, and `cover`. The type is `video` or `sound`.
- `itemsToJson(items, pictures, media)` puts media files in a board file too. `mediaFromJson(json)` reads them.
- `siteOf(url)` gives the host without `www.`, and `clockOf(seconds)` a length such as `1:05`.

## Title (ADR-0121)

- The `meta` map holds `title`. `readTitle(doc)` returns at most 100 visible characters, or `""`.
- `setTitle(doc, title)` cleans the title, and writes nothing when it stays the same.

## Facts and diagrams (ADR-0122)

- `listFacts(doc)` gives every object that an agent may read, without fields at their default.
- `addFacts(doc, inputs)` adds objects that name each other, and returns their ids. `changeFacts(doc, changes)` changes objects. Both throw a `BoardModelError` that names the bad object. They may leave a part behind, so run them on a copy.
- `diagramFromText(text)` gives `{ items, w, h }` for `addFacts`, or `{ problem }`. A text holds at most 20,000 characters, 200 boxes, and 500 links.

## Reading a large board (ADR-0123)

`new ItemReader(doc)` watches a document. `read()` gives the list of `listItems`, and reads only what changed since the last call. An object that didn't change stays the same object. `stop()` ends the watch.

## Ink (ADR-0116)

- `points` is a string of pairs, such as `0,0 5000,10000`. Each number is a share of the box, from 0 to 10,000.
- `encodeInk(line)` returns the box and the points of a line. `inkLine(ink)` returns the line in world units.
- `STAMPS` lists the 16 stamps at hand, and `isEmoji(value)` is true for any one emoji (ADR-0144).
- `isIconPath(value)` is true for path data that a page can draw as an icon, up to `MAX_ICON_PATH` characters.
- `LANGUAGES` lists the languages of a code block, and `MAX_CODE_LENGTH` is 10,000.

## Documents (ADR-0149)

- The kind `doc` holds live Markdown in `text`, up to `MAX_DOC_TEXT`, which is 50,000 characters.
- `parseDoc(text)` returns the blocks of a document in order. A table and a code block name their first line and how many lines they take.
- `plainDoc(text)` returns the words without marks, and `docTitle(text)` the first heading or the first words.
- `taskAt(text, line)` tells where the mark of a task stands, and whether it holds a tick.
- `liveTextOf(doc, id)` returns the `Y.Text` of an object for an editor that writes each key at once.
- A line longer than `MAX_MARKED_LINE` shows its marks as they are.

## Plans (ADR-0150)

- A `card` also holds `start`, `effort` from 0 to `MAX_EFFORT`, `tags` as a note has them, and `steps`.
- `steps` is live text with a Markdown task on each line. `stepsOf(steps)` reads it, and `joinSteps(steps)` writes it.
- `taskLinks(items)` gives the order of the tasks. A connector with one arrow points at the task that waits.
- `daysOf(task)` gives the first and the last day. `clashes(link)` is true when a task starts before the other one ends.
- A poll may name the task in `item`, and `effortFrom(counts)` gives the points that most people chose.

## Lines, lanes, and layers (ADR-0151)

- `bends` of a connector holds places on the board. `bendsOf(bends)` reads them, `joinBends(points)` writes them, and `connectorPoints(line)` goes through them.
- `stretchMiddles(line)` gives the middle of each stretch between two stops.
- `listItems(doc)` fills `hops` of a connector with the places where it jumps over others. Nobody stores it.
- `lanesOf(frame)` gives the place of each lane and of its name. `laneNames(lanes)` and `joinLanes(names)` read and write the names.
- `listLayers(doc)`, `addLayer(doc, name)`, `changeLayer(doc, id, patch)`, and `deleteLayer(doc, id)` work with the layers.
- `onLayers(items, layers)` leaves out the objects of hidden layers, and locks those of locked ones.
- `changeFacts` refuses a change of an object in a locked layer, unless the change moves it to another one.
- `diagramFromText(text)` reads Mermaid and PlantUML. `moveDiagram(items, dx, dy)` moves the result.

## Rows (ADR-0152)

- `readCsv(text)` gives the rows of CSV text. It finds out whether commas, semicolons, or tabs part the cells. It reads 5,000 rows at most.
- `writeCsv(rows)` writes CSV. A cell that a spreadsheet would run gets a mark in front.
- `boardFileOf(items)` gives the parts of a board file, which `itemsToJson(items)` writes as text.

## Items (ADR-0112)

An item is a note with `kind` set to `note`, or an element. Each write runs in one transaction.

- `listItems(doc)` returns every item by `z` and then by id.
- `addItem(doc, input)` adds one item above the others, and returns its id.
- `updateItems(doc, patches)` writes the given fields of each item. It skips an item that is gone, and fields that the kind lacks. A value that breaks its rule throws `BoardModelError`.
- `deleteItems(doc, ids)` removes items and returns the count.
- `pasteItems(doc, items, dx, dy)` adds copies with new ids and new groups, and returns the ids.
- `reorderItems(doc, ids, move)` moves items to `front`, `back`, `forward`, or `backward`.
- `groupItems(doc, ids)` and `ungroupItems(doc, ids)` set and clear the group. `withGroups(items, ids)` widens a list of ids to whole groups.
- `itemsToJson(items)` and `itemsFromJson(text)` carry items as JSON. It drops a malformed item, and text that isn't a board gives `undefined`. One import takes at most 20,000 items.

## BoardModelError

An `Error` subclass named `BoardModelError`. The three write functions throw it.

## Presence

Presence holds the short-lived state of one person on a board. It travels as Yjs awareness, and nothing stores it (ADR-0008).

- `Cursor`: `x` and `y` in world units.
- `PresenceUser`: `id`, `name`, `colour`.
- `Presence`: `user` and `cursor`. `cursor` holds a `Cursor` or `null`.
- A presence may also hold `area`, `words`, and `reaction` (ADR-0132). `area` is the frame around the selection. `words` hold up to `MAX_WORDS_LENGTH` (120) visible characters. `reaction` is any single emoji with a number that counts up (ADR-0145).
- `restoreItems(target, source)` makes the objects of one board those of another in one transaction, and returns how many it changed. The name, the comments, and the session stay (ADR-0133).
- `visibleWords(text)` returns the words as others see them.
- `PRESENCE_MAX_BYTES` is 1024. sync-server drops a state whose JSON text takes more than 1024 bytes in UTF-8.
- `POSITION_LIMIT` is 1e9, the largest absolute world coordinate of a cursor or note. `CURSOR_LIMIT` names the same value.
- `MAX_NAME_LENGTH` is 64. `stampPresence` and `readPresence` cut a longer name, and drop a trailing surrogate half (ADR-0084). First they remove control, format, surrogate, and line and paragraph separator characters (ADR-0091).
- `visibleName(name)` cleans and cuts a name in that way, for names that come from another service (ADR-0103).
- `MAX_ID_LENGTH` is 128. A longer user id gives `undefined`.
- `ID_PATTERN`, `COLOUR_PATTERN`, `MIN_SIZE`, `MAX_SIZE`, and `MAX_TEXT_LENGTH` export the note limits for other components.
- `USER_COLOURS` holds 12 colours. White text on each has a contrast ratio of at least 4.5.
- `parseCursor(value)` returns a `Cursor`, `null` for `null`, or `undefined` for a malformed value. It drops extra fields.
- `colourForUser(id)` picks a stable colour from `USER_COLOURS` with a 32-bit FNV-1a hash.
- `stampPresence(state, user)` returns the given user with its colour, plus the cursor. A missing cursor becomes `null`. It takes any value, and returns `undefined` for a value that isn't a plain object, or for a malformed cursor.
- `readPresence(state)` returns a relayed `Presence`, or `undefined` when the user or cursor fails the checks. The colour must come from `USER_COLOURS` (ADR-0051).
- Each item has `named`, the accounts that its text names, with spaces between them (ADR-0148). It holds 10 at most. A copy and a file name nobody, and agents neither see nor set it.
- `readItem(doc, id)` returns one item, or undefined.
- `digestOf(doc)` returns a small drawing and the words of a board, without private writing (ADR-0147). `placesOf` finds the objects that hold a word.

The presence functions never throw.
