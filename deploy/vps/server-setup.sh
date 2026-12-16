#!/usr/bin/env bash
# TekshirAI — one-time (and safe to re-run) server provisioning for Ubuntu 22.04 / 24.04.
#
# Runs ON THE SERVER as root. Normally started from your PC by:
#     bash deploy/vps/deploy.sh setup
# which uploads the templates to $SETUP_DIR and then runs
#     ssh ... 'sudo env APP_DOMAIN=... SETUP_DIR=/tmp/tekshirai-setup bash -s' < server-setup.sh
#
# What it does (each step is idempotent):
#   swap (2 GB if RAM < 2 GB) - apt packages - timezone - ufw - system user tekshirai -
#   /opt/tekshirai layout - uv + Python - PostgreSQL role/db with a random password
#   (kept in /root/.tekshirai-db-password, root-only) - nginx sites - systemd unit -
#   journald size cap - nightly pg_dump - health monitor (systemd timer, Telegram alerts).
# It never prints the DB password.

set -euo pipefail

# ---- Parameters (passed as env by deploy.sh; defaults match config.sh) -------
ROOT_DOMAIN="${ROOT_DOMAIN:-tekshirai.uz}"
WWW_DOMAIN="${WWW_DOMAIN:-www.tekshirai.uz}"
APP_DOMAIN="${APP_DOMAIN:-app.tekshirai.uz}"
DASHBOARD_DOMAIN="${DASHBOARD_DOMAIN:-dashboard.tekshirai.uz}"
SSH_PORT="${SSH_PORT:-22}"
PYTHON_VERSION="${PYTHON_VERSION:-3.11}"
TIMEZONE="${TIMEZONE:-Asia/Tashkent}"
SETUP_DIR="${SETUP_DIR:-/tmp/tekshirai-setup}"

APP_USER="tekshirai"
APP_ROOT="/opt/tekshirai"
WEB_ROOT="/var/www/tekshirai"
DB_NAME="tekshirai"
DB_USER="tekshirai"
DB_PASSWORD_FILE="/root/.tekshirai-db-password"
BACKUP_DIR="/var/backups/tekshirai"

log()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARN: %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root (deploy.sh adds sudo for a non-root SSH_USER)"

for f in nginx-tekshirai.conf nginx-snippet-common.conf nginx-snippet-proxy.conf \
         nginx-snippet-app.conf tekshirai.service \
         monitor.sh monitor-install.sh tekshirai-monitor.service tekshirai-monitor.timer; do
    [ -f "$SETUP_DIR/$f" ] || die "$SETUP_DIR/$f is missing (run: bash deploy/vps/deploy.sh setup)"
done

# ---- 0. OS check -------------------------------------------------------------
# shellcheck disable=SC1091
. /etc/os-release
log "OS: ${PRETTY_NAME:-unknown}"
case "${VERSION_ID:-}" in
    22.04|24.04) ;;
    *) warn "tested on Ubuntu 22.04/24.04 only; continuing" ;;
esac

# ---- 1. Swap -----------------------------------------------------------------
mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
swap_kb=$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo)
log "RAM: $((mem_kb / 1024)) MB, swap: $((swap_kb / 1024)) MB"
if [ "$mem_kb" -lt 2000000 ] && [ "$swap_kb" -lt 1000000 ]; then
    if [ ! -f /swapfile ]; then
        log "Creating 2 GB /swapfile"
        fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
        chmod 600 /swapfile
        mkswap /swapfile >/dev/null
    fi
    swapon /swapfile 2>/dev/null || true
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    echo 'vm.swappiness=10' > /etc/sysctl.d/99-tekshirai-swap.conf
    sysctl -q -p /etc/sysctl.d/99-tekshirai-swap.conf || true
else
    log "Swap: not needed (RAM >= 2 GB or swap already present)"
fi

# ---- 2. Packages -------------------------------------------------------------
log "Installing packages (nginx, postgresql, certbot, ufw, ...)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends \
    nginx postgresql postgresql-contrib certbot python3-certbot-nginx \
    ufw curl ca-certificates tar gzip openssl cron logrotate
# OpenCV (headless) needs glib at runtime; the package was renamed on 24.04.
apt-get install -y -q --no-install-recommends libglib2.0-0t64 2>/dev/null \
    || apt-get install -y -q --no-install-recommends libglib2.0-0

# ---- 3. Timezone (daily limits + logs in Tashkent time) ----------------------
if command -v timedatectl >/dev/null; then
    timedatectl set-timezone "$TIMEZONE" || warn "could not set timezone $TIMEZONE"
