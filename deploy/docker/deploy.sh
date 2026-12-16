#!/usr/bin/env bash
# TekshirAI — Docker Compose deploy to the SHARED airnet VPS (ssh + scp + tar, no rsync).
#
# Usage (from the repo root, Git Bash on Windows or a Linux CI runner):
#   bash deploy/docker/deploy.sh check              # read-only: login, docker access, ports, disk, RAM, tools
#   bash deploy/docker/deploy.sh init               # dirs in /srv/tekshirai + compose/Dockerfile/nginx/bin + compose.vars
#   bash deploy/docker/deploy.sh env               # build /srv/tekshirai/.env (600); Gemini keys via stdin, values never printed
#   bash deploy/docker/deploy.sh models             # upload the GLB lesson models once (~110 MB)
#   bash deploy/docker/deploy.sh app [--build]      # new image tekshirai-app:<ts>, up, health gate, auto-rollback
#   bash deploy/docker/deploy.sh web [--no-build]   # build website + dashboard locally, upload, swap, check
#   bash deploy/docker/deploy.sh all [--build]      # app + web
#   bash deploy/docker/deploy.sh rollback           # previous tekshirai-app image tag
#   bash deploy/docker/deploy.sh restart            # recreate the app container (after editing .env)
#   bash deploy/docker/deploy.sh status             # our containers, health, tags, disk, RAM, monitor, backups
#   bash deploy/docker/deploy.sh logs [N] [svc]     # last N log lines (default 200, service app)
#   bash deploy/docker/deploy.sh backup             # pg_dump now into /srv/tekshirai/backups (7 kept)
#   bash deploy/docker/deploy.sh monitoring [--sidecar]  # user crontab: monitor every 5 min + daily backup
#   bash deploy/docker/deploy.sh ci-key             # print the CI public key + host key line (no server change)
#
# SHARED SERVER house rules (enforced here): everything stays in /srv/tekshirai, every
# compose call is `docker compose -p tekshirai` through /srv/tekshirai/bin/dc, no sudo,
# no global docker prune, no firewall/SSH/Caddy changes. One uvicorn worker.
# Secrets never go through argv or stdout: only key names and "set/EMPTY" are printed.

# Remote command strings are built locally on purpose (SC2029).
# shellcheck disable=SC2029
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=config.sh
. "$KIT_DIR/config.sh"

log()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARN: %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

[ -n "$SERVER_IP" ] || die "SERVER_IP is empty (deploy/docker/config.sh)"
[ -f "$SSH_KEY" ] || die "SSH key not found: $SSH_KEY"
[ "$SSH_USER" != "root" ] && [ "$SSH_USER" != "ubuntu" ] || \
    die "SSH_USER=$SSH_USER: on the shared server we use our own login (default: tekshirai), never root/ubuntu"
for p in "$APP_PORT" "$WEB_PORT"; do
    [[ "$p" =~ ^[0-9]+$ ]] && [ "$p" -gt 8000 ] && [ "$p" -lt 65536 ] || die "ports must be numbers above 8000 (got $p)"
done
[ "$APP_PORT" != "$WEB_PORT" ] || die "APP_PORT and WEB_PORT must differ"
[ "$BIND_ADDR" = "127.0.0.1" ] || die "admin rule: ports are published on 127.0.0.1 only (BIND_ADDR=$BIND_ADDR)"

TARGET="$SSH_USER@$SERVER_IP"
SSH_OPTS=(-i "$SSH_KEY" -p "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes -o ServerAliveInterval=30
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)
SCP_OPTS=(-i "$SSH_KEY" -P "$SSH_PORT" -o IdentitiesOnly=yes -o BatchMode=yes -o ServerAliveInterval=30
          -o StrictHostKeyChecking="$SSH_HOSTKEY_CHECK" -o ConnectTimeout=15)

TS="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/tekshirai-docker.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

# ssh/scp exit 255 = the connection itself failed (timeout, refused, reset). The shared
# server can drop bursts of new SSH connections, and Git Bash's ssh can't multiplex
# (ControlMaster fails under msys), so retry those - and only those - with a backoff.
retry255() {
    local rc i
    for i in 1 2 3 4; do
        rc=0; "$@" || rc=$?
        [ "$rc" -eq 255 ] || return "$rc"
        [ "$i" -lt 4 ] || break
        warn "SSH connection failed (try $i/4), retrying in $((i * 15)) s"
        sleep $((i * 15))
    done
    return 255
}
rsh() { retry255 ssh "${SSH_OPTS[@]}" "$TARGET" "$@"; }
upload() { retry255 scp -q "${SCP_OPTS[@]}" "$1" "$TARGET:$2"; }

# Common header of every remote script: strict mode, cd /srv/tekshirai, small helpers.
# Remote scripts run as OUR login (no sudo). $1 = REMOTE_DIR, the rest = script args.
read -r -d '' PRELUDE <<'PRELUDE_EOF' || true
set -euo pipefail
R="$1"; shift
if [ ! -d "$R" ] || [ ! -w "$R" ]; then
    echo "ERROR: $R is missing or not writable by $(id -un)."
    echo "       Ask the admin: sudo install -d -o $(id -un) -g $(id -gn) -m 750 $R"
    exit 1
