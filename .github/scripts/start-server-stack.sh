#!/bin/bash
# Starts the stack of a server on a runner (ADR-0134).
# Another program on the runner sometimes holds port 443. Then this names it, waits for the port, and starts the proxy once more.
# Any other failure ends the step at once.
set -euo pipefail
log="$(mktemp)"
start() { deploy/production/compose.sh up --no-build --detach --wait 2>&1 | tee "$log"; }
holders() { sudo ss --all --numeric --processes --tcp 'sport = :443' | tail -n +2; }

if start; then exit 0; fi
grep -q ':443/tcp: address already in use' "$log" || exit 1
echo "::warning::port 443 was in use on the runner: $(holders | tr -s ' \n' ' ')"
for _ in $(seq 24); do
  [ -n "$(holders)" ] || break
  sleep 5
done
start
