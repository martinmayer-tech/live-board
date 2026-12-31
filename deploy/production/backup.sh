#!/bin/sh
# Saves both databases to deploy/production/backups/{time}, and keeps the newest 14. Boards stay open meanwhile (ADR-0134).
set -eu
cd "$(dirname "$0")"
umask 077
name=$(date -u +%Y-%m-%dT%H%M%SZ)
mkdir -p "backups/$name.partial"
for database in boards keycloak; do
  ./compose.sh exec -T postgres pg_dump --username postgres --format custom "$database" > "backups/$name.partial/$database.dump"
done
# A backup that stops halfway never gets the final name.
mv "backups/$name.partial" "backups/$name"
ls -d backups/*Z | sort -r | tail -n +15 | while read -r old; do rm -r "$old"; done
echo "Saved deploy/production/backups/$name"
