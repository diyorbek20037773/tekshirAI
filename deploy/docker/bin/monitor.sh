#!/usr/bin/env bash
# /srv/tekshirai/bin/monitor.sh — TekshirAI health monitor for the shared Docker server.
# Runs as OUR login from the user crontab every 5 minutes (no root, no systemd).
# Installed by `deploy/docker/deploy.sh monitoring`. Same logic as deploy/vps/monitor.sh,
# adapted to containers:
#
#   app     /api/health + /api/lessons/subjects on 127.0.0.1:$APP_PORT
#   bot     bot_running=true (only when TELEGRAM_BOT_TOKEN is set)
#   compose db/app/web containers running and not unhealthy (`bin/dc ps`)
#   web     website + dashboard answer on 127.0.0.1:$WEB_PORT (Host header)
#   disk    filesystem of /srv/tekshirai over DISK_MAX_PCT
#   memory  our containers OOM-killed, or host MemAvailable under MEM_MIN_AVAIL_PCT
#   backup  newest backups/tekshirai-*.dump older than BACKUP_MAX_HOURS
#
# - After FAILS_BEFORE_RESTART consecutive app failures: restart OUR app container only
#   (bin/dc restart app), at most MAX_RESTARTS per RESTART_WINDOW_MIN and never closer
#   than MIN_RESTART_GAP_MIN. Every restart is logged in monitor/restarts.
# - Alerts (Uzbek) go to Telegram on state change only (XATO / TIKLANDI). Token and
#   ADMIN_TELEGRAM_IDS are read from /srv/tekshirai/.env; the token reaches curl (or
#   python3) through stdin, never argv, and is never logged.
# - Results: monitor/last.txt (deploy.sh status). Log: logs/monitor.log (trimmed).
# - Maintenance: touch /srv/tekshirai/monitor/pause -> checks still run, no restart/alerts.

set -uo pipefail
umask 077
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin${PATH:+:$PATH}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1
# shellcheck source=/dev/null
if [ -f compose.vars ]; then set -a; . ./compose.vars; set +a; fi
# Optional thresholds override (no secrets): monitor.conf
# shellcheck disable=SC1091
[ -f monitor.conf ] && . ./monitor.conf

DC="$ROOT/bin/dc"
ENV_FILE="$ROOT/.env"
STATE_DIR="$ROOT/monitor"
BACKUP_DIR="$ROOT/backups"
LOG_FILE="$ROOT/logs/monitor.log"
APP_PORT="${APP_PORT:-8010}"
WEB_PORT="${WEB_PORT:-8011}"
ROOT_DOMAIN="${ROOT_DOMAIN:-tekshirai.uz}"
DASHBOARD_DOMAIN="${DASHBOARD_DOMAIN:-dashboard.tekshirai.uz}"
DISK_MAX_PCT="${DISK_MAX_PCT:-85}"
MEM_MIN_AVAIL_PCT="${MEM_MIN_AVAIL_PCT:-5}"
BACKUP_MAX_HOURS="${BACKUP_MAX_HOURS:-36}"
FAILS_BEFORE_RESTART="${FAILS_BEFORE_RESTART:-3}"
MIN_RESTART_GAP_MIN="${MIN_RESTART_GAP_MIN:-15}"
MAX_RESTARTS="${MAX_RESTARTS:-3}"
RESTART_WINDOW_MIN="${RESTART_WINDOW_MIN:-360}"

mkdir -p "$STATE_DIR" "$ROOT/logs"
# Everything below goes to the log file; keep it from growing without bound.
if [ -f "$LOG_FILE" ] && [ "$(wc -l < "$LOG_FILE")" -gt 20000 ]; then
    tail -n 10000 "$LOG_FILE" > "$LOG_FILE.tmp" && mv -f "$LOG_FILE.tmp" "$LOG_FILE"
fi
exec >>"$LOG_FILE" 2>&1
echo "=== $(date -Is)"

exec 9>"$STATE_DIR/lock"
flock -n 9 || { echo "another monitor run is in progress"; exit 0; }

