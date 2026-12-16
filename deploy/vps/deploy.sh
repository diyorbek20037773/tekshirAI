#!/usr/bin/env bash
# TekshirAI — deploy to the airnet.uz VPS from Git Bash on Windows (ssh + scp + tar, no rsync).
#
# Usage (from the repo root):
#   bash deploy/vps/deploy.sh setup              # one-time server provisioning (server-setup.sh as root)
#   bash deploy/vps/deploy.sh env                # build /opt/tekshirai/shared/.env (= make-env.sh)
#   bash deploy/vps/deploy.sh app [--build]      # backend + frontend/dist + admin_panel/dist, new release
#   bash deploy/vps/deploy.sh models             # (re)upload frontend/dist/lesson-models (*.glb, ~110 MB)
#   bash deploy/vps/deploy.sh website            # npm run build TEKSHIRAI_WEBSITE, upload dist/
#   bash deploy/vps/deploy.sh dashboard          # npm run build ministry dashboard, upload dist/
#   bash deploy/vps/deploy.sh all [--build]      # app + website + dashboard
#   bash deploy/vps/deploy.sh rollback           # switch "current" to the previous release + restart
#   bash deploy/vps/deploy.sh status             # service, health, releases, disk, memory
#   bash deploy/vps/deploy.sh logs [N]           # last N lines of the app log (default 200)
#   bash deploy/vps/deploy.sh monitoring         # (re)install the health monitor (5-min timer, Telegram alerts)
#   bash deploy/vps/deploy.sh ci-key             # authorize ~/.ssh/tekshirai_ci.pub (GitHub Actions) on the server
#
# Works from Git Bash on Windows and from a Linux CI runner (GitHub Actions). In CI,
# config.sh values come from the environment: SERVER_IP, SSH_USER, SSH_KEY, SSH_HOSTKEY_CHECK=yes.
#
# Rules: one uvicorn worker (bot polling), never print secrets, and get the owner's
# explicit go-ahead before every deploy (see .claude/skills/vps-deploy/SKILL.md).

# Remote command strings are built locally on purpose (SC2029).
# shellcheck disable=SC2029
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
. "$KIT_DIR/config.sh"

log()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARN: %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

# ---- SSH plumbing --------------------------------------------------------------
[ "$SERVER_IP" != "CHANGE_ME" ] && [ -n "$SERVER_IP" ] || die "set SERVER_IP in deploy/vps/config.sh"
[ -f "$SSH_KEY" ] || die "SSH key not found: $SSH_KEY"

TARGET="$SSH_USER@$SERVER_IP"
SSH_OPTS=(-i "$SSH_KEY" -p "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes -o ServerAliveInterval=30
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)
SCP_OPTS=(-i "$SSH_KEY" -P "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes -o ServerAliveInterval=30
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)
if [ "$SSH_USER" = "root" ]; then SUDO=""; else SUDO="sudo -n"; fi