fi
cd "$R"
DC="$R/bin/dc"
getvar() { [ -f compose.vars ] || return 0; sed -n "s/^$1=//p" compose.vars | tail -1; }
setvar() {
    touch compose.vars
    if grep -q "^$1=" compose.vars; then sed -i "s|^$1=.*|$1=$2|" compose.vars
    else printf '%s=%s\n' "$1" "$2" >> compose.vars; fi
}
code() {  # code <url> [host header] -> HTTP status, 000 = no answer
    if command -v curl >/dev/null 2>&1; then
        if [ -n "${2:-}" ]; then curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "Host: $2" "$1" || true
        else curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$1" || true; fi
    else
        python3 - "$1" "${2:-}" <<'PY' 2>/dev/null || echo 000
import sys, urllib.request, urllib.error
req = urllib.request.Request(sys.argv[1], headers={"Host": sys.argv[2]} if sys.argv[2] else {})
try:
    print(urllib.request.urlopen(req, timeout=15).status)
except urllib.error.HTTPError as e:
    print(e.code)
except Exception:
    print("000")
PY
    fi
}
body() {
    if command -v curl >/dev/null 2>&1; then curl -sS --max-time 5 "$1" || true
    else python3 -c 'import sys,urllib.request; print(urllib.request.urlopen(sys.argv[1], timeout=5).read().decode())' "$1" 2>/dev/null || true; fi
}
app_healthy() {
    local p; p="$(getvar APP_PORT)"
    [ "$(code "http://127.0.0.1:$p/api/health")" = 200 ] &&
    [ "$(code "http://127.0.0.1:$p/api/lessons/subjects")" = 200 ]
}
wait_healthy() {  # wait_healthy <seconds>
    local end=$((SECONDS + $1))
    while [ "$SECONDS" -lt "$end" ]; do app_healthy && return 0; sleep 3; done
    return 1
}
PRELUDE_EOF

# remote_run [args...] <<'REMOTE' ... REMOTE   — PRELUDE + the heredoc, run as our login.
remote_run() {
    local args
    args="$(printf '%q ' "$REMOTE_DIR" "$@")"
    local script
    # One { ... } group: bash parses the whole script before running any of it, and the
    # group's stdin is /dev/null. Otherwise `docker compose exec` (which reads stdin)
    # would swallow the rest of the script that `bash -s` is still reading from stdin.
    # Buffered, so a retry re-sends all of it.
    script="$(printf '{\nexec </dev/null\n%s\n' "$PRELUDE"; cat; printf '\n}\n')"
    _run_buffered() { printf '%s\n' "$script" | ssh "${SSH_OPTS[@]}" "$TARGET" "bash -s -- $args"; }
    retry255 _run_buffered
}

require_gnu_tar() {
    local v; v="$(tar --version 2>&1 || true)"
    [[ "$v" == *"GNU tar"* ]] || die "GNU tar required (Git Bash /usr/bin/tar). Found: ${v%%$'\n'*}"
}

npm_build() {  # npm_build <dir>
    local dir="$1"
    [ -f "$dir/package.json" ] || die "no package.json in $dir"
    log "npm run build in ${dir#"$REPO_DIR"/}"
    if [ ! -d "$dir/node_modules" ]; then
        if [ -f "$dir/package-lock.json" ]; then (cd "$dir" && npm ci); else (cd "$dir" && npm install); fi
    fi
    (cd "$dir" && npm run build)
    [ -f "$dir/dist/index.html" ] || die "$dir/dist/index.html missing after build"
}

# ---- kit upload (compose, Dockerfile, nginx conf, bin/) -----------------------------
KIT_FILES=(docker-compose.yml docker-compose.caddy.yml Dockerfile .dockerignore nginx-web.conf
           bin/dc bin/backup.sh bin/monitor.sh bin/monitor_sidecar.py)

push_kit() {
    require_gnu_tar
    local f
    for f in "${KIT_FILES[@]}"; do
        [ -f "$KIT_DIR/$f" ] || die "kit file missing: deploy/docker/$f"
        if grep -q $'\r' "$KIT_DIR/$f"; then die "deploy/docker/$f has CRLF line endings (convert to LF)"; fi
    done
    tar --force-local -czf "$WORK/kit.tgz" -C "$KIT_DIR" "${KIT_FILES[@]}"
    upload "$WORK/kit.tgz" "$REMOTE_DIR/.kit-$TS.tgz"
    remote_run "$TS" "$APP_PORT" "$WEB_PORT" "$BIND_ADDR" "$CADDY_NETWORK" "$APP_MEM_LIMIT" \
               "$DB_MEM_LIMIT" "$KEEP_BACKUPS" "$ROOT_DOMAIN" "$DASHBOARD_DOMAIN" <<'REMOTE'
TS="$1"; APP_PORT="$2"; WEB_PORT="$3"; BIND="$4"; CADDY_NET="$5"; APP_MEM="$6"; DB_MEM="$7"
KEEPB="$8"; ROOT_DOMAIN="$9"; DASH_DOMAIN="${10}"
K=".kit-$TS"
rm -rf "$K"; mkdir -p "$K"
tar -xzf "$K.tgz" -C "$K" --no-same-owner; rm -f "$K.tgz"
mkdir -p bin nginx
for f in docker-compose.yml docker-compose.caddy.yml; do mv -f "$K/$f" "$R/$f"; done
mkdir -p kit
for f in Dockerfile .dockerignore; do mv -f "$K/$f" "kit/$f"; done   # copied into each release
old_conf="$(cat nginx/default.conf 2>/dev/null || true)"
mv -f "$K/nginx-web.conf" nginx/default.conf.new && mv -f nginx/default.conf.new nginx/default.conf
for f in dc backup.sh monitor.sh monitor_sidecar.py; do mv -f "$K/bin/$f" "bin/$f"; done
chmod 755 bin/dc bin/backup.sh bin/monitor.sh; chmod 644 bin/monitor_sidecar.py nginx/default.conf
rm -rf "$K"

# Non-secret compose settings. APP_TAG and MONITOR_MODE are kept as they are.
setvar APP_PORT "$APP_PORT"; setvar WEB_PORT "$WEB_PORT"; setvar BIND_ADDR "$BIND"
setvar CADDY_NETWORK "$CADDY_NET"; setvar APP_MEM_LIMIT "$APP_MEM"; setvar DB_MEM_LIMIT "$DB_MEM"
setvar KEEP_BACKUPS "$KEEPB"; setvar ROOT_DOMAIN "$ROOT_DOMAIN"; setvar DASHBOARD_DOMAIN "$DASH_DOMAIN"
setvar HOST_UID "$(id -u)"; setvar HOST_GID "$(id -g)"
[ -n "$(getvar APP_TAG)" ] || setvar APP_TAG none
[ -n "$(getvar MONITOR_MODE)" ] || setvar MONITOR_MODE cron
chmod 644 compose.vars

# nginx conf changed while web runs -> validate + reload (no restart, no downtime)
if [ "$old_conf" != "$(cat nginx/default.conf)" ] && [ -s .env ] && [ -n "$("$DC" ps -q web 2>/dev/null)" ]; then
    if "$DC" exec -T web nginx -t -q; then "$DC" exec -T web nginx -s reload && echo "--- web: nginx config reloaded"
    else echo "ERROR: new nginx config is invalid (web keeps running the old one)"; exit 1; fi
fi
echo "--- kit installed in $R (compose project: tekshirai)"
REMOTE
}

# ---- check (read-only) -----------------------------------------------------------
cmd_check() {
    log "Read-only check of $TARGET"
    local script
    script="$(cat <<'REMOTE'
R="$1"; APP_PORT="$2"; WEB_PORT="$3"
echo "--- login";   echo "user=$(id -un) uid=$(id -u) groups=$(id -Gn)"; echo "host=$(hostname) arch=$(uname -m) $(. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME")"
echo "--- $R";      if [ -d "$R" ]; then ls -ld "$R"; [ -w "$R" ] && echo "writable: yes" || echo "writable: NO (ask the admin to chown it to $(id -un))"; else echo "missing (ask the admin to create it, owned by $(id -un))"; fi
echo "--- docker"
if docker ps >/dev/null 2>&1; then
    echo "docker ps without sudo: OK (server $(docker version --format '{{.Server.Version}}' 2>/dev/null))"
    docker compose version 2>/dev/null || echo "docker compose plugin: MISSING (ask the admin)"
    echo "our containers (project tekshirai):"
    docker ps -a --filter label=com.docker.compose.project=tekshirai --format '  {{.Names}}  {{.Status}}  {{.Ports}}'
    echo "running containers in total: $(docker ps -q | wc -l) (other projects are not inspected)"
else
    echo "docker ps without sudo: NO -> ask the admin to add $(id -un) to the docker group"
fi
echo "--- ports (need free: APP_PORT=$APP_PORT WEB_PORT=$WEB_PORT)"
if command -v ss >/dev/null 2>&1; then
    for p in "$APP_PORT" "$WEB_PORT"; do
        if ss -Hltn "sport = :$p" 2>/dev/null | grep -q .; then
            if docker ps --filter label=com.docker.compose.project=tekshirai --format '{{.Ports}}' 2>/dev/null | grep -q ":$p->"; then
                echo "  $p: used by OUR container (ok)"
            else echo "  $p: IN USE by something else -> pick another port"; fi
        else echo "  $p: free"; fi
    done
    echo "  listening above 8000: $(ss -Hltn 2>/dev/null | awk '{n=split($4,a,":"); p=a[n]; if (p+0 > 8000) print p}' | sort -nu | tr '\n' ' ')"
else echo "  ss not available"; fi
echo "--- disk";   df -h "$( [ -d "$R" ] && echo "$R" || echo / )" | tail -1
docker system df 2>/dev/null | head -5 || true
echo "--- memory"; free -m | sed -n '1,3p'; echo "cpus: $(nproc)"
echo "--- tools";  for t in curl python3 flock crontab tar ss; do printf '  %-8s %s\n' "$t" "$(command -v "$t" || echo MISSING)"; done
out="$(crontab -l 2>&1)"; rc=$?
if [ $rc = 0 ]; then echo "  crontab: allowed ($(printf '%s\n' "$out" | grep -c tekshirai-managed) tekshirai lines)"
elif printf '%s' "$out" | grep -qi 'no crontab'; then echo "  crontab: allowed (empty)"
else echo "  crontab: NOT allowed -> monitoring falls back to the sidecar (deploy.sh monitoring --sidecar)"; fi
REMOTE
)"
    _check_buffered() { printf '%s\n' "$script" | ssh "${SSH_OPTS[@]}" "$TARGET" "bash -s -- $(printf '%q ' "$REMOTE_DIR" "$APP_PORT" "$WEB_PORT")"; }
    retry255 _check_buffered
}

