---
title: "ADR 0135: Marks in plain text, tags, and writers"
summary: "Text takes bold, italic, lists, and links as a small part of Markdown. Notes hold tags and the name of their writer."
status: "accepted"
component: "board-model"
version: "0.110.0"
---
# ADR-0135 - Marks in plain text, tags, and writers

**Feature:** 0000151-rich-notes
**Decided by:** agent
**Date:** 2026-12-31T22:32:08Z

## Context

Text on the board has one look. People can't mark a word, write a list, or open a link. They can't sort notes by topic or see who wrote one.

## Decision

- **Marks:** text stays plain, and the page reads `**bold**`, `*italic*`, lists, web addresses, and `[words](address)`. A star beside a letter on its outer side stays a star.
- **Editor:** buttons and keys write the marks, which stay in sight while a person types. A new line goes on with a list.
- **Drawing:** one function places the styled lines for the board and for SVG files. Text of one look keeps its fast way.
- **Links:** only http and https open, from a panel, in a new tab that learns nothing about the board.
- **Tags:** a note holds up to 5 tags in one string, and the search finds them.
- **Writer:** a new note carries the display name of a signed-in person. During private writing it carries none. Anyone who can edit takes a name off.
- **Agents:** a note from an agent carries the name of its token. No agent sets another name.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Styles as Yjs marks with an editor that hides them | People see the final look | A large new part for text entry in every browser, and agents need a second format | The stored text here can feed such an editor later |
| A link opens on a click on the board | One press | People open pages while they move notes | A panel works with keys too |
| The account in place of the name | Survives a new name | Every reader needs a list of accounts | Comments store the name as well |

## Consequences

**Positive:** older pages, files, and agents read the same text.

**Negative:** a person sees stars while they write.

**Risks:** two people who edit one marked word at once can break its marks. The words stay.
