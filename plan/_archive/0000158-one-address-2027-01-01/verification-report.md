---
title: "Verification Report - 0000158-one-address"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000158-one-address

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 | `src/sync-server/test/test-req-001-production-stack.test.ts` |
| REQ-001 AC-2 | The `compose` job, and the trial below |

## Trial on the development machine

A program listened on `127.0.0.2:443`, and a small web server ran with the port lines of the proxy.

| Port lines | Result |
|------------|--------|
| Every address | The start failed with `address already in use`, as in CI |
| `LISTEN_ADDRESS=127.0.0.1` | The server started, and answered on `127.0.0.1:443` |

## Not done

- CI picks its runner by itself, so a green `compose` job does not prove that the runner had the other proxy.
