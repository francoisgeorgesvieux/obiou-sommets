#!/usr/bin/env bash
# Give Claude its own API access to the staging Directus, without signing in.
#
#   infra/scripts/set-claude-token.sh          # create (or replace) the token
#   infra/scripts/set-claude-token.sh revoke   # remove it
#
# The token is generated here, written to ~/.config/obiou-sommets/staging-claude-token
# (mode 600, read by Claude's commands on this Mac), and sent to Railway on stdin as
# CLAUDE_API_TOKEN on the staging cms. Its value is never printed. At the next start,
# apps/cms/obiou/entrypoint.cjs gives it to the account claude-tests@sommets.obiou.eu
# (Administrator, no password). Staging only: the cms refuses to start in production
# if the variable is set there.

set -euo pipefail

RAILWAY="${RAILWAY_BIN:-railway}"
FILE="$HOME/.config/obiou-sommets/staging-claude-token"
command -v "$RAILWAY" >/dev/null || { echo "✗ railway CLI introuvable" >&2; exit 1; }

if [ "${1:-}" = "revoke" ]; then
  "$RAILWAY" variable delete CLAUDE_API_TOKEN --service cms --environment staging >/dev/null
  rm -f "$FILE"
  echo "✓ Jeton retiré. Le redéploiement de cms (staging) suspend le compte de Claude."
  exit 0
fi

mkdir -p "$(dirname "$FILE")"
( umask 077; openssl rand -hex 32 | tr -d '\n' > "$FILE" )
"$RAILWAY" variable delete CLAUDE_API_TOKEN --service cms --environment staging >/dev/null 2>&1 || true
"$RAILWAY" variable set CLAUDE_API_TOKEN --stdin --service cms --environment staging < "$FILE" >/dev/null
echo "✓ CLAUDE_API_TOKEN posée sur cms (staging), $(wc -c < "$FILE" | tr -d ' ') caractères, copie dans $FILE"
echo "  Railway redéploie cms (staging) ; le compte de Claude est prêt dès qu'il a démarré."
