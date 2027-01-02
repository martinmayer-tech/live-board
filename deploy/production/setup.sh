#!/bin/sh
# Writes the settings of a server, with new random secrets, to deploy/production/.env (ADR-0134).
# Usage: setup.sh board.example.com 203.0.113.10 you@example.com
# It prints no secret, and it never changes a file that exists.
set -eu
cd "$(dirname "$0")"
domain=${1:-} address=${2:-} mail=${3:-}
echo "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$' \
  && echo "$address" | grep -Eq '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' \
  && echo "$mail" | grep -Eq '^[^[:space:]@$"]+@[^[:space:]@$"]+$' \
  || { echo "usage: setup.sh {host name} {public IPv4 address of this server} {your email address}" >&2; exit 2; }
[ ! -e .env ] || { echo "deploy/production/.env exists already. Change it by hand." >&2; exit 1; }

secret() { openssl rand -hex 24; }
umask 077
cat > .env.new <<ENV
# The settings of this server. Keep a copy in a safe place, and never commit it.
DOMAIN=$domain
PUBLIC_IP=$address
ACME_EMAIL=$mail

# The mail server for new accounts and lost passwords. Set these before the first start.
SMTP_HOST=
SMTP_PORT=587
SMTP_FROM=
SMTP_USER=
SMTP_PASSWORD=

# With true, anyone with an email address can register. With false, you add each account.
OPEN_SIGN_UP=false

# Other sites that may show a board inside their pages, such as https://wiki.example.com. Put spaces between them. Empty means none.
EMBED_ORIGINS=

# With on, the server reads the title and the picture of each page that a person links to. With off, a card shows the address alone.
LINK_PREVIEWS=on

# With on, people play YouTube, Vimeo, Loom, and Spotify beside the board. With off, each link opens in a window of its own.
WEB_PLAYERS=on

# Random secrets. The first start stores them, so a later change here breaks the stack.
POSTGRES_PASSWORD=$(secret)
BOARDS_DB_PASSWORD=$(secret)
KEYCLOAK_DB_PASSWORD=$(secret)
KEYCLOAK_ADMIN_PASSWORD=$(secret)
LIVE_BOARD_BACKEND_SECRET=$(secret)
LIVEKIT_API_SECRET=$(secret)
AGENT_TOKEN_SECRET=$(secret)
ENV
# The voice service admits pages from this address only. Its container runs as another user, so it must read the file.
sed "s|\"origins\": \[[^]]*\]|\"origins\": [\"https://$domain\"]|" ../proximity/apps.json > apps.json
chmod 644 apps.json
mv .env.new .env
echo "Wrote deploy/production/.env. Next: fill in its SMTP lines, then run deploy/production/compose.sh up --build --detach --wait"
