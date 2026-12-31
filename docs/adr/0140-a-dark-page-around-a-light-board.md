---
title: "ADR 0140: A dark page around a light board, and an app that opens offline"
summary: "The page has a dark theme and installs as an app. A worker keeps the files of the page. Escape keeps the words of a person."
status: "accepted"
component: "canvas-web"
version: "0.115.0"
---
# ADR-0140 - A dark page around a light board, and an app that opens offline

**Feature:** 0000156-comfort
**Decided by:** agent
**Date:** 2026-12-31T23:57:58Z

## Context

The page was bright in a dark room. It lived in a browser tab, and without a network it didn't open, although each browser keeps its boards. Escape threw away the words that a person had typed.

## Decision

- **Theme:** each colour token has a light and a dark value, through `light-dark()`. The page follows the computer until the person chooses.
- **Board:** the board and what lies on it stay light, so everyone sees the same colours, and files look like the board.
- **App:** a manifest and icons let browsers install the page. Where a browser offers its install event, the page shows a button.
- **Offline:** a service worker keeps the files of a release. The page itself comes from the network first.
- **Privacy:** the worker keeps no answer of a server, no sign-in, and no board.
- **Escape:** it ends the writing and keeps the words. Undo takes them back.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A dark board too | No bright area | Black text and pictures with a white ground suit no dark board | Others would see other colours |
| A set of dark rules beside the light ones | Works in older browsers | Two lists that drift apart | One token holds both values |
| A library for the worker | Many strategies | A new dependency for two rules | The worker has about 70 lines |
| Escape drops the words | As before | Nothing brings the words back | Other boards keep them |

## Consequences

**Positive:** a person opens their boards on a train, and works on in the evening.

**Negative:** the page needs a browser from 2024 or later. A dark page still has a light board in it.

**Risks:** a worker can serve an old page. Asking the network first keeps that to the time without one.