# ---- init -------------------------------------------------------------------------
cmd_init() {
    log "Init $REMOTE_DIR on $TARGET"
    remote_run "$APP_PORT" "$WEB_PORT" <<'REMOTE'
APP_PORT="$1"; WEB_PORT="$2"
docker ps >/dev/null 2>&1 || { echo "ERROR: $(id -un) cannot use docker without sudo (ask the admin for the docker group)"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "ERROR: docker compose plugin missing (ask the admin)"; exit 1; }
for p in "$APP_PORT" "$WEB_PORT"; do
    if command -v ss >/dev/null 2>&1 && [ -n "$(ss -Hltn "sport = :$p" 2>/dev/null)" ] &&
       ! grep -q ":$p->" <<< "$(docker ps --filter label=com.docker.compose.project=tekshirai --format '{{.Ports}}')"; then
        echo "ERROR: port $p is already used by another service. Set another APP_PORT/WEB_PORT in deploy/docker/config.sh"; exit 1
    fi
done
mkdir -p releases shared/lesson-models web/website web/dashboard nginx bin monitor logs backups
chmod 750 "$R" 2>/dev/null || true
chmod 700 backups monitor logs
chmod 755 shared shared/lesson-models web web/website web/dashboard nginx bin
echo "--- dirs ready in $R: releases shared/lesson-models web nginx bin monitor logs backups"
REMOTE
    push_kit
}