NOW="$(date +%s)"
HOST="$(hostname)"
PAUSED=0; [ -e "$STATE_DIR/pause" ] && PAUSED=1
# deploy.sh app/rollback/restart drop this marker while they swap containers.
[ -n "$(find "$STATE_DIR/deploying" -mmin -30 2>/dev/null)" ] && PAUSED=1
RESULTS=()

log() { echo "$*"; }

# Value of KEY in .env (last occurrence, CR stripped). Only the key name is in argv.
envval() { [ -r "$ENV_FILE" ] && sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | tr -d '\r' || true; }

# HTTP GET -> prints the status code ("000" on no answer). http_code <url> [host header]
http_code() {
    local url="$1" host="${2:-}"
    if command -v curl >/dev/null 2>&1; then
        if [ -n "$host" ]; then
            curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "Host: $host" "$url" 2>/dev/null || echo 000
        else
            curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$url" 2>/dev/null || echo 000
        fi
    else
        python3 - "$url" "$host" <<'PY' 2>/dev/null || echo 000
import sys, urllib.request, urllib.error
url, host = sys.argv[1], sys.argv[2]
req = urllib.request.Request(url, headers={"Host": host} if host else {})
try:
    print(urllib.request.urlopen(req, timeout=15).status)
except urllib.error.HTTPError as e:
    print(e.code)
except Exception:
    print("000")
PY
    fi
}

http_body() {  # http_body <url>
    if command -v curl >/dev/null 2>&1; then
        curl -fsS --max-time 5 "$1" 2>/dev/null
    else
        python3 -c 'import sys,urllib.request; print(urllib.request.urlopen(sys.argv[1], timeout=5).read().decode())' "$1" 2>/dev/null
    fi
}

tg_send() {  # tg_send <text>
    local text="$1" token ids id code sent=0 failed=0
    log "ALERT: $text"
    if [ "$PAUSED" = 1 ]; then log "telegram: paused ($STATE_DIR/pause), not sent"; return 0; fi
    token="$(envval TELEGRAM_BOT_TOKEN)"
    ids="$(envval ADMIN_TELEGRAM_IDS)"
    if [ -z "$token" ] || [ -z "$ids" ]; then
        log "telegram: TELEGRAM_BOT_TOKEN or ADMIN_TELEGRAM_IDS is empty — alert logged only"
        return 0
    fi
    for id in ${ids//,/ }; do
        id="${id//[[:space:]]/}"
        [[ "$id" =~ ^-?[0-9]+$ ]] || continue
        if command -v curl >/dev/null 2>&1; then
            # printf is a builtin: the URL with the token goes to curl's stdin, not argv/ps.
            code="$(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" \
                | curl -sS --max-time 15 -o /dev/null -w '%{http_code}' --config - \
                       --data-urlencode "chat_id=$id" --data-urlencode "text=$text" 2>/dev/null)" || true
        else
            code="$(printf '%s\n' "$token" | python3 -c '
import sys, urllib.request, urllib.parse
token = sys.stdin.readline().strip()
data = urllib.parse.urlencode({"chat_id": sys.argv[1], "text": sys.argv[2]}).encode()
try:
    print(urllib.request.urlopen("https://api.telegram.org/bot%s/sendMessage" % token, data=data, timeout=15).status)
except Exception:
    print("000")' "$id" "$text" 2>/dev/null)" || true
        fi
        if [ "$code" = "200" ]; then sent=$((sent + 1)); else failed=$((failed + 1)); fi
    done
    unset token
    log "telegram: sent=$sent failed=$failed"
}

result() {  # result <check> <ok|fail|skip> <detail>
    RESULTS+=("$(printf '%-8s %-5s %s' "$1" "$2" "$3")")
    log "$1: $2 — $3"
}

# Alert on state change only. transition <check> <ok|fail> <fail text> <ok text>
transition() {
    local check="$1" new="$2" fail_text="$3" ok_text="$4" f old=""
    f="$STATE_DIR/state.$check"
    [ -f "$f" ] && old="$(cat "$f")"
    [ "$new" = "$old" ] && return 0
    printf '%s\n' "$new" > "$f"
    if [ "$new" = "fail" ]; then
        tg_send "TekshirAI ($HOST) | XATO | $fail_text"
    elif [ "$new" = "ok" ] && [ "$old" = "fail" ]; then
        tg_send "TekshirAI ($HOST) | TIKLANDI | $ok_text"
    fi
}

