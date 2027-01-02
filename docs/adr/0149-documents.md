---
title: "ADR 0149: A document is live Markdown, and CodeMirror edits it in a shadow root"
summary: "One more kind of object holds Markdown. The board, the files, and the reading view draw from the same blocks. CodeMirror loads when a person opens a document."
status: "accepted"
component: "board-model, canvas-web, agent-mcp"
version: "0.123.0"
---
# ADR-0149 - A document is live Markdown, and CodeMirror edits it in a shadow root

**Feature:** 0000165-documents
**Decided by:** agent
**Date:** 2027-01-02T09:45:00Z

## Context

Longer text had no place on a board. A text block holds 2,000 characters and knows no headings.

## Decision

- The kind `doc` holds Markdown in a live text of up to 50,000 characters. It syncs, stores, and undoes as other objects do.
- `board-model` reads the Markdown into blocks. The board, the SVG files, and the reading view all draw from them.
- The board lays out only as much as fits in the box. Three dots say that there is more.
- CodeMirror 6 edits the text. It shows each look, and hides the marks on lines without the caret.
- The editor lives in a shadow root. There it adds its styles through the page's script, so the content policy stays as it was.
- Each key goes to the live text at once, through a small binding of our own. The board's undo manager keeps the steps.
- Pasted or dropped text with Markdown headings or tables becomes a document, and so does text over 2,000 characters.
- A line over 4,000 characters shows its marks as they are, because the search for marks slows down with length.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| ProseMirror or Tiptap with a tree in Yjs | Looks like a word processor | A second text format for agents, search, and files | Markdown serves all of them |
| A text field with a preview beside it | No new dependency | Two halves, and no looks while writing | Harder to read and write |
| An editor of our own | No new dependency | Caret, touch, and input methods take years | CodeMirror has them |
| `y-codemirror.next` | Ready-made | Its undo knows nothing of the board | The binding is 60 lines |

## Consequences

**Positive:** a brief lies beside the sketches. Agents read and write it as plain Markdown.

**Negative:** a table opens as Markdown text when the caret goes in. A document holds no pictures, and shows no carets of others.

**Risks:** the editor adds a file of 280 KB, which loads on demand. Unit tests don't reach `doc-editor.ts`, so the browser suite covers it.