# ---- env --------------------------------------------------------------------------
COPY_KEYS=(GEMINI_API_KEYS GEMINI_MODEL ADMIN_TELEGRAM_IDS
           FREE_DAILY_LIMIT PREMIUM_DAILY_LIMIT MAX_IMAGE_SIZE_MB FREE_CHAT_LIMIT PREMIUM_CHAT_LIMIT)

cmd_env() {
    local local_env="$REPO_DIR/.env"
    [ -f "$local_env" ] || die "local .env not found: $local_env"

    # KEY=VALUE for the allowed keys only (CRLF stripped). Goes straight into ssh stdin.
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
        done < "$local_env"
    }
    local -a subset present=()
    mapfile -t subset < <(extract_local)
    local line k v gemini_count=0 p
    for line in "${subset[@]}"; do
        k="${line%%=*}"; v="${line#*=}"
        if [ -n "$v" ]; then present+=("$k"); fi
        if [ "$k" = "GEMINI_API_KEYS" ]; then
            gemini_count=0
            IFS=',' read -ra parts <<< "$v"
            for p in "${parts[@]}"; do [ -z "${p//[[:space:]]/}" ] || gemini_count=$((gemini_count + 1)); done
        fi
    done
    unset v parts p
    echo "Local .env -> server (names only): ${present[*]:-(nothing)}"
    echo "Gemini keys found locally: $gemini_count"
    [ "$gemini_count" -gt 0 ] || warn "no GEMINI_API_KEYS locally — checks will fail until they are set on the server"

    log "Streaming the allowed keys to $REMOTE_DIR/.env.import (stdin, umask 077)"
    _send_import() {
        printf '%s\n' "${subset[@]}" | ssh "${SSH_OPTS[@]}" "$TARGET" \
            "umask 077; cd $(printf %q "$REMOTE_DIR") && cat > .env.import"
    }
    retry255 _send_import
    unset subset

    log "Merging $REMOTE_DIR/.env on the server"
    remote_run "$APP_DOMAIN" "$ROOT_DOMAIN" "$WWW_DOMAIN" "$DASHBOARD_DOMAIN" "$DEMO_MODE" <<'REMOTE'
umask 077
APP_DOMAIN="$1"; ROOT_DOMAIN="$2"; WWW_DOMAIN="$3"; DASH_DOMAIN="$4"; DEMO="$5"
ENV=.env; IMP=.env.import
trap 'rm -f "$IMP" .env.tmp' EXIT
[ -f "$IMP" ] || { echo "ERROR: $IMP missing"; exit 1; }
val() { [ -f "$2" ] && sed -n "s/^$1=//p" "$2" | tail -1 | tr -d '\r' || true; }
rand_hex() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

TOKEN="$(val TELEGRAM_BOT_TOKEN "$ENV")"
case "$TOKEN" in *PASTE*|*CHANGE*|*TODO*) TOKEN="" ;; esac
PGPW="$(val POSTGRES_PASSWORD "$ENV")"
if [ -z "$PGPW" ]; then
    if docker volume inspect tekshirai_pgdata >/dev/null 2>&1; then
        echo "ERROR: volume tekshirai_pgdata exists but .env has no POSTGRES_PASSWORD."
        echo "       A new password would not match the database. Restore .env from .env.bak.* first."
        exit 1
    fi
    PGPW="$(rand_hex 24)"
fi
SECRET="$(val SECRET_KEY "$ENV")"
[ -n "$SECRET" ] && [ "$SECRET" != "change-this-secret-key" ] || SECRET="$(rand_hex 32)"
ADMIN_PASSWORD="$(val ADMIN_PASSWORD "$ENV")"; [ -n "$ADMIN_PASSWORD" ] || ADMIN_PASSWORD="$(rand_hex 12)"
ADMIN_SECRET="$(val ADMIN_SECRET "$ENV")";     [ -n "$ADMIN_SECRET" ]   || ADMIN_SECRET="$(rand_hex 12)"
pick() {  # local import > existing server value > default
    local v; v="$(val "$1" "$IMP")"
    [ -n "$v" ] || v="$(val "$1" "$ENV")"
    [ -n "$v" ] || v="${2:-}"
    printf '%s' "$v"
}

MANAGED=" TELEGRAM_BOT_TOKEN WEBAPP_URL POSTGRES_PASSWORD DATABASE_URL DATABASE_URL_SYNC APP_ENV SECRET_KEY
 DEMO_MODE CORS_ORIGINS WEBAUTHN_RP_ID WEBAUTHN_RP_NAME WEBAUTHN_ORIGIN ADMIN_TELEGRAM_IDS ADMIN_PASSWORD
 ADMIN_SECRET GEMINI_API_KEYS GEMINI_MODEL FREE_DAILY_LIMIT PREMIUM_DAILY_LIMIT MAX_IMAGE_SIZE_MB
 FREE_CHAT_LIMIT PREMIUM_CHAT_LIMIT "
# compose.vars names must never live in .env (they'd be ambiguous for interpolation).
DROP=" APP_TAG APP_PORT WEB_PORT BIND_ADDR CADDY_NETWORK APP_HOST APP_MEM_LIMIT DB_MEM_LIMIT MONITOR_MODE HOST_UID HOST_GID "

if [ -f "$ENV" ]; then
    cp -p "$ENV" "$ENV.bak.$(date +%Y%m%d-%H%M%S)"
    ls -1t "$ENV".bak.* 2>/dev/null | tail -n +6 | xargs -r rm -f   # keep 5
