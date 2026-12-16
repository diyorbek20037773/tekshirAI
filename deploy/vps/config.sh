# shellcheck shell=bash disable=SC2034  # variables are used by the scripts that source this
# TekshirAI VPS deploy kit — the single place to set the server and domains.
# Sourced by deploy.sh, make-env.sh and certbot.sh (local, Git Bash on Windows).
# No secrets in this file: it only holds addresses and names.

# ---- Server (airnet.uz VPS) -------------------------------------------------
# Every value can be overridden from the environment (GitHub Actions does this:
# SERVER_IP/SSH_USER from secrets, SSH_KEY = the CI key, SSH_HOSTKEY_CHECK=yes).
SERVER_IP="${SERVER_IP:-46.8.194.107}"          # airnet.uz VPS (Ubuntu 24.04)
SSH_USER="${SSH_USER:-ubuntu}"                  # non-root: scripts use "sudo -n" (NOPASSWD sudo required)
SSH_PORT="${SSH_PORT:-22}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/tekshirai_vps}"  # owner's key (publickey auth only)
SSH_HOSTKEY_CHECK="${SSH_HOSTKEY_CHECK:-accept-new}"  # CI: "yes" + a pinned known_hosts
CI_KEY_PUB="${CI_KEY_PUB:-$HOME/.ssh/tekshirai_ci.pub}" # GitHub Actions key (deploy.sh ci-key)

# ---- Domains ---------------------------------------------------------------
ROOT_DOMAIN="tekshirai.uz"               # marketing website
WWW_DOMAIN="www.tekshirai.uz"            # marketing website (alias)
APP_DOMAIN="app.tekshirai.uz"            # FastAPI: API + main SPA + /admin + Telegram Mini App
DASHBOARD_DOMAIN="dashboard.tekshirai.uz" # ministry dashboard (static SPA)

# Let's Encrypt account e-mail (expiry notices). Empty = register without e-mail.
CERTBOT_EMAIL=""

# ---- App settings written into the server .env by make-env.sh --------------
# DEMO_MODE=1 keeps one-click demo login (needed for the hackathon judges).
# Set to 0 when real schools start using the app.
DEMO_MODE="1"

# ---- Python on the server --------------------------------------------------
# requirements.txt pins numpy 1.26.3 / pydantic-core 2.14 / asyncpg 0.29, which
# have no wheels for 3.13+. 3.11 is what Railway ran (runtime.txt). uv installs it.
PYTHON_VERSION="3.11"

# ---- Local source folders (Git Bash paths) ---------------------------------
KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$KIT_DIR/../.." && pwd)"
WEBSITE_DIR="${WEBSITE_DIR:-$REPO_DIR/TEKSHIRAI_WEBSITE}"
DASHBOARD_DIR="${DASHBOARD_DIR:-/d/myprojects/tekshir_AI_xalq_talimi}"

# ---- Remote layout (keep in sync with server-setup.sh / tekshirai.service) --
APP_ROOT="/opt/tekshirai"
WEB_ROOT="/var/www/tekshirai"     # website/ and dashboard/ live here
KEEP_RELEASES="5"
