# shellcheck shell=bash disable=SC2034  # variables are used by deploy.sh, which sources this
# TekshirAI Docker deploy kit (shared airnet VPS) — the single place to set the server,
# login, ports and domains. No secrets in this file: addresses and names only.
# Every value can be overridden from the environment (GitHub Actions does this).

# ---- Server + our own SSH login (NOT ubuntu; issued by the server admin) -------
SERVER_IP="${SERVER_IP:-46.8.194.107}"
SSH_USER="${SSH_USER:-tekshirai}"                 # our login on the shared server
SSH_PORT="${SSH_PORT:-22}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/tekshirai_vps}"     # publickey auth only, never a password
SSH_HOSTKEY_CHECK="${SSH_HOSTKEY_CHECK:-accept-new}"  # CI: "yes" + pinned known_hosts

# ---- Where TekshirAI lives on the server (house rule: only here) -------------
REMOTE_DIR="/srv/tekshirai"
COMPOSE_PROJECT="tekshirai"   # every compose command uses -p tekshirai (bin/dc)

# ---- Host ports (house rule: above 8000; check `deploy.sh check` first) ------
APP_PORT="${APP_PORT:-8010}"        # FastAPI: API + main SPA + /admin + Mini App
WEB_PORT="${WEB_PORT:-8011}"        # our nginx: marketing website + ministry dashboard
# Admin rule: publish ONLY on 127.0.0.1 (deploy.sh refuses anything else).
BIND_ADDR="127.0.0.1"
# Name of the admin's external Docker network that Caddy is on (airnet: "edge"; empty = not used).
# When set, app/web also join it with the aliases tekshirai-app / tekshirai-web.
CADDY_NETWORK="${CADDY_NETWORK:-edge}"

# ---- Resource limits on the shared box --------------------------------------
# Server: 2 CPU, 3.8 GiB RAM shared with other projects. Our total stays ~1.1 GiB:
# app 768m + db 256m + web 64m (+ 128m each for the optional monitor sidecars).
APP_MEM_LIMIT="${APP_MEM_LIMIT:-768m}"
DB_MEM_LIMIT="${DB_MEM_LIMIT:-256m}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"       # tekshirai-app:<ts> tags (and releases/<ts>) kept
KEEP_BACKUPS="${KEEP_BACKUPS:-7}"     # pg_dump files kept in backups/

# ---- Domains (served through the admin's Caddy) ------------------------------
ROOT_DOMAIN="tekshirai.uz"
WWW_DOMAIN="www.tekshirai.uz"
APP_DOMAIN="app.tekshirai.uz"
DASHBOARD_DOMAIN="dashboard.tekshirai.uz"

# DEMO_MODE=1 keeps one-click demo login (hackathon judges). 0 for real schools.
DEMO_MODE="${DEMO_MODE:-1}"

# ---- Local source folders -------------------------------------------------------
KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$KIT_DIR/../.." && pwd)"
WEBSITE_DIR="${WEBSITE_DIR:-$REPO_DIR/website}"
DASHBOARD_DIR="${DASHBOARD_DIR:-$REPO_DIR/vazirlik-dashboard}"