fi

{
cat <<EOF
# TekshirAI production env (Docker, shared server) — generated by deploy/docker/deploy.sh env on $(date -Is)
# Edit:   nano $R/.env      then:   $R/bin/dc up -d --no-deps --force-recreate app
# Re-running "deploy.sh env" keeps TELEGRAM_BOT_TOKEN, POSTGRES_PASSWORD, SECRET_KEY and ADMIN_*.
# Format: KEY=value, no quotes, no spaces around '=', no '\$' in values.

# ===== Telegram bot token from @BotFather (the OWNER pastes it here) =====
TELEGRAM_BOT_TOKEN=$TOKEN
WEBAPP_URL=https://$APP_DOMAIN

# ===== Database (compose service "db"; never published on the host) =====
POSTGRES_PASSWORD=$PGPW
DATABASE_URL=postgresql://tekshirai:$PGPW@db:5432/tekshirai
DATABASE_URL_SYNC=postgresql://tekshirai:$PGPW@db:5432/tekshirai

# ===== App =====
APP_ENV=production
SECRET_KEY=$SECRET
DEMO_MODE=$DEMO
CORS_ORIGINS=https://$APP_DOMAIN,https://$ROOT_DOMAIN,https://$WWW_DOMAIN,https://$DASH_DOMAIN
WEBAUTHN_RP_ID=$APP_DOMAIN
WEBAUTHN_RP_NAME=TekshirAI
WEBAUTHN_ORIGIN=https://$APP_DOMAIN

# ===== Admin panel (/admin); read on the server only: grep '^ADMIN_' $R/.env =====
ADMIN_TELEGRAM_IDS=$(pick ADMIN_TELEGRAM_IDS)
ADMIN_PASSWORD=$ADMIN_PASSWORD
ADMIN_SECRET=$ADMIN_SECRET

# ===== Gemini =====
GEMINI_API_KEYS=$(pick GEMINI_API_KEYS)
GEMINI_MODEL=$(pick GEMINI_MODEL gemini-2.5-flash)

# ===== Limits =====
FREE_DAILY_LIMIT=$(pick FREE_DAILY_LIMIT 3)
PREMIUM_DAILY_LIMIT=$(pick PREMIUM_DAILY_LIMIT 999)
MAX_IMAGE_SIZE_MB=$(pick MAX_IMAGE_SIZE_MB 10)
FREE_CHAT_LIMIT=$(pick FREE_CHAT_LIMIT 3)
PREMIUM_CHAT_LIMIT=$(pick PREMIUM_CHAT_LIMIT 10)
EOF
# Keep any extra keys the owner added by hand on the server.
if [ -f "$ENV" ]; then
    extra="$(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$ENV" | while IFS= read -r l; do
        k="${l%%=*}"
        case "$MANAGED$DROP" in *" $k "*) ;; *) printf '%s\n' "$l" ;; esac
    done)"
    if [ -n "$extra" ]; then printf '\n# ===== Extra (kept from the previous .env) =====\n%s\n' "$extra"; fi
fi
} > .env.tmp
unset PGPW SECRET ADMIN_PASSWORD ADMIN_SECRET TOKEN extra
chmod 600 .env.tmp
mv -f .env.tmp "$ENV"

echo "--- $R/.env written (chmod 600, owner $(id -un)). Keys:"
while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    k="${line%%=*}"; v="${line#*=}"
    if [ -n "$v" ]; then echo "    $k: set"; else echo "    $k: EMPTY"; fi
done < "$ENV"
dollar="$(grep -E '^[A-Za-z_][A-Za-z0-9_]*=.*\$' "$ENV" | cut -d= -f1 | tr '\n' ' ' || true)"
[ -z "$dollar" ] || echo "WARN: these values contain '\$', which docker compose would mangle: $dollar"
if [ -z "$(val TELEGRAM_BOT_TOKEN "$ENV")" ]; then
    echo
    echo ">>> TELEGRAM_BOT_TOKEN is EMPTY. The owner sets it on the server:"
    echo ">>>   nano $R/.env      (paste the token right after TELEGRAM_BOT_TOKEN=)"
    echo ">>>   $R/bin/dc up -d --no-deps --force-recreate app"
fi
if [ "$(getvar APP_TAG)" != "none" ] && [ -n "$("$DC" ps -q app 2>/dev/null)" ]; then
    "$DC" up -d --no-build --no-deps --force-recreate app
    if wait_healthy 150; then echo "--- app recreated with the new env: healthy"
    else echo "ERROR: app unhealthy after the env change:"; "$DC" logs --tail 60 app; exit 1; fi
fi
REMOTE
}

# ---- models (GLB) ------------------------------------------------------------------
# Files are moved into the existing shared/lesson-models one by one (rename = atomic).
# Replacing the directory itself would leave the running container's bind mount on the
# old, deleted directory.
cmd_models() {
    require_gnu_tar
    local src="$REPO_DIR/frontend/public/lesson-models"
    ls "$src"/*.glb >/dev/null 2>&1 || src="$REPO_DIR/frontend/dist/lesson-models"
    ls "$src"/*.glb >/dev/null 2>&1 || die "no *.glb in frontend/public/lesson-models or frontend/dist/lesson-models.
The GLBs are not in git: upload them from the owner's PC (bash deploy/docker/deploy.sh models)."
    log "Packing lesson models from ${src#"$REPO_DIR"/} ($(du -sh "$src" | cut -f1))"
    tar --force-local -czf "$WORK/models.tgz" -C "$src" .
    log "Uploading models ($(du -h "$WORK/models.tgz" | cut -f1)) — slow links take a few minutes"
    upload "$WORK/models.tgz" "$REMOTE_DIR/shared/.models-$TS.tgz"
    remote_run "$TS" <<'REMOTE'
TS="$1"; TGZ="shared/.models-$TS.tgz"; NEW="shared/.lesson-models.new"; DST="shared/lesson-models"
rm -rf "$NEW"; mkdir -p "$NEW" "$DST"
tar -xzf "$TGZ" -C "$NEW" --no-same-owner; rm -f "$TGZ"
if [ -n "$(find "$NEW" -mindepth 1 -type d)" ]; then echo "ERROR: expected a flat folder of .glb files"; rm -rf "$NEW"; exit 1; fi
names="$(cd "$NEW" && ls -1)"
[ -n "$names" ] || { echo "ERROR: empty upload"; rm -rf "$NEW"; exit 1; }
chmod 644 "$NEW"/*
for f in "$NEW"/*; do mv -f "$f" "$DST/"; done
# Drop files that are no longer in the upload
for f in "$DST"/*; do
    n="${f##*/}"
    grep -qxF -- "$n" <<< "$names" || { rm -f -- "$f"; echo "removed $n"; }