# Run a script (read from stdin) on the server as root: remote_root arg1 arg2 ... <<'EOF'
remote_root() {
    local args=""
    [ $# -gt 0 ] && args="$(printf '%q ' "$@")"
    ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO bash -s -- $args"
}
upload() { scp -q "${SCP_OPTS[@]}" "$1" "$TARGET:$2"; }

TS="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/tekshirai-deploy.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

require_gnu_tar() {
    local v; v="$(tar --version 2>&1 || true)"
    [[ "$v" == *"GNU tar"* ]] || die "GNU tar required (Git Bash /usr/bin/tar). Found: ${v%%$'\n'*}"
}

npm_build() {  # npm_build <dir>
    local dir="$1"
    [ -f "$dir/package.json" ] || die "no package.json in $dir"
    log "npm run build in $dir"
    if [ ! -d "$dir/node_modules" ]; then (cd "$dir" && npm install); fi
    (cd "$dir" && npm run build)
    [ -f "$dir/dist/index.html" ] || die "$dir/dist/index.html missing after build"
}

# ---- setup -------------------------------------------------------------------
cmd_setup() {
    log "Uploading setup templates to $TARGET:/tmp/tekshirai-setup"
    ssh "${SSH_OPTS[@]}" "$TARGET" 'rm -rf /tmp/tekshirai-setup && mkdir -p /tmp/tekshirai-setup'
    local f
    for f in nginx-tekshirai.conf nginx-snippet-common.conf nginx-snippet-proxy.conf \
             nginx-snippet-app.conf tekshirai.service \
             monitor.sh monitor-install.sh tekshirai-monitor.service tekshirai-monitor.timer; do
        upload "$KIT_DIR/$f" "/tmp/tekshirai-setup/$f"
    done
    log "Running server-setup.sh as root (takes a few minutes the first time)"
    ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO env \
        ROOT_DOMAIN=$(printf %q "$ROOT_DOMAIN") WWW_DOMAIN=$(printf %q "$WWW_DOMAIN") \
        APP_DOMAIN=$(printf %q "$APP_DOMAIN") DASHBOARD_DOMAIN=$(printf %q "$DASHBOARD_DOMAIN") \
        SSH_PORT=$(printf %q "$SSH_PORT") PYTHON_VERSION=$(printf %q "$PYTHON_VERSION") \
        FORCE_NGINX=$(printf %q "${FORCE_NGINX:-0}") SETUP_DIR=/tmp/tekshirai-setup \
        bash -s" < "$KIT_DIR/server-setup.sh"
}

# ---- models (GLB) ------------------------------------------------------------
# GLBs live once in /opt/tekshirai/shared/lesson-models and are hard-linked into
# every release (cp -al): no 110 MB upload per deploy, and FastAPI's path check
# (resolve() must stay inside frontend/dist) still passes, unlike a symlink.
cmd_models() {
    require_gnu_tar
    local src="$REPO_DIR/frontend/dist/lesson-models"
    [ -d "$src" ] || src="$REPO_DIR/frontend/public/lesson-models"
    if ! ls "$src"/*.glb >/dev/null 2>&1; then
        die "no *.glb in frontend/dist/lesson-models or frontend/public/lesson-models.
The GLBs are not in git: upload them once from the owner's PC (bash deploy/vps/deploy.sh models).
CI deploys reuse $APP_ROOT/shared/lesson-models on the server."
    fi
    log "Packing lesson models from ${src#"$REPO_DIR"/} ($(du -sh "$src" | cut -f1))"
    tar -czf "$WORK/models.tgz" -C "$src" .
    log "Uploading models ($(du -h "$WORK/models.tgz" | cut -f1))"
    upload "$WORK/models.tgz" "/tmp/tekshirai-models-$TS.tgz"
    remote_root "$TS" "$APP_ROOT" <<'REMOTE'
set -euo pipefail
TS="$1"; APP="$2"; TGZ="/tmp/tekshirai-models-$TS.tgz"
NEW="$APP/shared/lesson-models.new"
rm -rf "$NEW"; install -d -o tekshirai -g tekshirai "$NEW"
tar -xzf "$TGZ" -C "$NEW" --no-same-owner
chown -R tekshirai:tekshirai "$NEW"; chmod -R a+rX "$NEW"
rm -f "$TGZ"
rm -rf "$APP/shared/lesson-models.old"
[ -d "$APP/shared/lesson-models" ] && mv "$APP/shared/lesson-models" "$APP/shared/lesson-models.old"
mv "$NEW" "$APP/shared/lesson-models"
rm -rf "$APP/shared/lesson-models.old"
# Refresh the live release too (static files, no restart needed)
if [ -d "$APP/current/frontend/dist" ]; then
    rm -rf "$APP/current/frontend/dist/lesson-models"
    cp -al "$APP/shared/lesson-models" "$APP/current/frontend/dist/lesson-models"
fi
echo "models: $(ls "$APP/shared/lesson-models" | wc -l) files, $(du -sh "$APP/shared/lesson-models" | cut -f1)"
REMOTE
}

# ---- app ---------------------------------------------------------------------
cmd_app() {
    local build=0
    [ "${1:-}" = "--build" ] && build=1
    require_gnu_tar

    if [ "$build" = 1 ]; then
        npm_build "$REPO_DIR/frontend"
        npm_build "$REPO_DIR/admin_panel"
    fi
    [ -f "$REPO_DIR/frontend/dist/index.html" ]    || die "frontend/dist missing — run with --build"
    [ -f "$REPO_DIR/admin_panel/dist/index.html" ] || die "admin_panel/dist missing — run with --build"
    if [ "$build" = 0 ]; then
        local newer
        newer="$(find "$REPO_DIR/frontend/src" "$REPO_DIR/admin_panel/src" -type f \
                 -newer "$REPO_DIR/frontend/dist/index.html" 2>/dev/null | head -3 || true)"
        [ -z "$newer" ] || warn "some src files are newer than frontend/dist — consider: deploy.sh app --build
$newer"
    fi

    log "Packing the working tree"
    # Anchored excludes = paths from the repo root; unanchored = any depth.
    # Root-level docs/images (notes, form answers) are not needed on the server;
    # --no-wildcards-match-slash keeps './*.jpg' from matching frontend/dist/**.jpg.
    tar -czf "$WORK/app.tgz" -C "$REPO_DIR" \
        --anchored \
        --exclude=./.git --exclude=./.claude --exclude=./deploy \
        --exclude=./founders --exclude=./TEKSHIRAI_WEBSITE --exclude=./uploads \
        --exclude=./glb_formats --exclude=./profil_avatarlar --exclude=./sample_xato_togri \
        --exclude=./frontend/public --exclude=./frontend/dist/lesson-models \
        --exclude=./tests \
        --no-wildcards-match-slash \
        --exclude='./*.md' --exclude='./*.jpg' --exclude='./*.png' \
        --wildcards-match-slash \
        --no-anchored \
        --exclude=node_modules --exclude=__pycache__ --exclude='*.pyc' \
        --exclude='.env' --exclude='.env.*' --exclude='*.db' --exclude='*.sqlite3' \
        --exclude='*.dump' --exclude='*.bak' --exclude='backups' --exclude='*.sql.gz' \
        --exclude='*.pptx' --exclude='*.pdf' --exclude='*.docx' --exclude='~$*' \
        --exclude='*.mp4' --exclude='*.MOV' --exclude='*.mov' --exclude='*.log' \
        --exclude='.venv' --exclude='venv' --exclude='.DS_Store' --exclude='Thumbs.db' \
        .

    # Belt and braces: refuse to ship secrets or junk even if an exclude is wrong.
    local listing bad
    listing="$(tar -tzf "$WORK/app.tgz")"
    bad="$(grep -E '(^|/)\.env($|\.)|\.pptx$|\.pdf$|\.docx$|/node_modules/|^\./\.git/|\.db$' <<< "$listing" | head -5 || true)"
    [ -z "$bad" ] || die "tarball contains files that must not ship:
$bad"
    grep -qx '\./backend/main\.py' <<< "$listing" || die "backend/main.py missing from tarball"
    grep -qx '\./frontend/dist/index\.html' <<< "$listing" || die "frontend/dist missing from tarball"

    # First deploy: the GLBs aren't on the server yet.
    if ! ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO test -d $APP_ROOT/shared/lesson-models"; then
        log "Lesson models not on the server yet — uploading them first"
        cmd_models
    fi

    log "Uploading release $TS ($(du -h "$WORK/app.tgz" | cut -f1))"
    upload "$WORK/app.tgz" "/tmp/tekshirai-app-$TS.tgz"

    log "Installing release $TS on the server"
    remote_root "$TS" "$APP_ROOT" "$PYTHON_VERSION" "$KEEP_RELEASES" <<'REMOTE'
set -euo pipefail
TS="$1"; APP="$2"; PYV="$3"; KEEP="$4"
TGZ="/tmp/tekshirai-app-$TS.tgz"
R="$APP/releases/$TS"
UV_ENV=(env HOME="$APP" UV_PYTHON_INSTALL_DIR="$APP/python" UV_CACHE_DIR="$APP/.cache/uv"
        UV_PYTHON_PREFERENCE=only-managed UV_NO_PROGRESS=1)
as_app() { runuser -u tekshirai -- "$@"; }
cd "$APP"

[ -s "$APP/shared/.env" ] || { echo "ERROR: $APP/shared/.env missing — run: bash deploy/vps/make-env.sh"; exit 1; }

install -d -o tekshirai -g tekshirai "$R"
tar -xzf "$TGZ" -C "$R" --no-same-owner
rm -f "$TGZ"
chown -R tekshirai:tekshirai "$R"

# Shared state: .env (pydantic also reads ./.env), uploads/, GLB models (hard links)
ln -sfn "$APP/shared/.env" "$R/.env"
rm -rf "$R/uploads"; ln -sfn "$APP/shared/uploads" "$R/uploads"
if [ -d "$APP/shared/lesson-models" ]; then
    rm -rf "$R/frontend/dist/lesson-models"
    cp -al "$APP/shared/lesson-models" "$R/frontend/dist/lesson-models"
else
    echo "WARN: no shared/lesson-models — 3D lessons will 404 (run: deploy.sh models)"
fi

echo "--- venv (Python $PYV) + requirements"
as_app "${UV_ENV[@]}" uv venv --quiet --python "$PYV" "$R/.venv"
as_app "${UV_ENV[@]}" uv pip install --quiet --python "$R/.venv/bin/python" -r "$R/requirements.txt"
as_app "$R/.venv/bin/python" -m compileall -q "$R/backend" >/dev/null
as_app "$R/.venv/bin/python" -c "import sys; print('python', sys.version.split()[0])"

PREV="$(readlink -f "$APP/current" 2>/dev/null || true)"
ln -sfn "$R" "$APP/current.new" && mv -Tf "$APP/current.new" "$APP/current"
echo "--- current -> releases/$TS (previous: ${PREV##*/})"
systemctl restart tekshirai

