---
title: "ADR 0148: The server mails unread news, and an object keeps the accounts that it names"
summary: "News waits 10 minutes for its reader, then goes out in one mail. An object holds account ids beside its text, and the server counts who did what."
status: "accepted"
component: "board-model, canvas-web, sync-server"
version: "0.122.0"
---
# ADR-0148 - The server mails unread news, and an object keeps the accounts that it names

**Feature:** 0000164-mail-and-activity
**Decided by:** agent
**Date:** 2027-01-02T09:08:00Z

## Context

News showed on the home page alone, and only for comments. Nobody saw who had changed a board.

## Decision

- News that waits 10 minutes goes out in one mail. Each person chooses soon, once a day, or never.
- The server uses the mail server of the operator through `nodemailer`. Without `SMTP_HOST`, it sends nothing.
- The address comes from the token, and only when Keycloak has checked it.
- A link in the mail opens a page with a button, and the button stops the mails. A mail program that opens links changes nothing.
- An object has the field `named` with account ids beside its text. The server tells each new one of them, if they can open the board.
- A card tells the member with exactly the name that someone gives it. Two members with one name both hear of it.
- Names that someone writes during private writing wait for the end of the round.
- The server counts the objects that each person adds, changes, and deletes. A row covers one stretch of work and holds no words.
- The address `#{board}?at={id}` opens an object or a comment. The server never sees it.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A mail for each item | Fast | Many mails in a busy hour | One mail is enough |
| Find names in the text on the server | No new field | Two people can share a name | The page knows whom a person picked |
| Ask Keycloak for addresses | No copy of an address | The server needs rights over all accounts | The token has it already |
| Keep each change with its words | A full record | It holds private words, and it grows fast | Versions show older words |
| Mail from the page | No server work | It needs an open page | Mail matters when the page is closed |

## Consequences

**Positive:** a question reaches a person who isn't on the page.

**Negative:** a person gets mail only after one visit, which gives the server their address. The name of a card is text, so a misspelt name calls nobody.

**Risks:** the mail holds up to 200 characters of each item. A new dependency handles the mail.
