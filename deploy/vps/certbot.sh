#!/usr/bin/env bash
# TekshirAI — Let's Encrypt certificates for all domains via certbot --nginx.
#
#   bash deploy/vps/certbot.sh
#
# Fails early (before asking Let's Encrypt anything) when a domain does not resolve
# to SERVER_IP yet, or when port 80 isn't reachable from outside. Let's Encrypt
# rate-limits failed validations, so don't loop it — fix DNS first.
# Re-running is safe: an existing valid certificate is reinstalled, not re-issued.

# Remote command strings are built locally on purpose (SC2029).
# shellcheck disable=SC2029
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
. "$KIT_DIR/config.sh"

die() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$SERVER_IP" != "CHANGE_ME" ] && [ -n "$SERVER_IP" ] || die "set SERVER_IP in deploy/vps/config.sh"
[ -f "$SSH_KEY" ] || die "SSH key not found: $SSH_KEY"

TARGET="$SSH_USER@$SERVER_IP"
SSH_OPTS=(-i "$SSH_KEY" -p "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)
if [ "$SSH_USER" = "root" ]; then SUDO=""; else SUDO="sudo -n"; fi

DOMAINS=("$ROOT_DOMAIN" "$WWW_DOMAIN" "$APP_DOMAIN" "$DASHBOARD_DOMAIN")

# 1) Port 80 must be open from the internet (HTTP-01 challenge).
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://$SERVER_IP/api/health" || true)"
[ "$code" = "200" ] || die "http://$SERVER_IP/api/health answered '$code' from this PC.
Port 80 must be reachable (airnet panel firewall, ufw) and the app deployed before certbot."

# 2) DNS check, done on the server (public resolvers there, no local DNS cache).
ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO bash -s -- $(printf '%q ' "$SERVER_IP" "${DOMAINS[@]}")" <<'REMOTE'
set -uo pipefail
IP="$1"; shift
fail=0
for d in "$@"; do
    got="$(getent ahostsv4 "$d" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')"
    if [ "${got% }" = "$IP" ]; then
        echo "  OK   $d -> $IP"
    else
        echo "  FAIL $d -> '${got% }' (expected $IP)"
        fail=1
    fi
done
if [ "$fail" = 1 ]; then
    cat <<'EOF'

DNS is not ready. In the Eskiz DNS panel:
  - A records  @, www, app, dashboard  ->  the server IP
  - delete the old  www  CNAME (Railway) and the old  @  A record 45.138.159.4
Wait for propagation (usually 5-30 min, TTL), then run certbot.sh again.
EOF
    exit 1
fi
REMOTE

# 3) Issue (or reinstall) one certificate for all four names, HTTP -> HTTPS redirect.
args=(--nginx --non-interactive --agree-tos --redirect --keep-until-expiring --expand
      --cert-name tekshirai)
if [ -n "$CERTBOT_EMAIL" ]; then args+=(-m "$CERTBOT_EMAIL"); else args+=(--register-unsafely-without-email); fi
for d in "${DOMAINS[@]}"; do args+=(-d "$d"); done

ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO bash -s -- $(printf '%q ' "${args[@]}")" <<'REMOTE'
set -euo pipefail
certbot "$@"
nginx -t
systemctl reload nginx
echo "--- certificates"
certbot certificates 2>/dev/null | grep -E 'Certificate Name|Domains|Expiry'
echo "--- auto-renew timer"
systemctl list-timers --all 2>/dev/null | grep -i certbot || echo "certbot.timer not found (snap certbot uses its own timer)"
REMOTE

echo
echo "HTTPS checks from this PC:"
for d in "${DOMAINS[@]}"; do
    printf '  https://%s -> %s\n' "$d" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "https://$d/" || echo fail)"
done
printf '  https://%s/api/health -> %s\n' "$APP_DOMAIN" "$(curl -s --max-time 15 "https://$APP_DOMAIN/api/health" || echo fail)"