check() {
    curl -fsS --max-time 5 http://127.0.0.1:8000/api/health >/dev/null 2>&1 &&
    curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:8000/api/lessons/subjects 2>/dev/null
}
ok=0
for _ in $(seq 1 45); do
    if check; then ok=1; break; fi
    sleep 2
done

if [ "$ok" != 1 ]; then
    echo "ERROR: health check failed (/api/health + /api/lessons/subjects). Last log lines:"
    journalctl -u tekshirai -n 60 --no-pager || true
    if [ -n "$PREV" ] && [ -d "$PREV" ] && [ "$PREV" != "$R" ]; then
        ln -sfn "$PREV" "$APP/current.new" && mv -Tf "$APP/current.new" "$APP/current"
        systemctl restart tekshirai
        echo "ROLLED BACK to ${PREV##*/}. The failed release stays in $R for inspection."
    fi
    exit 1
fi
echo "--- health: $(curl -fsS http://127.0.0.1:8000/api/health)"

# Prune old releases (keep $KEEP newest; never the current or previous one)
cur="$(readlink -f "$APP/current")"
ls -1d "$APP"/releases/*/ 2>/dev/null | sed 's:/$::' | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do
    [ "$old" = "$cur" ] || [ "$old" = "$PREV" ] || { rm -rf "$old"; echo "pruned ${old##*/}"; }
