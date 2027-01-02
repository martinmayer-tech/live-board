# Design - 0000165-documents

## Feature
- Problem: longer text has no good place. A text block holds 2,000 characters and knows no headings.
- Adoption mode: standard-iterative
- Feature ID: 0000165-documents
- Backlog: none

## Product Layer
- User stories: a product lead keeps the brief beside the sketches, and the team writes in it during the call. A writer drops a Markdown file on the board.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- A document is one more kind of object with live Markdown text, so it syncs, stores, and undoes like the others.
- `board-model` reads the Markdown into blocks. The board, the files, and the page for readers all draw from those blocks.
- The editor is CodeMirror in a shadow root, which the content policy allows without new styles in the page.
- The page loads the editor only when a person opens a document.

## Engineering Layer
- `board-model`: the kind `doc`, and a reader of Markdown blocks.
- `canvas-web`: a layout for the board and for files, the wide view, and the import of text.
- `sync-server` and `agent-mcp`: words about the new kind.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: the above.
- Out: pictures inside a document, comments on a line, and names after an at sign in a document.

## Assumptions
- A document stays under 50,000 characters.

## Risks
- The editor is a large part of the page. It loads only on demand, and under the limit for one file.

## Dependencies
- Approved dependencies: `@codemirror/state`, `@codemirror/view`, and `@codemirror/commands` (MIT) for the editor

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 09:24 AM UTC
