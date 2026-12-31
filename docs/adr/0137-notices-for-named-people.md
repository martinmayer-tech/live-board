---
title: "ADR 0137: Notices for people whom a comment names"
summary: "A comment names members. The server writes a notice for each person whom a message names or answers, and the home page lists them."
status: "accepted"
component: "sync-server"
version: "0.112.0"
---
# ADR-0137 - Notices for people whom a comment names

**Feature:** 0000153-mentions
**Decided by:** agent
**Date:** 2026-12-31T23:11:33Z

## Context

A comment reaches only people who open the board and look for it. The server can't see from a message alone who wrote it, since each page writes its own messages.

## Decision

- **Names:** a person types `@` and chooses a member. The message keeps the ids and names of up to 10 people.
- **Notices:** the server watches the comments of open boards. A new message gives a notice to each person whom it names, and to those who wrote before it in the thread.
- **Proof:** the connection says who sends. A message in the name of someone else gives no notice.
- **Reach:** a notice goes to members of the board alone, and shows only while they are members.
- **Page:** the home page lists the notices under **New for you**. A press opens the board at the thread. On a board, a pin with news stands out.
- **End:** a notice goes when the person opens the thread, when the message goes, or after 30 days. Each person has at most 100.
- **Table:** `board_notices` holds the start of each comment, so the home page loads no board.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Mail for each mention | Reaches people who are away | Needs settings for each person, and a way out of the mails | The notices can feed mails later |
| Read all boards when the home page opens | No table | Slow for people with many boards | The page asks each time it shows |
| The page writes the notice | Less work for the server | A person could write notices in any name | The connection gives proof |

## Consequences

**Positive:** people find questions for them in one place, and answers from agents too.

**Negative:** a person who never opens the page hears nothing.

**Risks:** a comment that arrives while the database is down gives no notice. The comment stays on the board.