done
REMOTE

    log "External check via nginx: http://$SERVER_IP/api/health"
    local health
    health="$(curl -sS --max-time 10 "http://$SERVER_IP/api/health" 2>/dev/null || true)"
    if [ -z "$health" ]; then
        warn "not reachable from this PC on port 80 (airnet panel firewall? ufw?)"
    else
        echo "$health"
        case "$health" in *'"bot_running":false'*)
            warn "bot_running=false — TELEGRAM_BOT_TOKEN is empty or wrong in /opt/tekshirai/shared/.env" ;;
        esac
    fi
}

# ---- static sites (website / dashboard) -------------------------------------------
deploy_static() {  # deploy_static <name> <src dir> <host header>
    local name="$1" src="$2" host="$3"
    require_gnu_tar
    [ -d "$src" ] || die "$name source not found: $src (fix the path in config.sh)"
    npm_build "$src"
    tar -czf "$WORK/$name.tgz" -C "$src/dist" .
    log "Uploading $name ($(du -h "$WORK/$name.tgz" | cut -f1))"
    upload "$WORK/$name.tgz" "/tmp/tekshirai-$name-$TS.tgz"
    remote_root "$name" "$TS" "$WEB_ROOT" "$host" <<'REMOTE'
set -euo pipefail
NAME="$1"; TS="$2"; WEB="$3"; HOST="$4"
TGZ="/tmp/tekshirai-$NAME-$TS.tgz"; D="$WEB/$NAME"
rm -rf "$D.new"; install -d -m 755 "$D.new"
tar -xzf "$TGZ" -C "$D.new" --no-same-owner
rm -f "$TGZ"
chown -R root:root "$D.new"; chmod -R a+rX "$D.new"
[ -f "$D.new/index.html" ] || { echo "ERROR: index.html missing in upload"; exit 1; }
# Keep the previous version as $D.prev (manual rollback: swap the two dirs).
rm -rf "$D.prev"
[ -d "$D" ] && mv "$D" "$D.prev"
mv "$D.new" "$D"
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "Host: $HOST" http://127.0.0.1/)"
echo "--- $NAME live in $D (local nginx answer for Host $HOST: HTTP $code)"
case "$code" in
    200|301|308) ;;
    *) echo "ERROR: unexpected HTTP $code — restoring the previous version"
       if [ -d "$D.prev" ]; then rm -rf "$D.failed"; mv "$D" "$D.failed"; mv "$D.prev" "$D"; fi
       exit 1 ;;
