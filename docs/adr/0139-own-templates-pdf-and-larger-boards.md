---
title: "ADR 0139: Own templates, a PDF of frames, and larger boards"
summary: "A person keeps board files as templates. The page writes the PDF, and a board holds 8 MiB."
status: "accepted"
component: "board-model"
version: "0.114.0"
---
# ADR-0139 - Own templates, a PDF of frames, and larger boards

**Feature:** 0000155-reuse-and-output
**Decided by:** agent
**Date:** 2026-12-31T23:41:08Z

## Context

Good work stayed on one board. A person couldn't keep a set-up, hand out frames as pages, or paste a picture on another board. A board ended at 4 MiB.

## Decision

- **Templates:** a template is a board file with its pictures, in the new table `personal_templates`. Only its owner reads it. The change adds a table and touches no other.
- **Caps:** 30 templates of up to 5 MiB for each person.
- **PDF:** the page writes it with one JPEG picture per frame, in the order of the player. Without frames, the drawing is one page.
- **Pictures:** a copy names the board that it came from. A paste reads each picture there and adds it here, with the rights of the person. The bytes stay, so the id stays.
- **Size:** a board holds 8 MiB, and a board file 20,000 objects.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Templates for a group | Shared by a team | Needs groups, roles, and rules | A board or a board file does this today |
| A PDF library | Text that a reader can select | A new dependency for fonts in every script | A picture looks the same as the board |
| The server copies pictures between boards | Fewer requests | A second way past the membership check | The page has both rights already |
| Boards of 16 MiB | More room | One size check blocks the server for about 0.9 s | A smaller board takes less |

## Consequences

**Positive:** a person starts from their own work, and shares frames with someone who has no account.

**Negative:** nobody can select the text in the PDF, and a screen reader finds none.

**Risks:** a size check near the cap holds up other boards for a moment.
