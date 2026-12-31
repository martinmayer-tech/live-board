#!/bin/sh
# Asks each public host of this server whether it answers as it should (ADR-0134). Usage: check.sh
set -eu
cd "$(dirname "$0")"
domain=$(sed -n 's/^DOMAIN=//p' .env)
failed=0

# check {what it proves} {expected text} {curl arguments}
check() {
  what=$1 expected=$2
  shift 2
  if answer=$(curl --silent --show-error --max-time 15 "$@" 2>&1) && echo "$answer" | grep -qi -- "$expected"; then
    echo "ok      $what"
  else
    echo "FAILED  $what"
    failed=1
  fi
}
status() { check "$1" "^$2$" --output /dev/null --write-out '%{http_code}' "$3"; }

sign_in="https://auth.$domain/realms/live-board/protocol/openid-connect/auth?client_id=canvas-web&response_type=code&scope=openid&code_challenge_method=S256&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&redirect_uri="
check "the page opens over HTTPS only" "^strict-transport-security: max-age=" --head "https://$domain/"
check "the page names its content types" "^x-content-type-options: nosniff" --head "https://$domain/"
status "plain HTTP leads to HTTPS" 308 "http://$domain/"
check "the board server runs" "^ok$" "https://sync.$domain/healthz"
status "the board server asks for a sign-in" 401 "https://sync.$domain/api/v1/boards"
check "the sign-in service has its public address" "\"issuer\":\"https://auth.$domain/realms/live-board\"" "https://auth.$domain/realms/live-board/.well-known/openid-configuration"
status "the sign-in service sends people back to the page" 200 "${sign_in}https://$domain/"
status "the sign-in service sends nobody elsewhere" 400 "${sign_in}http://localhost:5173/"
status "the admin console stays off the internet" 404 "https://auth.$domain/admin/"
check "the voice service runs" "^ok$" "https://chat.$domain/healthz"
status "the audio server shows only its call path" 404 "https://media.$domain/"
status "the audio server asks for a voice token" 401 "https://media.$domain/rtc/validate"
exit "$failed"