esac
REMOTE
}

cmd_website()   { deploy_static website   "$WEBSITE_DIR"   "$ROOT_DOMAIN"; }
cmd_dashboard() { deploy_static dashboard "$DASHBOARD_DIR" "$DASHBOARD_DOMAIN"; }

# ---- operations --------------------------------------------------------------
cmd_rollback() {
    remote_root "$APP_ROOT" <<'REMOTE'
set -euo pipefail
APP="$1"
cur="$(readlink -f "$APP/current")"
prev="$(ls -1d "$APP"/releases/*/ | sed 's:/$::' | sort | awk -v c="$cur" '$0 == c {print last; exit} {last = $0}')"
[ -n "$prev" ] && [ -d "$prev" ] || { echo "ERROR: no release older than ${cur##*/}"; exit 1; }
ln -sfn "$prev" "$APP/current.new" && mv -Tf "$APP/current.new" "$APP/current"
systemctl restart tekshirai
for _ in $(seq 1 45); do
    curl -fsS --max-time 5 http://127.0.0.1:8000/api/health && { echo; echo "rolled back: ${cur##*/} -> ${prev##*/}"; exit 0; }
    sleep 2
done
echo "ERROR: still unhealthy after rollback"; journalctl -u tekshirai -n 60 --no-pager; exit 1
REMOTE
}

cmd_status() {
    remote_root "$APP_ROOT" <<'REMOTE'
APP="$1"
echo "--- service";  systemctl --no-pager --lines=0 status tekshirai | head -5
echo "--- health";   curl -sS --max-time 5 http://127.0.0.1:8000/api/health; echo
echo "--- current";  readlink -f "$APP/current"
echo "--- releases"; ls -1 "$APP/releases"
echo "--- nginx";    systemctl is-active nginx; nginx -t 2>&1 | tail -1
echo "--- certs";    certbot certificates 2>/dev/null | grep -E 'Certificate Name|Domains|Expiry' || echo "none yet"
echo "--- disk";     df -h / | tail -1
echo "--- memory";   free -m | sed -n '1,3p'
echo "--- monitor";  systemctl is-active tekshirai-monitor.timer 2>/dev/null || echo "monitor not installed (deploy.sh monitoring)"
cat /var/lib/tekshirai-monitor/last.txt 2>/dev/null || true
echo "--- auto-restarts (last 5)"; tail -5 /var/lib/tekshirai-monitor/restarts 2>/dev/null | cut -d' ' -f2- || true
REMOTE
}

