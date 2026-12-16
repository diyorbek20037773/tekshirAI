#!/usr/bin/env bash
# TekshirAI — install or update the health monitor. Runs ON THE SERVER as root.
# Called by server-setup.sh, and by `bash deploy/vps/deploy.sh monitoring`, with the kit
# files already uploaded to $SETUP_DIR. Safe to re-run; keeps state and an edited
# /etc/default/tekshirai-monitor (thresholds).

set -euo pipefail
SETUP_DIR="${SETUP_DIR:-/tmp/tekshirai-setup}"
ROOT_DOMAIN="${ROOT_DOMAIN:-tekshirai.uz}"
STATE_DIR=/var/lib/tekshirai-monitor
CONF=/etc/default/tekshirai-monitor

[ "$(id -u)" -eq 0 ] || { echo "ERROR: run as root"; exit 1; }
for f in monitor.sh tekshirai-monitor.service tekshirai-monitor.timer; do
    [ -f "$SETUP_DIR/$f" ] || { echo "ERROR: $SETUP_DIR/$f is missing"; exit 1; }
done

echo "==> TekshirAI monitor: installing"
install -m 755 -o root -g root "$SETUP_DIR/monitor.sh" /usr/local/sbin/tekshirai-monitor
install -m 644 -o root -g root "$SETUP_DIR/tekshirai-monitor.service" /etc/systemd/system/tekshirai-monitor.service
install -m 644 -o root -g root "$SETUP_DIR/tekshirai-monitor.timer"   /etc/systemd/system/tekshirai-monitor.timer
install -d -m 700 -o root -g root "$STATE_DIR"

if [ ! -f "$CONF" ]; then
    cat > "$CONF" <<CONFEOF
# TekshirAI monitor settings (no secrets here; the bot token is read from the app .env).
# Edit, then: sudo systemctl start tekshirai-monitor
ROOT_DOMAIN=$ROOT_DOMAIN
CERT_NAME=tekshirai
DISK_MAX_PCT=85
MEM_MIN_AVAIL_PCT=10
SWAP_MAX_PCT=80
CERT_MIN_DAYS=14
BACKUP_MAX_HOURS=36
FAILS_BEFORE_RESTART=3
MIN_RESTART_GAP_MIN=15
MAX_RESTARTS=3
RESTART_WINDOW_MIN=360
CONFEOF
    chmod 644 "$CONF"
    echo "    $CONF written"
else
    echo "    $CONF kept (already exists)"
fi

systemctl daemon-reload
systemctl enable --now tekshirai-monitor.timer >/dev/null
echo "==> First run"
systemctl start tekshirai-monitor.service || echo "WARN: monitor run failed — journalctl -u tekshirai-monitor -n 50"
cat "$STATE_DIR/last.txt" 2>/dev/null | sed 's/^/    /' || true
systemctl list-timers tekshirai-monitor.timer --no-pager 2>/dev/null | sed -n '1,2p' | sed 's/^/    /'
