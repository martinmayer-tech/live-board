---
title: "ADR 0110: Own repository"
summary: "The board moved to its own repository. It pins the proximity service and its SDK at one commit."
status: "accepted"
component: "canvas-web"
version: "0.91.0"
---
# ADR-0110 - Own repository

**Feature:** 0000130-own-repository
**Decided by:** human and agent. The human chose the split and the name. The agent chose the pin.
**Date:** 2026-12-31T06:01:16Z

## Context

The board shared a repository with the proximity service. Other apps use that service too. A change of the board alone raised the version that those apps follow, and each side ran the tests of the other.

## Decision

- The board has this repository, with the history of its files. The service and its SDK stay in `proximity-voice-service`.
- `docker-compose.yml` holds the one pin, a commit of that repository. Compose builds the service from it.
- `vendor/` holds the SDK file, packed from the same commit. A test compares the versions of both.
- `pnpm run proximity` gets that commit into `.proximity/`, for the tests that run the real service.
- Both repositories keep the decision records up to ADR-0109 and the archived plans, because code on both sides cites them. Links to old pull requests go to the first repository.
- The name of the product is Live Board. The Keycloak realm, its backend client, and `LIVE_BOARD_BACKEND_SECRET` follow it.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A Git submodule | One pin without a script | Each clone and CI job must ask for it | A missing submodule fails in confusing ways |
| The SDK from a registry | A normal version number | Nobody publishes it yet | It needs an account and a release process |

## Consequences

**Positive:** each side has its own versions and CI, and the board tests the SDK as a real app.

**Negative:** a change that needs both sides takes two pull requests.

**Risks:** the pin can fall behind a security fix, so the board must follow the releases of the service.