fi

# ---- 4. Firewall -------------------------------------------------------------
log "Firewall (ufw): SSH port $SSH_PORT, 80, 443"
ufw allow OpenSSH >/dev/null 2>&1 || true  # port 22 (profile exists when openssh-server is installed)
ufw allow "${SSH_PORT}/tcp" >/dev/null # custom SSH port, if any
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
ufw status | sed 's/^/    /'

# ---- 5. System user + directory layout ---------------------------------------
log "User $APP_USER and $APP_ROOT layout"
if ! id "$APP_USER" >/dev/null 2>&1; then
    useradd --system --home-dir "$APP_ROOT" --create-home --shell /usr/sbin/nologin "$APP_USER"
fi
install -d -m 755 -o "$APP_USER" -g "$APP_USER" "$APP_ROOT" "$APP_ROOT/releases"
chmod 755 "$APP_ROOT"   # useradd may have made the home 750; nginx must traverse it
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$APP_ROOT/shared" "$APP_ROOT/shared/uploads"
install -d -m 755 -o "$APP_USER" -g "$APP_USER" "$APP_ROOT/python" "$APP_ROOT/.cache" "$APP_ROOT/.cache/uv"
install -d -m 755 -o root -g root "$WEB_ROOT" "$WEB_ROOT/website" "$WEB_ROOT/dashboard"
for site in website dashboard; do
    if [ ! -e "$WEB_ROOT/$site/index.html" ]; then
        printf '<!doctype html><meta charset="utf-8"><title>TekshirAI</title><p>TekshirAI: %s hali yuklanmagan.</p>\n' "$site" \
            > "$WEB_ROOT/$site/index.html"
    fi
done

# ---- 6. uv + Python ----------------------------------------------------------
if ! command -v uv >/dev/null 2>&1; then
    log "Installing uv to /usr/local/bin"
    curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh
fi
log "Python $PYTHON_VERSION via uv ($(uv --version))"
cd "$APP_ROOT"   # uv inspects the cwd; /root is not readable by the app user
runuser -u "$APP_USER" -- env HOME="$APP_ROOT" \
    UV_PYTHON_INSTALL_DIR="$APP_ROOT/python" UV_CACHE_DIR="$APP_ROOT/.cache/uv" \
    uv python install "$PYTHON_VERSION"

# ---- 7. PostgreSQL -----------------------------------------------------------
log "PostgreSQL: role and database '$DB_NAME'"
systemctl enable --now postgresql >/dev/null
for _ in $(seq 1 20); do
    runuser -u postgres -- psql -qAtc 'select 1' >/dev/null 2>&1 && break
    sleep 1
done
if [ ! -s "$DB_PASSWORD_FILE" ]; then
    ( umask 077; openssl rand -hex 24 > "$DB_PASSWORD_FILE" )
    echo "    new DB password generated -> $DB_PASSWORD_FILE (root only)"
fi
chmod 600 "$DB_PASSWORD_FILE"
DB_PASSWORD="$(cat "$DB_PASSWORD_FILE")"