app_ok() {
    HEALTH="$(http_body "http://127.0.0.1:$APP_PORT/api/health")" &&
    [ "$(http_code "http://127.0.0.1:$APP_PORT/api/lessons/subjects")" = "200" ]
}

restart_budget() {
    local f="$STATE_DIR/restarts" cutoff last
    cutoff=$((NOW - RESTART_WINDOW_MIN * 60))
    touch "$f"
    awk -v c="$cutoff" '$1 >= c' "$f" > "$f.tmp" && mv -f "$f.tmp" "$f"
    RESTARTS_IN_WINDOW="$(wc -l < "$f" | tr -d ' ')"
    last="$(tail -1 "$f" | awk '{print $1}')"
    LAST_RESTART="${last:-0}"
}

# State of our compose services: "<service> <state> <health>" lines.
PS_LINES="$("$DC" ps -a --format '{{.Service}} {{.State}} {{.Health}}' 2>/dev/null || true)"
svc_state() { awk -v s="$1" '$1 == s {print $2; exit}' <<< "$PS_LINES"; }

# ---- 1. app + bot -------------------------------------------------------------
HEALTH=""
COUNT_F="$STATE_DIR/app_fail_count"
count="$(cat "$COUNT_F" 2>/dev/null || echo 0)"
[[ "$count" =~ ^[0-9]+$ ]] || count=0

if [ -z "${APP_TAG:-}" ] || [ "${APP_TAG:-}" = "none" ]; then
    result app skip "hali deploy qilinmagan (compose.vars da APP_TAG yo'q)"
elif app_ok; then
    echo 0 > "$COUNT_F"
    result app ok "/api/health va /api/lessons/subjects javob berdi (tekshirai-app:$APP_TAG)"
    transition app ok "" "ilova yana ishlayapti (/api/health va /api/lessons/subjects javob beryapti)."
    printf 'ok\n' > "$STATE_DIR/state.restart_limit"
else
    count=$((count + 1))
    echo "$count" > "$COUNT_F"
    st="$(svc_state app)"
    result app fail "javob yo'q, ketma-ket $count/$FAILS_BEFORE_RESTART (konteyner: ${st:-mavjud emas})"
    if [ "$count" -ge "$FAILS_BEFORE_RESTART" ]; then
        restart_budget
        if [ "$PAUSED" = 1 ]; then
            log "app: paused — no auto-restart"
        elif [ "$RESTARTS_IN_WINDOW" -ge "$MAX_RESTARTS" ]; then
            log "app: restart limit reached ($RESTARTS_IN_WINDOW in ${RESTART_WINDOW_MIN} min) — not restarting"
            transition restart_limit fail \
                "ilova hali ham ishlamayapti. Avtomatik qayta ishga tushirish to'xtatildi ($((RESTART_WINDOW_MIN / 60)) soatda $RESTARTS_IN_WINDOW marta urinildi). Tekshiring: /srv/tekshirai/bin/dc logs --tail 100 app" ""
            transition app fail "ilova javob bermayapti." ""
        elif [ $((NOW - LAST_RESTART)) -lt $((MIN_RESTART_GAP_MIN * 60)) ]; then
            log "app: last auto-restart was less than ${MIN_RESTART_GAP_MIN} min ago — waiting"
        else
            log "app: $count consecutive failures — restarting our app container"
            echo "$NOW $(date -Is) after $count failures (container was: ${st:-missing})" >> "$STATE_DIR/restarts"
            if [ -n "$st" ]; then "$DC" restart app || true; else "$DC" up -d --no-build app || true; fi
            echo 0 > "$COUNT_F"
            outcome="2 daqiqa ichida tiklanmadi. Tekshiring: /srv/tekshirai/bin/dc logs --tail 100 app"
            after="fail"
            for _ in $(seq 1 24); do
                sleep 5
                if app_ok; then outcome="qayta ishga tushgandan keyin javob beryapti"; after="ok"; break; fi
            done
            result restart ok "avtomatik restart bajarildi: $outcome"
            tg_send "TekshirAI ($HOST) | XATO | ilova $count marta ketma-ket javob bermadi (/api/health yoki /api/lessons/subjects). app konteyneri qayta ishga tushirildi: $outcome."
            printf '%s\n' "$after" > "$STATE_DIR/state.app"
        fi
    fi
fi

if [ -n "$HEALTH" ]; then
    if [ -z "$(envval TELEGRAM_BOT_TOKEN)" ]; then
        result bot skip "TELEGRAM_BOT_TOKEN bo'sh (egasi serverda qo'yadi)"
    elif [[ "$HEALTH" == *'"bot_running":true'* ]]; then
        result bot ok "bot_running=true"
        transition bot ok "" "Telegram bot yana ishlayapti."
    else
        result bot fail "bot_running=false, token qo'yilgan"
        transition bot fail "Telegram bot ishlamayapti (bot_running=false), garchi token qo'yilgan bo'lsa ham. Tokenni tekshiring, keyin: /srv/tekshirai/bin/dc up -d --no-deps --force-recreate app" ""
    fi
fi

# ---- 2. compose services -----------------------------------------------------
# Re-read: section 1 may have just restarted the app.
PS_LINES="$("$DC" ps -a --format '{{.Service}} {{.State}} {{.Health}}' 2>/dev/null || true)"
if [ -z "$PS_LINES" ]; then
    result compose skip "konteynerlar hali yaratilmagan"
else
    bad=""
    for s in db app web; do
        line="$(awk -v s="$s" '$1 == s' <<< "$PS_LINES" | head -1)"
        [ -n "$line" ] || continue   # not created yet (e.g. web before the first web deploy)
        read -r _ state health <<< "$line"
        if [ "$state" != "running" ] || [ "${health:-}" = "unhealthy" ]; then
            bad="$bad $s=$state${health:+/$health}"
        fi
    done
    if [ -n "$bad" ]; then
        result compose fail "muammo:$bad"
        transition compose fail "konteyner(lar) ishlamayapti:$bad. Tekshiring: /srv/tekshirai/bin/dc ps -a" ""
    else
        result compose ok "$(awk '{printf "%s=%s%s ", $1, $2, ($3 != "" ? "/" $3 : "")}' <<< "$PS_LINES")"
        transition compose ok "" "barcha konteynerlar yana ishlayapti."
    fi
fi

# ---- 3. web (website + dashboard) -------------------------------------------
if [ -n "$(svc_state web)" ]; then
    c1="$(http_code "http://127.0.0.1:$WEB_PORT/" "$ROOT_DOMAIN")"
    c2="$(http_code "http://127.0.0.1:$WEB_PORT/" "$DASHBOARD_DOMAIN")"
    if [[ "$c1" =~ ^[23] ]] && [[ "$c2" =~ ^[23] ]]; then
        result web ok "sayt HTTP $c1, dashboard HTTP $c2"
        transition web ok "" "sayt va dashboard yana ochilyapti."
    else
        result web fail "sayt HTTP $c1, dashboard HTTP $c2"
        transition web fail "sayt yoki dashboard ochilmayapti (sayt HTTP $c1, dashboard HTTP $c2). Tekshiring: /srv/tekshirai/bin/dc logs --tail 100 web" ""
    fi
else
    result web skip "web konteyneri hali yo'q (deploy.sh web)"
fi

# ---- 4. disk --------------------------------------------------------------------
disk_pct="$(df -P "$ROOT" | awk 'NR == 2 {gsub("%", "", $5); print $5}')"
disk_free="$(df -Ph "$ROOT" | awk 'NR == 2 {print $4}')"
if [ "${disk_pct:-0}" -gt "$DISK_MAX_PCT" ]; then
    result disk fail "${disk_pct}% band (chegara ${DISK_MAX_PCT}%), bo'sh: $disk_free"
    transition disk fail "disk to'lib qolmoqda: ${disk_pct}% band (chegara ${DISK_MAX_PCT}%), bo'sh joy: $disk_free. Server umumiy: avval o'zimizning eski image/zaxiralarni tekshiring (deploy.sh status), keyin adminga xabar bering." ""
else
    result disk ok "${disk_pct}% band, bo'sh: $disk_free"
    transition disk ok "" "disk me'yorda: ${disk_pct}% band."
fi

# ---- 5. memory: our containers OOM-killed, host RAM -------------------------
oom=""
ids="$("$DC" ps -aq 2>/dev/null || true)"
if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    oom="$(docker inspect -f '{{.Name}} {{.State.OOMKilled}}' $ids 2>/dev/null | awk '$2 == "true" {sub("^/", "", $1); printf "%s ", $1}')"
fi
read -r mem_total mem_avail < <(awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2} END {print t+0, a+0}' /proc/meminfo)
avail_pct=$(( mem_total > 0 ? mem_avail * 100 / mem_total : 100 ))
mem_detail="server RAM bo'sh ${avail_pct}% ($((mem_avail / 1024)) MB / $((mem_total / 1024)) MB)"
if [ -n "$oom" ] || [ "$avail_pct" -lt "$MEM_MIN_AVAIL_PCT" ]; then
    result memory fail "$mem_detail${oom:+, OOM: $oom}"
    oom_text=""
    [ -z "$oom" ] || oom_text=". Xotira tugab o'chirilgan konteyner(lar): $oom"
    transition memory fail "xotira yetmayapti: $mem_detail$oom_text. Server umumiy: limitlarni (compose.vars) tekshiring va adminga xabar bering." ""
else
    result memory ok "$mem_detail"
    transition memory ok "" "xotira me'yorda: $mem_detail."
fi

# ---- 6. DB backup age -----------------------------------------------------------
newest="$(find "$BACKUP_DIR" -maxdepth 1 -name 'tekshirai-*.dump' -size +0 -printf '%T@ %f\n' 2>/dev/null | sort -nr | head -1)"
if [ -n "$newest" ]; then
    age_h=$(( (NOW - ${newest%%.*}) / 3600 ))
    if [ "$age_h" -gt "$BACKUP_MAX_HOURS" ]; then
        result backup fail "oxirgi zaxira ${age_h} soat oldin (${newest#* })"
        transition backup fail "ma'lumotlar bazasi zaxirasi eskirgan: oxirgisi ${age_h} soat oldin (chegara ${BACKUP_MAX_HOURS} soat). Tekshiring: /srv/tekshirai/bin/backup.sh manual; crontab -l" ""
    else
        result backup ok "oxirgi zaxira ${age_h} soat oldin (${newest#* })"
        transition backup ok "" "ma'lumotlar bazasi zaxirasi yangilandi (${age_h} soat oldin)."
    fi
elif [ -n "$(svc_state db)" ]; then
    dir_age_h=$(( (NOW - $(stat -c %Y "$BACKUP_DIR" 2>/dev/null || echo "$NOW")) / 3600 ))
    if [ "$dir_age_h" -gt "$BACKUP_MAX_HOURS" ]; then
        result backup fail "zaxira yo'q"
        transition backup fail "ma'lumotlar bazasi zaxirasi umuman yo'q ($BACKUP_DIR). Tekshiring: /srv/tekshirai/bin/backup.sh manual" ""
    else
        result backup skip "birinchi tungi zaxira hali olinmagan"
    fi
else
    result backup skip "db konteyneri hali yo'q"
fi

# ---- last.txt (for deploy.sh status) ------------------------------------------
restart_budget
{
    banner=""
    [ "$PAUSED" = 1 ] && banner="  [PAUSE: alertlar va auto-restart to'xtatilgan, $STATE_DIR/pause]"
    echo "TekshirAI monitor: $(date '+%Y-%m-%d %H:%M:%S %Z')$banner"
    printf '%s\n' "${RESULTS[@]}"
    echo "auto-restart: so'nggi $((RESTART_WINDOW_MIN / 60)) soatda $RESTARTS_IN_WINDOW marta"
} > "$STATE_DIR/last.txt.tmp"
chmod 644 "$STATE_DIR/last.txt.tmp"
mv -f "$STATE_DIR/last.txt.tmp" "$STATE_DIR/last.txt"
exit 0
