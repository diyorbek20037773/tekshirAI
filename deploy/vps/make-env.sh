#!/usr/bin/env bash
# TekshirAI — build /opt/tekshirai/shared/.env on the server. Safe to re-run.
#
#   bash deploy/vps/make-env.sh
#
# Where each value comes from:
#   copied from the LOCAL repo .env (piped over ssh, never echoed):
#       GEMINI_API_KEYS GEMINI_MODEL ADMIN_TELEGRAM_IDS
#       FREE_DAILY_LIMIT PREMIUM_DAILY_LIMIT MAX_IMAGE_SIZE_MB FREE_CHAT_LIMIT PREMIUM_CHAT_LIMIT
#   built on the server:
#       DATABASE_URL / DATABASE_URL_SYNC  (password from /root/.tekshirai-db-password)
#       SECRET_KEY                        (kept if already set, else random)
#       ADMIN_PASSWORD / ADMIN_SECRET     (kept if already set, else random; NOT copied
#                                          from the local .env, which holds dev values)
#       read them on the server: sudo grep '^ADMIN_' /opt/tekshirai/shared/.env
#   from config.sh:
#       APP_ENV=production, WEBAPP_URL, WEBAUTHN_*, CORS_ORIGINS, DEMO_MODE
#   kept from the existing server .env, NEVER copied from local:
#       TELEGRAM_BOT_TOKEN — the local .env keeps it empty on purpose (a local server
#       with the real token would steal polling from production). The owner pastes it
#       on the server:  sudo nano /opt/tekshirai/shared/.env && sudo systemctl restart tekshirai
#
# Output lists key NAMES and "set/empty" only. No value is ever printed.

# Remote command strings are built locally on purpose (SC2029).
# shellcheck disable=SC2029
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
. "$KIT_DIR/config.sh"

die() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$SERVER_IP" != "CHANGE_ME" ] && [ -n "$SERVER_IP" ] || die "set SERVER_IP in deploy/vps/config.sh"
[ -f "$SSH_KEY" ] || die "SSH key not found: $SSH_KEY"
LOCAL_ENV="$REPO_DIR/.env"
[ -f "$LOCAL_ENV" ] || die "local .env not found: $LOCAL_ENV"

TARGET="$SSH_USER@$SERVER_IP"
SSH_OPTS=(-i "$SSH_KEY" -p "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)
if [ "$SSH_USER" = "root" ]; then SUDO=""; else SUDO="sudo -n"; fi

COPY_KEYS=(GEMINI_API_KEYS GEMINI_MODEL ADMIN_TELEGRAM_IDS
           FREE_DAILY_LIMIT PREMIUM_DAILY_LIMIT MAX_IMAGE_SIZE_MB FREE_CHAT_LIMIT PREMIUM_CHAT_LIMIT)

# Print KEY=VALUE for the allowed keys only (CRLF stripped). Goes straight into ssh.
extract_local() {
    local line key val k
    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        case "$line" in ''|'#'*) continue ;; esac
        key="${line%%=*}"; key="${key#export }"; key="${key//[[:space:]]/}"
        val="${line#*=}"
        for k in "${COPY_KEYS[@]}"; do
            if [ "$k" = "$key" ]; then printf '%s=%s\n' "$key" "$val"; fi
        done
    done < "$LOCAL_ENV"
}

# Read the subset once into memory (process substitution = pipe, no temp file).
mapfile -t SUBSET < <(extract_local)

# Names only, for the operator
present=(); gemini_count=0
for line in "${SUBSET[@]}"; do
    k="${line%%=*}"; v="${line#*=}"
    if [ -n "$v" ]; then present+=("$k"); fi
    if [ "$k" = "GEMINI_API_KEYS" ]; then
        IFS=',' read -ra parts <<< "$v"
        gemini_count=0
        for p in "${parts[@]}"; do
            if [ -n "${p//[[:space:]]/}" ]; then gemini_count=$((gemini_count + 1)); fi
        done
    fi
done
unset v parts p
echo "Local .env -> server: ${present[*]:-(nothing)}"
echo "Gemini keys found locally: $gemini_count"
[ "$gemini_count" -gt 0 ] || echo "WARN: no GEMINI_API_KEYS locally — checks will fail until you add them on the server"

# 1) Stream the subset to a root-only import file on the server.
printf '%s\n' "${SUBSET[@]}" | ssh "${SSH_OPTS[@]}" "$TARGET" \
    "$SUDO bash -c 'umask 077; install -d -m 750 -o tekshirai -g tekshirai $APP_ROOT/shared; cat > $APP_ROOT/shared/.env.import'"
unset SUBSET

# 2) Merge on the server.
ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO bash -s -- $(printf '%q ' "$APP_ROOT" "$APP_DOMAIN" "$ROOT_DOMAIN" "$WWW_DOMAIN" "$DASHBOARD_DOMAIN" "$DEMO_MODE")" <<'REMOTE'
set -euo pipefail
umask 077
APP="$1"; APP_DOMAIN="$2"; ROOT_DOMAIN="$3"; WWW_DOMAIN="$4"; DASH_DOMAIN="$5"; DEMO="$6"
SH="$APP/shared"; ENV="$SH/.env"; IMP="$SH/.env.import"
PWF=/root/.tekshirai-db-password
[ -s "$PWF" ] || { rm -f "$IMP"; echo "ERROR: $PWF missing — run deploy.sh setup first"; exit 1; }

