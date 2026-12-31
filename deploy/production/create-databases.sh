#!/bin/sh
# Gives sync-server and Keycloak an account and a database each. Neither can open the other's (ADR-0134).
set -eu
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres \
  -v boards_password="$BOARDS_DB_PASSWORD" -v keycloak_password="$KEYCLOAK_DB_PASSWORD" <<'SQL'
CREATE ROLE boards LOGIN PASSWORD :'boards_password';
CREATE ROLE keycloak LOGIN PASSWORD :'keycloak_password';
ALTER DATABASE boards OWNER TO boards;
CREATE DATABASE keycloak OWNER keycloak;
REVOKE CONNECT ON DATABASE boards, keycloak FROM PUBLIC;
SQL