role_exists=$(runuser -u postgres -- psql -qAtc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'")
# Password goes through stdin (printf is a builtin), so it never shows up in `ps`.
if [ "$role_exists" = "1" ]; then
    printf "ALTER ROLE %s WITH LOGIN PASSWORD '%s';\n" "$DB_USER" "$DB_PASSWORD" \
        | runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 >/dev/null
else
    printf "CREATE ROLE %s WITH LOGIN PASSWORD '%s';\n" "$DB_USER" "$DB_PASSWORD" \
        | runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 >/dev/null
fi
unset DB_PASSWORD
db_exists=$(runuser -u postgres -- psql -qAtc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'")
if [ "$db_exists" != "1" ]; then
    runuser -u postgres -- createdb -O "$DB_USER" -E UTF8 -T template0 "$DB_NAME"
    echo "    database $DB_NAME created (empty; the app creates tables on first start)"
else
    echo "    database $DB_NAME already exists (kept)"
fi

# ---- 8. nginx ----------------------------------------------------------------
log "nginx sites"
install -m 644 "$SETUP_DIR/nginx-snippet-common.conf" /etc/nginx/snippets/tekshirai-common.conf
install -m 644 "$SETUP_DIR/nginx-snippet-proxy.conf"  /etc/nginx/snippets/tekshirai-proxy.conf
install -m 644 "$SETUP_DIR/nginx-snippet-app.conf"    /etc/nginx/snippets/tekshirai-app.conf

SITE=/etc/nginx/sites-available/tekshirai.conf
rendered="$(mktemp)"
sed -e "s/__ROOT_DOMAIN__/$ROOT_DOMAIN/g" \
    -e "s/__WWW_DOMAIN__/$WWW_DOMAIN/g" \
    -e "s/__APP_DOMAIN__/$APP_DOMAIN/g" \
    -e "s/__DASHBOARD_DOMAIN__/$DASHBOARD_DOMAIN/g" \
    "$SETUP_DIR/nginx-tekshirai.conf" > "$rendered"
# No IPv6 on the box -> drop the [::] listens, otherwise nginx refuses to start.
if [ ! -s /proc/net/if_inet6 ]; then
    sed -i '/listen \[::\]/d' "$rendered"
fi
if [ -f "$SITE" ] && grep -q 'managed by Certbot' "$SITE" && [ "${FORCE_NGINX:-0}" != "1" ]; then
    warn "$SITE already has certbot SSL lines; kept as is."
    warn "To re-render it: FORCE_NGINX=1 bash deploy/vps/deploy.sh setup, then bash deploy/vps/certbot.sh"
    rm -f "$rendered"
else
    [ -f "$SITE" ] && cp -p "$SITE" "$SITE.bak.$(date +%Y%m%d-%H%M%S)"
    install -m 644 "$rendered" "$SITE"
    rm -f "$rendered"
fi
ln -sfn "$SITE" /etc/nginx/sites-enabled/tekshirai.conf
# Ubuntu's default site also claims default_server on :80
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx >/dev/null
systemctl reload nginx || systemctl restart nginx

# ---- 9. systemd unit ---------------------------------------------------------
log "systemd unit tekshirai.service"
install -m 644 "$SETUP_DIR/tekshirai.service" /etc/systemd/system/tekshirai.service
systemctl daemon-reload
systemctl enable tekshirai >/dev/null
if [ -L "$APP_ROOT/current" ] && [ -f "$APP_ROOT/shared/.env" ]; then
    systemctl restart tekshirai
    echo "    tekshirai restarted with the existing release"
else
    echo "    not started yet (no release / .env) — next: make-env.sh, then deploy.sh app"
fi

# ---- 10. journald cap + nightly DB dump --------------------------------------
log "journald cap (300 MB) and nightly pg_dump"
install -d /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=300M\n' > /etc/systemd/journald.conf.d/tekshirai.conf
systemctl restart systemd-journald || true

install -d -m 700 -o postgres -g postgres "$BACKUP_DIR"
cat > /etc/cron.daily/tekshirai-pgdump <<EOF
#!/bin/sh
# Nightly TekshirAI DB dump, 7 days kept. Restore: see deploy/vps/README.md
set -e
f="$BACKUP_DIR/tekshirai-\$(date +%Y%m%d-%H%M%S).dump"
runuser -u postgres -- pg_dump -Fc -f "\$f" $DB_NAME
find "$BACKUP_DIR" -name 'tekshirai-*.dump' -mtime +7 -delete
EOF
chmod 755 /etc/cron.daily/tekshirai-pgdump

# ---- 11. Health monitor (every 5 min; Telegram alerts once the bot token is set) --
log "Health monitor (tekshirai-monitor.timer)"
export SETUP_DIR ROOT_DOMAIN
bash "$SETUP_DIR/monitor-install.sh"

case "$SETUP_DIR" in /tmp/tekshirai-*) rm -rf "$SETUP_DIR" ;; esac

log "Setup done"
cat <<EOF
    App root      : $APP_ROOT   (releases/, current -> releases/<ts>, shared/.env, shared/uploads)
    Web roots     : $WEB_ROOT/website, $WEB_ROOT/dashboard
    DB            : postgresql://$DB_USER@127.0.0.1:5432/$DB_NAME  (password in $DB_PASSWORD_FILE)
    Python        : $PYTHON_VERSION (uv, $APP_ROOT/python)
    nginx domains : $APP_DOMAIN, $ROOT_DOMAIN, $WWW_DOMAIN, $DASHBOARD_DOMAIN + bare IP -> app
    Backups       : $BACKUP_DIR (cron.daily)
    Monitor       : tekshirai-monitor.timer (5 min), /var/lib/tekshirai-monitor/last.txt
Next: bash deploy/vps/make-env.sh   (on your PC)
EOF
