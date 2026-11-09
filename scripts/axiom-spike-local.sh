#!/bin/sh
# Run the Plan A gate (scripts/axiom-spike.mjs) once from this Mac, reading the Axiom refresh token from the
# clipboard AFTER you press Enter, so copying this command cannot overwrite the token. The token is never printed,
# never stored in shell history, and the clipboard is cleared at the end.
# Usage: sh scripts/axiom-spike-local.sh
set -eu
cd "$(dirname "$0")/.."

echo "1. Log in to Axiom with the dedicated FADEMAN account."
echo "2. DevTools > Application > Cookies > auth-refresh-token > copy the Cookie Value (Cmd+C)."
echo "3. Close that browser window right away (do not log out)."
printf "4. Come back here and press Enter... "
read -r _

AXIOM_SPIKE_REFRESH_TOKEN="$(pbpaste)"
case "$AXIOM_SPIKE_REFRESH_TOKEN" in
  eyJ*.*.*) ;;
  *) echo; echo "The clipboard does not hold a token (length ${#AXIOM_SPIKE_REFRESH_TOKEN}). Copy the auth-refresh-token value and run again."; exit 1 ;;
esac
echo "Token read from the clipboard (length ${#AXIOM_SPIKE_REFRESH_TOKEN}). Probing Axiom..."

export AXIOM_SPIKE_REFRESH_TOKEN
export AXIOM_REFRESH_URL=https://api10.axiom.trade/refresh-access-token
export AXIOM_REFRESH_METHOD=POST
export AXIOM_CALLOUTS_URL=https://rh-api1.axiom.trade/callouts-feed
status=0
node scripts/axiom-spike.mjs || status=$?
unset AXIOM_SPIKE_REFRESH_TOKEN
pbcopy < /dev/null
echo "(clipboard cleared)"
exit "$status"