done
rmdir "$NEW"
chmod 755 "$DST"
echo "--- models: $(find "$DST" -maxdepth 1 -name '*.glb' | wc -l) GLB files, $(du -sh "$DST" | cut -f1) in $R/$DST"
REMOTE
}

# ---- app ---------------------------------------------------------------------------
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

    log "Packing the release (explicit file list + Dockerfile)"
    tar --force-local -czf "$WORK/app.tgz" \
        --exclude=__pycache__ --exclude='*.pyc' --exclude='.env' --exclude='.env.*' \
        --exclude=frontend/dist/lesson-models --exclude='*.db' --exclude='*.log' \
        -C "$REPO_DIR" requirements.txt backend scripts frontend/dist admin_panel/dist
    local listing bad
    listing="$(tar --force-local -tzf "$WORK/app.tgz")"
    bad="$(grep -E '(^|/)\.env($|\.)|\.db$|\.dump$|\.pptx$|\.pdf$|\.docx$|/node_modules/|^frontend/dist/lesson-models/' <<< "$listing" | head -5 || true)"
    [ -z "$bad" ] || die "release contains files that must not ship:
$bad"
    grep -qx 'backend/main\.py' <<< "$listing" || die "backend/main.py missing from the release"
    grep -qx 'frontend/dist/index\.html' <<< "$listing" || die "frontend/dist/index.html missing from the release"
    grep -qx 'admin_panel/dist/index\.html' <<< "$listing" || die "admin_panel/dist/index.html missing from the release"

    log "Updating the kit on the server"
    push_kit

    local has_models=0
    rsh "ls $(printf %q "$REMOTE_DIR")/shared/lesson-models/*.glb >/dev/null 2>&1" || has_models=$?
    [ "$has_models" -ne 255 ] || die "cannot reach the server"
    if [ "$has_models" -ne 0 ]; then
        if ls "$REPO_DIR"/frontend/public/lesson-models/*.glb "$REPO_DIR"/frontend/dist/lesson-models/*.glb >/dev/null 2>&1; then
            log "Lesson models not on the server yet — uploading them first"
            cmd_models
        else
            warn "no GLBs on the server and none locally: 3D lessons will 404 until: deploy.sh models (from the owner's PC)"
        fi
    fi

    log "Uploading release $TS ($(du -h "$WORK/app.tgz" | cut -f1))"
    upload "$WORK/app.tgz" "$REMOTE_DIR/releases/.app-$TS.tgz"

    log "Building tekshirai-app:$TS and switching over"
    remote_run "$TS" "$KEEP_IMAGES" <<'REMOTE'
TS="$1"; KEEP="$2"
[ -s .env ] || { rm -f "releases/.app-$TS.tgz"; echo "ERROR: $R/.env missing — run: deploy.sh env"; exit 1; }
touch monitor/deploying; trap 'rm -f monitor/deploying' EXIT    # monitor: no restarts/alerts meanwhile

REL="releases/$TS"
mkdir -p "$REL"
tar -xzf "releases/.app-$TS.tgz" -C "$REL" --no-same-owner; rm -f "releases/.app-$TS.tgz"
cp kit/Dockerfile "$REL/Dockerfile"; cp kit/.dockerignore "$REL/.dockerignore"

PREV="$(getvar APP_TAG)"; [ "$PREV" != "none" ] || PREV=""
# Safety copy of the DB before new code runs its startup migrations.
if [ -n "$("$DC" ps -q db 2>/dev/null)" ]; then
    "$R/bin/backup.sh" predeploy || echo "WARN: pre-deploy backup failed (continuing)"
fi

setvar APP_TAG "$TS"
echo "--- docker compose build app (tekshirai-app:$TS)"
if ! "$DC" build app; then
    setvar APP_TAG "${PREV:-none}"
    echo "ERROR: image build failed; APP_TAG stays ${PREV:-none}. Release dir kept: $REL"; exit 1
fi
echo "--- up (previous: ${PREV:-none})"
"$DC" up -d --no-build
if wait_healthy 180; then
    echo "--- healthy: $(body "http://127.0.0.1:$(getvar APP_PORT)/api/health")"
else
    echo "ERROR: health gate failed (/api/health + /api/lessons/subjects). Last app log lines:"
    "$DC" logs --tail 80 app || true
    if [ -n "$PREV" ] && docker image inspect "tekshirai-app:$PREV" >/dev/null 2>&1; then
        setvar APP_TAG "$PREV"
        "$DC" up -d --no-build
        if wait_healthy 180; then echo "ROLLED BACK to tekshirai-app:$PREV (healthy). Failed image kept: tekshirai-app:$TS"
        else echo "ERROR: still unhealthy after rolling back to $PREV"; fi
    fi
    exit 1
fi

# Keep the newest $KEEP of OUR image tags (+ current + previous). Only tekshirai-app:*.
cur="$(getvar APP_TAG)"
{ docker image ls tekshirai-app --format '{{.Tag}}' | grep -E '^[0-9]{8}-[0-9]{6}$' || true; } | sort -r | tail -n +"$((KEEP + 1))" |
while read -r t; do
    [ "$t" = "$cur" ] || [ "$t" = "$PREV" ] && continue
    docker image rm "tekshirai-app:$t" >/dev/null 2>&1 && echo "pruned image tekshirai-app:$t" || true
done
for d in releases/*/; do
    t="$(basename "$d")"
    [ "$t" = "$cur" ] || [ "$t" = "$PREV" ] && continue
    docker image inspect "tekshirai-app:$t" >/dev/null 2>&1 || { rm -rf "releases/$t"; echo "pruned release dir $t"; }
