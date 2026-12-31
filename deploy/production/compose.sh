#!/bin/sh
# Runs Docker Compose with the files and settings of the server. Usage: compose.sh up --build --detach --wait
set -eu
cd "$(dirname "$0")/../.."
exec docker compose -f docker-compose.yml -f deploy/production/compose.yml --env-file deploy/production/.env "$@"
