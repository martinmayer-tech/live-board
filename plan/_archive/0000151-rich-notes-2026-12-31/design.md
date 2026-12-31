# Design - 0000151-rich-notes

## Feature
- Problem: text on the board has one look. People can't mark a word, write a list, or open a link. A note has no tag, and nobody sees who wrote it.
- Adoption mode: standard-iterative
- Feature ID: 0000151-rich-notes
- Backlog: none

## Product Layer
- User stories: mark words, write lists, open links, tag notes and find them, and see who wrote a note.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: older boards read as before. Private writing shows no name.
- Integrations: none

## Architecture Layer
- Text stays plain text with a small part of Markdown, so agents, files, and older pages read it.
- Security: a link opens only http and https addresses, in a new tab with no reference to the board.
- Data privacy: a note stores the display name of its writer, as a comment does. Anyone who can edit takes the name off.

## Engineering Layer
- `board-model` parses the marks, and notes get the optional fields `tags` and `author`.
- `canvas-web` lays out styled lines once, for the board and for SVG files. The text editor gets buttons and keys.
- `sync-server` signs the notes of an agent with the name of its token.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: notes, shapes, text blocks, and connector labels.
- Out: headings, underline, colours for single words, and tick boxes. Cards come in 0000152.

## Assumptions
- People accept marks such as ** while they type. If wrong, an editor that hides them can use the same stored text.

## Risks
- Old text holds a star by chance. Likelihood low, impact low. A mark needs letters beside it on the inner side.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 10:17 PM UTC