done
echo "--- images: $(docker image ls tekshirai-app --format '{{.Tag}}' | sort -r | tr '\n' ' ')"
REMOTE
}

# ---- web (website + dashboard) ----------------------------------------------------
cmd_web() {
    local nobuild=0 name src
    [ "${1:-}" = "--no-build" ] && nobuild=1
    require_gnu_tar
    for name in website dashboard; do
        if [ "$name" = website ]; then src="$WEBSITE_DIR"; else src="$DASHBOARD_DIR"; fi
        [ -d "$src" ] || die "$name source not found: $src"
        if [ "$nobuild" = 0 ] || [ ! -f "$src/dist/index.html" ]; then npm_build "$src"; fi
        tar --force-local -czf "$WORK/$name.tgz" -C "$src/dist" .
    done
    log "Updating the kit on the server"
    push_kit
    for name in website dashboard; do
        log "Uploading $name ($(du -h "$WORK/$name.tgz" | cut -f1))"
        upload "$WORK/$name.tgz" "$REMOTE_DIR/web/.$name-$TS.tgz"
    done
    remote_run "$TS" "$ROOT_DOMAIN" "$DASHBOARD_DOMAIN" <<'REMOTE'
TS="$1"; ROOT_DOMAIN="$2"; DASH_DOMAIN="$3"
[ -s .env ] || { echo "ERROR: $R/.env missing — run: deploy.sh env"; exit 1; }
for name in website dashboard; do
    N="web/.$name.new"; rm -rf "$N"; mkdir -p "$N"
    tar -xzf "web/.$name-$TS.tgz" -C "$N" --no-same-owner; rm -f "web/.$name-$TS.tgz"
    [ -f "$N/index.html" ] || { echo "ERROR: $name: index.html missing in upload"; exit 1; }
    find "$N" -type d -exec chmod 755 {} +; find "$N" -type f -exec chmod 644 {} +
    rm -rf "web/$name.prev"
    [ -d "web/$name" ] && mv "web/$name" "web/$name.prev"
    mv "$N" "web/$name"
    chmod 755 "web/$name"
done
"$DC" up -d --no-build web
"$DC" exec -T web nginx -t -q && "$DC" exec -T web nginx -s reload
port="$(getvar WEB_PORT)"; ok=1
for _ in $(seq 1 10); do
    c1="$(code "http://127.0.0.1:$port/" "$ROOT_DOMAIN")"; c2="$(code "http://127.0.0.1:$port/reyting" "$DASH_DOMAIN")"
    [ "$c1" = 200 ] && [ "$c2" = 200 ] && { ok=0; break; }
    sleep 2
done
echo "--- web on 127.0.0.1:$port: Host $ROOT_DOMAIN -> HTTP $c1, Host $DASH_DOMAIN /reyting -> HTTP $c2"
if [ "$ok" != 0 ]; then
    echo "ERROR: web check failed — restoring the previous versions"
    for name in website dashboard; do
        if [ -d "web/$name.prev" ]; then rm -rf "web/$name.failed"; mv "web/$name" "web/$name.failed"; mv "web/$name.prev" "web/$name"; fi
    done
    exit 1
fi
REMOTE
}

# ---- operations -----------------------------------------------------------------
cmd_rollback() {
    remote_run <<'REMOTE'
cur="$(getvar APP_TAG)"
prev="$({ docker image ls tekshirai-app --format '{{.Tag}}' | grep -E '^[0-9]{8}-[0-9]{6}$' || true; } | sort -r | awk -v c="$cur" '$0 < c {print; exit}')"
[ -n "$prev" ] || { echo "ERROR: no tekshirai-app image older than $cur"; exit 1; }
touch monitor/deploying; trap 'rm -f monitor/deploying' EXIT
setvar APP_TAG "$prev"
"$DC" up -d --no-build
if wait_healthy 180; then echo "rolled back: tekshirai-app:$cur -> tekshirai-app:$prev (healthy)"
else echo "ERROR: still unhealthy after rollback"; "$DC" logs --tail 80 app; exit 1; fi
REMOTE
}

cmd_restart() {
    remote_run <<'REMOTE'
touch monitor/deploying; trap 'rm -f monitor/deploying' EXIT
"$DC" up -d --no-build --no-deps --force-recreate app
if wait_healthy 180; then echo "--- app recreated: $(body "http://127.0.0.1:$(getvar APP_PORT)/api/health")"
else echo "ERROR: app unhealthy"; "$DC" logs --tail 80 app; exit 1; fi
REMOTE
}

