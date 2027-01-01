---
title: "ADR 0134: A stack for a server, new owners, and shared computers"
summary: "A second Compose file turns the local stack into one for a server, an owner hands a board on, and a shared computer keeps no copy."
status: "accepted"
component: "sync-server"
version: "0.109.0"
---
# ADR-0134 - A stack for a server, new owners, and shared computers

**Feature:** 0000150-ready-to-host
**Decided by:** agent
**Date:** 2026-12-31T22:12:15Z

## Context

The stack in the repository serves one computer. It has no TLS, an open database, and open registration. ADR-0104 covers a server that already runs another app, and its files now live with the proximity service.

## Decision

- **Files:** `deploy/production/compose.yml` changes the local file and never repeats it. One script writes the settings, and others check, save, and restore the server.
- **Public side:** Caddy serves five hosts and gets their certificates. Only it and the two audio ports are public. The admin console needs an SSH tunnel.
- **Accounts:** `sync-server` and Keycloak each have an own database and password. Strangers can register only after an operator allows it.
- **Realm:** the realm file reads its addresses and mail settings from the environment, with the local ones as defaults.
- **New owner:** the owner gives a member the role `owner`, and stays as a member. One transaction does both.
- **Shared computer:** a choice on the sign-in page stays in the browser for the next person. The page then writes no offline copy, and each sign-in asks for a password.
- **Build:** a page for another computer needs TLS on each address.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A full second Compose file | One file to read | Each change needs two edits, and one gets lost | CI can't see the difference |
| Kubernetes files | Several servers | Much more to run | Teams of 100 fit one server |
| No copy for anyone | One behaviour | Work on a train would get lost | Most people own their computer |

## Consequences

**Positive:** CI starts the stack of a server, checks each host, and restores a backup on every change.

**Negative:** the settings of the realm count at the first start only.

**Risks:** CI uses names under `localhost`, so no test gets a real certificate or sends mail through a real server. CI also binds the proxy to `127.0.0.1` through `LISTEN_ADDRESS`, because some runners have a proxy of their own on `127.0.0.2:443`.
