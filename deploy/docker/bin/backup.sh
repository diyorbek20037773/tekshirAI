#!/usr/bin/env bash
# /srv/tekshirai/bin/backup.sh [label] — pg_dump of the TekshirAI DB into /srv/tekshirai/backups.
# Runs as our own login (user crontab, daily) and from deploy.sh (backup, before each app deploy).
# The dump streams out of the db container over `docker compose exec -T` (local socket,
# no password needed). Keeps the newest $KEEP_BACKUPS (default 7) dumps.
set -euo pipefail
umask 077
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin${PATH:+:$PATH}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
# shellcheck source=/dev/null
if [ -f compose.vars ]; then set -a; . ./compose.vars; set +a; fi
KEEP="${KEEP_BACKUPS:-7}"
LABEL="${1:-daily}"
[[ "$LABEL" =~ ^[a-z0-9-]+$ ]] || { echo "ERROR: bad label"; exit 1; }

mkdir -p backups
TS="$(date +%Y%m%d-%H%M%S)"
OUT="backups/tekshirai-$TS-$LABEL.dump"
PART="backups/.tekshirai-$TS-$LABEL.dump.part"
trap 'rm -f "$PART"' EXIT

if ! "$ROOT/bin/dc" exec -T db pg_isready -q -U tekshirai -d tekshirai; then
    echo "$(date -Is) backup FAILED: db container is not ready"
    exit 1
fi
"$ROOT/bin/dc" exec -T db pg_dump -U tekshirai -d tekshirai -Fc > "$PART"
[ -s "$PART" ] || { echo "$(date -Is) backup FAILED: empty dump"; exit 1; }
mv "$PART" "$OUT"
echo "$(date -Is) backup ok: $OUT ($(du -h "$OUT" | cut -f1))"

# Keep the newest $KEEP dumps (ours only; nothing outside backups/ is touched).
ls -1t backups/tekshirai-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do
    rm -f -- "$old" && echo "pruned $old"
done