# value of KEY in FILE (last occurrence), empty if absent
val() { [ -f "$2" ] && sed -n "s/^$1=//p" "$2" | tail -1 | tr -d '\r' || true; }

PW="$(cat "$PWF")"
TOKEN="$(val TELEGRAM_BOT_TOKEN "$ENV")"
case "$TOKEN" in *PASTE*|*CHANGE*|*TODO*) TOKEN="" ;; esac
SECRET="$(val SECRET_KEY "$ENV")"
[ -n "$SECRET" ] && [ "$SECRET" != "change-this-secret-key" ] || SECRET="$(openssl rand -hex 32)"
pick() {  # local import > existing server value > generated
    local v; v="$(val "$1" "$IMP")"
    [ -n "$v" ] || v="$(val "$1" "$ENV")"
    [ -n "$v" ] || v="${2:-}"
    printf '%s' "$v"
}
ADMIN_PASSWORD="$(pick ADMIN_PASSWORD "$(openssl rand -hex 12)")"
ADMIN_SECRET="$(pick ADMIN_SECRET "$(openssl rand -hex 12)")"

[ -f "$ENV" ] && cp -p "$ENV" "$ENV.bak.$(date +%Y%m%d-%H%M%S)"
ls -1t "$SH"/.env.bak.* 2>/dev/null | tail -n +6 | xargs -r rm -f   # keep 5 backups

TMP="$ENV.tmp"
{
cat <<EOF
# TekshirAI production env — generated by deploy/vps/make-env.sh on $(date -Is)
# Edit with: sudo nano $ENV   then: sudo systemctl restart tekshirai
# Re-running make-env.sh keeps TELEGRAM_BOT_TOKEN and SECRET_KEY.
# systemd EnvironmentFile syntax: KEY=value, no spaces around '=', no quotes needed.

# ===== REQUIRED: Telegram bot token from @BotFather ==========================
# Paste it right after '=' (empty = bot disabled, web app still works).
TELEGRAM_BOT_TOKEN=$TOKEN

# ===== Database (local PostgreSQL; config.py adds +asyncpg itself) ==========
DATABASE_URL=postgresql://tekshirai:$PW@127.0.0.1:5432/tekshirai
DATABASE_URL_SYNC=postgresql://tekshirai:$PW@127.0.0.1:5432/tekshirai

# ===== App =================================================================
APP_ENV=production
APP_HOST=127.0.0.1
APP_PORT=8000
SECRET_KEY=$SECRET
DEMO_MODE=$DEMO
WEBAPP_URL=https://$APP_DOMAIN
CORS_ORIGINS=https://$APP_DOMAIN,https://$ROOT_DOMAIN,https://$WWW_DOMAIN,https://$DASH_DOMAIN
WEBAUTHN_RP_ID=$APP_DOMAIN
WEBAUTHN_RP_NAME=TekshirAI
WEBAUTHN_ORIGIN=https://$APP_DOMAIN

# ===== Admin panel (/admin) =================================================
ADMIN_TELEGRAM_IDS=$(pick ADMIN_TELEGRAM_IDS)
ADMIN_PASSWORD=$ADMIN_PASSWORD
ADMIN_SECRET=$ADMIN_SECRET

# ===== Gemini ==============================================================
GEMINI_API_KEYS=$(pick GEMINI_API_KEYS)
GEMINI_MODEL=$(pick GEMINI_MODEL gemini-2.5-flash)

# ===== Limits ==============================================================
FREE_DAILY_LIMIT=$(pick FREE_DAILY_LIMIT 3)
PREMIUM_DAILY_LIMIT=$(pick PREMIUM_DAILY_LIMIT 999)
MAX_IMAGE_SIZE_MB=$(pick MAX_IMAGE_SIZE_MB 10)
FREE_CHAT_LIMIT=$(pick FREE_CHAT_LIMIT 3)
PREMIUM_CHAT_LIMIT=$(pick PREMIUM_CHAT_LIMIT 10)
EOF
} > "$TMP"
unset PW SECRET ADMIN_PASSWORD ADMIN_SECRET TOKEN

chown tekshirai:tekshirai "$TMP"; chmod 600 "$TMP"
mv -f "$TMP" "$ENV"
rm -f "$IMP"

echo "--- $ENV written (600, tekshirai). Keys:"
while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    k="${line%%=*}"; v="${line#*=}"
    if [ -n "$v" ]; then echo "    $k: set"; else echo "    $k: EMPTY"; fi
done < "$ENV"
if [ -z "$(val TELEGRAM_BOT_TOKEN "$ENV")" ]; then
    echo
    echo ">>> TELEGRAM_BOT_TOKEN is EMPTY. On the server run:"
    echo ">>>   sudo nano $ENV        (paste the token after TELEGRAM_BOT_TOKEN=)"
    echo ">>>   sudo systemctl restart tekshirai"
fi
if systemctl is-active --quiet tekshirai; then
    systemctl restart tekshirai && echo "--- tekshirai restarted with the new env"
fi
REMOTE