cmd_status() {
    remote_run <<'REMOTE'
set +e
echo "--- containers (project tekshirai): service state health ports"; "$DC" ps -a --format '{{.Service}}\t{{.State}}\t{{.Health}}\t{{.Ports}}'
echo "--- health";  body "http://127.0.0.1:$(getvar APP_PORT)/api/health"; echo
echo "--- web";     echo "website HTTP $(code "http://127.0.0.1:$(getvar WEB_PORT)/" "$(getvar ROOT_DOMAIN)"), dashboard HTTP $(code "http://127.0.0.1:$(getvar WEB_PORT)/" "$(getvar DASHBOARD_DOMAIN)")"
echo "--- APP_TAG=$(getvar APP_TAG)  images: $(docker image ls tekshirai-app --format '{{.Tag}}' | sort -r | tr '\n' ' ')"
echo "--- container memory"; ids="$("$DC" ps -q 2>/dev/null)"
# shellcheck disable=SC2086
[ -z "$ids" ] || docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}' $ids
echo "--- disk";    df -h "$R" | tail -1; du -sh "$R"/backups "$R"/releases "$R"/shared 2>/dev/null
echo "--- memory";  free -m | sed -n '1,3p'
echo "--- backups"; ls -1t backups/*.dump 2>/dev/null | head -3 || echo "none yet"
echo "--- monitoring (MONITOR_MODE=$(getvar MONITOR_MODE))"; crontab -l 2>/dev/null | grep tekshirai-managed || echo "no tekshirai crontab lines"
cat monitor/last.txt 2>/dev/null || echo "no monitor results yet"
echo "--- auto-restarts (last 5)"; tail -5 monitor/restarts 2>/dev/null | cut -d' ' -f2- || true
REMOTE
}

cmd_logs() {
    local n="${1:-200}" svc="${2:-app}"
    [[ "$n" =~ ^[0-9]+$ ]] || die "logs: N must be a number"
    case "$svc" in db|app|web|monitor|backup) ;; *) die "logs: service must be db|app|web|monitor|backup" ;; esac
    remote_run "$n" "$svc" <<'REMOTE'
"$DC" logs --no-color --tail "$1" "$2"
REMOTE
}

cmd_backup() {
    remote_run <<'REMOTE'
"$R/bin/backup.sh" manual
ls -lh backups/*.dump | awk '{print $5, $9}'
REMOTE
}

# ---- monitoring ------------------------------------------------------------------
cmd_monitoring() {
    local mode=cron
    [ "${1:-}" = "--sidecar" ] && mode=sidecar
    log "Updating the kit on the server"
    push_kit
    remote_run "$mode" <<'REMOTE'
MODE="$1"
[ -s .env ] || { echo "ERROR: $R/.env missing — run: deploy.sh env"; exit 1; }
install_cron() {
    command -v crontab >/dev/null 2>&1 || return 1
    local cur
    cur="$(crontab -l 2>/dev/null | grep -v 'tekshirai-managed' || true)"
    {
        [ -z "$cur" ] || printf '%s\n' "$cur"
        echo "*/5 * * * * $R/bin/monitor.sh >/dev/null 2>&1 # tekshirai-managed"
        echo "17 3 * * * $R/bin/backup.sh daily >> $R/logs/backup.log 2>&1 # tekshirai-managed"
    } | crontab - 2>/dev/null || return 1
    grep -q 'tekshirai-managed' <<< "$(crontab -l 2>/dev/null)"
}
if [ "$MODE" = cron ] && install_cron; then
    setvar MONITOR_MODE cron
    # If the sidecar ran before, stop it (our project only).
    COMPOSE_PROFILES=monitor "$DC" rm -sf monitor backup >/dev/null 2>&1 || true
    echo "--- user crontab installed:"; crontab -l | grep tekshirai-managed
    "$R/bin/monitor.sh"; cat monitor/last.txt
else
    [ "$MODE" = cron ] && echo "WARN: crontab is not allowed for $(id -un) — falling back to the monitor sidecar"
    [ "$(getvar APP_TAG)" != "none" ] || { echo "ERROR: deploy the app first (the sidecar uses its image)"; exit 1; }
    setvar MONITOR_MODE sidecar
    "$DC" up -d --no-build monitor backup
    "$DC" ps monitor backup
    echo "--- sidecar mode: health/alerts every 5 min, daily pg_dump; no auto-restart (no docker socket)"
fi
REMOTE
}

# ---- CI key (prints only; adding it to the server is the admin's / owner's call) ------
cmd_ci_key() {
    local pub="${CI_KEY_PUB:-$HOME/.ssh/tekshirai_ci.pub}"
    [ -f "$pub" ] || die "CI public key not found: $pub
Create it: ssh-keygen -t ed25519 -N '' -C tekshirai-ci-github-actions -f ~/.ssh/tekshirai_ci"
    log "CI public key (the admin adds it to $SSH_USER's authorized_keys, with these options):"
    printf 'no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty %s\n' "$(tr -d '\r' < "$pub" | head -1)"
    log "Host key line for the GitHub secret VPS_KNOWN_HOSTS (compare the fingerprint with the admin):"
    ssh-keyscan -p "$SSH_PORT" -t ed25519 "$SERVER_IP" 2>/dev/null || warn "ssh-keyscan failed"
}

# ---- main --------------------------------------------------------------------------
case "${1:-}" in
    check)      cmd_check ;;
    init)       cmd_init ;;
    env)        cmd_env ;;
    models)     cmd_models ;;
    app)        shift; cmd_app "${1:-}" ;;
    web)        shift; cmd_web "${1:-}" ;;
    all)        shift; cmd_app "${1:-}"; cmd_web ;;
    rollback)   cmd_rollback ;;
    restart)    cmd_restart ;;
    status)     cmd_status ;;
    logs)       shift; cmd_logs "${1:-200}" "${2:-app}" ;;
    backup)     cmd_backup ;;
    monitoring) shift; cmd_monitoring "${1:-}" ;;
    ci-key)     cmd_ci_key ;;
    *) sed -n '2,24p' "$0"; exit 1 ;;
esac
