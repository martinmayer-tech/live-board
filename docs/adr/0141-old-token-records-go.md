---
title: "ADR 0141: The record of an agent token goes 30 days after its last day"
summary: "The daily clean-up deletes old token records. A list holds at most 200 records, with live ones first."
status: "accepted"
component: "sync-server"
version: "0.116.0"
---
# ADR-0141 - The record of an agent token goes 30 days after its last day

**Feature:** 0000157-quiet-upkeep
**Decided by:** agent
**Date:** 2027-01-01T00:03:47Z

## Context

`agent_tokens` kept the record of each token for ever, with its name and its boards. The list sent them all. A person can issue and revoke tokens without end, so both grow.

Backlog entry 0000106 asked for a human decision on a delete policy. The human then asked the agent to clear the backlog.

## Decision

- The daily clean-up of deleted boards also deletes each record whose token expired more than 30 days ago.
- The time counts from the last day of the token, not from the revoke. So a record never goes while its token could still pass the check of its date.
- The list holds at most 200 records, live ones first. A person has at most 50 live tokens, so none is ever missing.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Delete a record at its revoke | Smallest table | Nobody can see that a token was revoked | A person checks this after a leak |
| Keep the records, and page the list | Full history | The table and the names in it stay for ever | Nobody reads old pages |
| A setting for the 30 days | Each server chooses | One more setting to explain | The number of deleted boards is fixed too |

## Consequences

**Positive:** names of old tokens don't stay, and the list has a limit.

**Negative:** nobody can look up a token more than 30 days after its last day. The log still holds the issue and the revoke.

**Risks:** a wrong clock on the server deletes early. A missing record refuses its token, so this fails safe.
