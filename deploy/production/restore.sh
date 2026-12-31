#!/bin/sh
# Puts a backup in place of every board and account on this server (ADR-0134).
# Usage: restore.sh deploy/production/backups/{time} --replace-everything
set -eu
from=$(cd "${1:-/nowhere}" 2>/dev/null && pwd) && [ -s "$from/boards.dump" ] && [ -s "$from/keycloak.dump" ] && [ "${2:-}" = --replace-everything ] \
  || { echo "usage: restore.sh {folder of a backup} --replace-everything" >&2; exit 2; }
cd "$(dirname "$0")"
./compose.sh up --detach --wait postgres
./compose.sh stop sync-server keycloak
for database in boards keycloak; do
  ./compose.sh exec -T postgres pg_restore --username postgres --dbname "$database" --clean --if-exists --single-transaction --exit-on-error < "$from/$database.dump"
done
./compose.sh up --detach --wait
echo "Restored $from"