# ---- monitoring --------------------------------------------------------------
cmd_monitoring() {
    local dir=/tmp/tekshirai-monitor-setup f
    log "Uploading the monitor to $TARGET:$dir"
    ssh "${SSH_OPTS[@]}" "$TARGET" "rm -rf $dir && mkdir -p $dir"
    for f in monitor.sh monitor-install.sh tekshirai-monitor.service tekshirai-monitor.timer; do
        upload "$KIT_DIR/$f" "$dir/$f"
    done
    ssh "${SSH_OPTS[@]}" "$TARGET" "$SUDO env SETUP_DIR=$dir ROOT_DOMAIN=$(printf %q "$ROOT_DOMAIN") \
        bash $dir/monitor-install.sh; rc=\$?; $SUDO rm -rf $dir; exit \$rc"
}

# ---- CI key (GitHub Actions) ---------------------------------------------------
# Adds the CI public key to $SSH_USER's authorized_keys with forwarding and pty disabled.
# Idempotent: an existing line with the same key is replaced. The key still has sudo
# (deploy.sh needs it), so keep the private half only in the GitHub secret VPS_SSH_KEY.
cmd_ci_key() {
    [ -f "$CI_KEY_PUB" ] || die "CI public key not found: $CI_KEY_PUB
Create it: ssh-keygen -t ed25519 -N '' -C tekshirai-ci-github-actions -f ~/.ssh/tekshirai_ci"
    local pub; pub="$(tr -d '\r' < "$CI_KEY_PUB" | head -1)"
    [[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || die "$CI_KEY_PUB is not a single ssh-ed25519 public key"
    log "Authorizing the CI key for $SSH_USER on $SERVER_IP"
    remote_root "$SSH_USER" "$pub" <<'REMOTE'
set -euo pipefail
U="$1"; PUB="$2"
OPTS='no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty'
HOME_DIR="$(getent passwd "$U" | cut -d: -f6)"
[ -n "$HOME_DIR" ] || { echo "ERROR: no user $U"; exit 1; }
AK="$HOME_DIR/.ssh/authorized_keys"
install -d -m 700 -o "$U" -g "$U" "$HOME_DIR/.ssh"
touch "$AK"
BLOB="$(printf '%s\n' "$PUB" | awk '{print $2}')"
[ -n "$BLOB" ] || { echo "ERROR: empty key"; exit 1; }
cp -p "$AK" "$AK.bak.$(date +%Y%m%d-%H%M%S)"
grep -vF "$BLOB" "$AK" > "$AK.tmp" || true
printf '%s %s\n' "$OPTS" "$PUB" >> "$AK.tmp"
chown "$U:$U" "$AK.tmp"; chmod 600 "$AK.tmp"
mv -f "$AK.tmp" "$AK"
echo "--- $AK: $(wc -l < "$AK") key(s); CI key installed with: $OPTS"
REMOTE
    log "Host key line for the GitHub secret VPS_KNOWN_HOSTS:"
    ssh-keyscan -p "$SSH_PORT" -t ed25519 "$SERVER_IP" 2>/dev/null || warn "ssh-keyscan failed"
}

cmd_logs() {
    local n="${1:-200}"
    remote_root "$n" <<'REMOTE'
journalctl -u tekshirai -n "$1" --no-pager
REMOTE
}

# ---- main ----------------------------------------------------------------------
case "${1:-}" in
    setup)     cmd_setup ;;
    env)       bash "$KIT_DIR/make-env.sh" ;;
    models)    cmd_models ;;
    app)       shift; cmd_app "${1:-}" ;;
    website)   cmd_website ;;
    dashboard) cmd_dashboard ;;
    all)       shift; cmd_app "${1:-}"; cmd_website; cmd_dashboard ;;
    rollback)  cmd_rollback ;;
    status)    cmd_status ;;
    logs)      shift; cmd_logs "${1:-200}" ;;
    monitoring) cmd_monitoring ;;
    ci-key)    cmd_ci_key ;;
    *) sed -n '2,21p' "$0"; exit 1 ;;
esac
