#!/usr/bin/env bash
# TekshirAI health monitor. Runs ON THE SERVER as root every 5 minutes
# (tekshirai-monitor.timer -> tekshirai-monitor.service -> /usr/local/sbin/tekshirai-monitor).
# Installed by monitor-install.sh (called from server-setup.sh and `deploy.sh monitoring`).
#
# Checks: app (/api/health + /api/lessons/subjects on 127.0.0.1:8000), Telegram bot,
# nginx, disk, RAM/swap/OOM, HTTPS certificate days left, age of the latest pg_dump.
#
# - After FAILS_BEFORE_RESTART consecutive app failures: `systemctl restart tekshirai`,
#   rate-limited (MIN_RESTART_GAP_MIN between restarts, MAX_RESTARTS per RESTART_WINDOW_MIN),
#   every restart is recorded in $STATE_DIR/restarts.
# - Alerts go to Telegram (Uzbek) on state change only (ok -> xato, xato -> tiklandi).
#   TELEGRAM_BOT_TOKEN and ADMIN_TELEGRAM_IDS are read from the app .env here; the token
#   reaches curl through stdin (--config -), never argv, and is never logged.
#   Empty token = alerts go to the journal only (journalctl -u tekshirai-monitor).
# - Last results: $STATE_DIR/last.txt (shown by `deploy.sh status`).
# - Maintenance (e.g. pg_restore with the app stopped): touch $STATE_DIR/pause
#   -> checks still run and are logged, but no auto-restart and no alerts.

set -uo pipefail
umask 077

# Domains and thresholds (root-owned, written by monitor-install.sh, no secrets)
CONF=/etc/default/tekshirai-monitor
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"

APP_ROOT="${APP_ROOT:-/opt/tekshirai}"
ENV_FILE="${ENV_FILE:-$APP_ROOT/shared/.env}"
STATE_DIR="${STATE_DIR:-/var/lib/tekshirai-monitor}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tekshirai}"
CERT_NAME="${CERT_NAME:-tekshirai}"
ROOT_DOMAIN="${ROOT_DOMAIN:-tekshirai.uz}"
DISK_MAX_PCT="${DISK_MAX_PCT:-85}"
MEM_MIN_AVAIL_PCT="${MEM_MIN_AVAIL_PCT:-10}"
SWAP_MAX_PCT="${SWAP_MAX_PCT:-80}"
CERT_MIN_DAYS="${CERT_MIN_DAYS:-14}"
BACKUP_MAX_HOURS="${BACKUP_MAX_HOURS:-36}"
FAILS_BEFORE_RESTART="${FAILS_BEFORE_RESTART:-3}"
MIN_RESTART_GAP_MIN="${MIN_RESTART_GAP_MIN:-15}"
MAX_RESTARTS="${MAX_RESTARTS:-3}"
RESTART_WINDOW_MIN="${RESTART_WINDOW_MIN:-360}"

install -d -m 700 "$STATE_DIR"
exec 9>"$STATE_DIR/lock"
flock -n 9 || { echo "another monitor run is in progress"; exit 0; }

NOW="$(date +%s)"
HOST="$(hostname)"
PAUSED=0; [ -e "$STATE_DIR/pause" ] && PAUSED=1
RESULTS=()

log() { echo "$*"; }

# Value of KEY in the app .env (last occurrence, CR stripped). Only the key name is in argv.
envval() { [ -r "$ENV_FILE" ] && sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | tr -d '\r' || true; }

tg_send() {  # tg_send <text>
    local text="$1" token ids id code sent=0 failed=0
    log "ALERT: $text"
    if [ "$PAUSED" = 1 ]; then log "telegram: paused ($STATE_DIR/pause), not sent"; return 0; fi
    token="$(envval TELEGRAM_BOT_TOKEN)"
    ids="$(envval ADMIN_TELEGRAM_IDS)"
    if [ -z "$token" ] || [ -z "$ids" ]; then
        log "telegram: TELEGRAM_BOT_TOKEN or ADMIN_TELEGRAM_IDS is empty — alert logged to the journal only"
        return 0
    fi
    for id in ${ids//,/ }; do
        id="${id//[[:space:]]/}"
        [[ "$id" =~ ^-?[0-9]+$ ]] || continue
        # printf is a builtin: the URL with the token goes to curl's stdin, not to argv/ps.
        code="$(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" \
            | curl -sS --max-time 15 -o /dev/null -w '%{http_code}' --config - \
                   --data-urlencode "chat_id=$id" --data-urlencode "text=$text" 2>/dev/null)" || true
        if [ "$code" = "200" ]; then sent=$((sent + 1)); else failed=$((failed + 1)); fi
    done
    unset token
    log "telegram: sent=$sent failed=$failed"
}

# Record a result line for last.txt and the journal.
result() {  # result <check> <ok|fail|skip> <detail>
    RESULTS+=("$(printf '%-8s %-5s %s' "$1" "$2" "$3")")
    log "$1: $2 — $3"
}

# Alert on state change only. transition <check> <ok|fail|skip> <fail text> <ok text>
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
    HEALTH="$(curl -fsS --max-time 5 http://127.0.0.1:8000/api/health 2>/dev/null)" &&
    curl -fsS --max-time 15 -o /dev/null http://127.0.0.1:8000/api/lessons/subjects 2>/dev/null
}

# Restarts within the window (epoch per line); prune older ones.
restart_budget() {
    local f="$STATE_DIR/restarts" cutoff last
    cutoff=$((NOW - RESTART_WINDOW_MIN * 60))
    touch "$f"
    awk -v c="$cutoff" '$1 >= c' "$f" > "$f.tmp" && mv -f "$f.tmp" "$f"
    RESTARTS_IN_WINDOW="$(wc -l < "$f" | tr -d ' ')"
    last="$(tail -1 "$f" | awk '{print $1}')"
    LAST_RESTART="${last:-0}"
}

# ---- 1. app + bot -------------------------------------------------------------
HEALTH=""
COUNT_F="$STATE_DIR/app_fail_count"
count="$(cat "$COUNT_F" 2>/dev/null || echo 0)"
[[ "$count" =~ ^[0-9]+$ ]] || count=0

if [ ! -e "$APP_ROOT/current" ]; then
    result app skip "hali deploy qilinmagan ($APP_ROOT/current yo'q)"
elif app_ok; then
    echo 0 > "$COUNT_F"
    result app ok "/api/health va /api/lessons/subjects javob berdi"
    transition app ok "" "ilova yana ishlayapti (/api/health va /api/lessons/subjects javob beryapti)."
    printf 'ok\n' > "$STATE_DIR/state.restart_limit"
else
    count=$((count + 1))
    echo "$count" > "$COUNT_F"
    svc="$(systemctl is-active tekshirai 2>/dev/null || true)"
    result app fail "javob yo'q, ketma-ket $count/$FAILS_BEFORE_RESTART (systemd: $svc)"
    if [ "$count" -ge "$FAILS_BEFORE_RESTART" ]; then
        restart_budget
        if [ "$PAUSED" = 1 ]; then
            log "app: paused — no auto-restart"
        elif [ "$RESTARTS_IN_WINDOW" -ge "$MAX_RESTARTS" ]; then
            log "app: restart limit reached ($RESTARTS_IN_WINDOW in ${RESTART_WINDOW_MIN} min) — not restarting"
            transition restart_limit fail \
                "ilova hali ham ishlamayapti. Avtomatik qayta ishga tushirish to'xtatildi ($((RESTART_WINDOW_MIN / 60)) soatda $RESTARTS_IN_WINDOW marta urinildi). Serverga kirib tekshiring: journalctl -u tekshirai -n 100" ""
            transition app fail "ilova javob bermayapti." ""
        elif [ $((NOW - LAST_RESTART)) -lt $((MIN_RESTART_GAP_MIN * 60)) ]; then
            log "app: last auto-restart was less than ${MIN_RESTART_GAP_MIN} min ago — waiting"
        else
            log "app: $count consecutive failures — systemctl restart tekshirai"
            echo "$NOW $(date -Is) after $count failures (systemd was: $svc)" >> "$STATE_DIR/restarts"
            systemctl restart tekshirai || true
            echo 0 > "$COUNT_F"
            outcome="60 soniya ichida tiklanmadi. Serverga kirib tekshiring: journalctl -u tekshirai -n 100"
            after="fail"
            for _ in $(seq 1 12); do
                sleep 5
                if app_ok; then outcome="qayta ishga tushgandan keyin javob beryapti"; after="ok"; break; fi
            done
            result restart ok "avtomatik restart bajarildi: $outcome"
            tg_send "TekshirAI ($HOST) | XATO | ilova $count marta ketma-ket javob bermadi (/api/health yoki /api/lessons/subjects). Avtomatik qayta ishga tushirildi: $outcome."
            # This message already reports both the outage and the restart result:
            # store the state directly so transition() doesn't send a second alert.
            printf '%s\n' "$after" > "$STATE_DIR/state.app"
        fi
    fi
fi

# Bot: only meaningful when a token is set (empty token = owner hasn't added it yet).
if [ -n "$HEALTH" ]; then
    if [ -z "$(envval TELEGRAM_BOT_TOKEN)" ]; then
        result bot skip "TELEGRAM_BOT_TOKEN bo'sh (egasi serverda qo'yadi)"
    elif [[ "$HEALTH" == *'"bot_running":true'* ]]; then
        result bot ok "bot_running=true"
        transition bot ok "" "Telegram bot yana ishlayapti."
    else
        result bot fail "bot_running=false, token qo'yilgan"
        transition bot fail "Telegram bot ishlamayapti (bot_running=false), garchi token qo'yilgan bo'lsa ham. Tokenni tekshiring va: sudo systemctl restart tekshirai" ""
    fi
fi

# ---- 2. nginx ---------------------------------------------------------------
ng_state="$(systemctl is-active nginx 2>/dev/null || true)"
ng_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 -H "Host: $ROOT_DOMAIN" http://127.0.0.1/ 2>/dev/null || true)"
if [ "$ng_state" = "active" ] && [[ "$ng_code" =~ ^[23] ]]; then
    result nginx ok "active, Host $ROOT_DOMAIN -> HTTP $ng_code"
    transition nginx ok "" "nginx yana ishlayapti."
else
    result nginx fail "systemd: ${ng_state:-?}, Host $ROOT_DOMAIN -> HTTP ${ng_code:-000}"
    transition nginx fail "nginx ishlamayapti (systemd: ${ng_state:-?}, HTTP ${ng_code:-000}). Tekshiring: sudo nginx -t && sudo systemctl restart nginx" ""
fi

# ---- 3. disk ----------------------------------------------------------------
disk_pct="$(df -P / | awk 'NR == 2 {gsub("%", "", $5); print $5}')"
disk_free="$(df -Ph / | awk 'NR == 2 {print $4}')"
if [ "${disk_pct:-0}" -gt "$DISK_MAX_PCT" ]; then
    result disk fail "/ ${disk_pct}% band (chegara ${DISK_MAX_PCT}%), bo'sh: $disk_free"
    transition disk fail "disk to'lib qolmoqda: / ${disk_pct}% band (chegara ${DISK_MAX_PCT}%), bo'sh joy: $disk_free. Eski relizlar, loglar va zaxiralarni tekshiring." ""
else
    result disk ok "/ ${disk_pct}% band, bo'sh: $disk_free"
    transition disk ok "" "disk me'yorda: / ${disk_pct}% band."
fi

# ---- 4. memory: RAM, swap, OOM kills since the last run --------------------
read -r mem_total mem_avail swap_total swap_free < <(awk '
    /^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2} /^SwapTotal:/ {st=$2} /^SwapFree:/ {sf=$2}
    END {print t+0, a+0, st+0, sf+0}' /proc/meminfo)
avail_pct=$(( mem_total > 0 ? mem_avail * 100 / mem_total : 100 ))
swap_pct=$(( swap_total > 0 ? (swap_total - swap_free) * 100 / swap_total : 0 ))
oom="$(journalctl -k --since "6 min ago" --no-pager -q 2>/dev/null | grep -ciE 'out of memory|oom-kill' || true)"
mem_detail="RAM bo'sh ${avail_pct}% ($((mem_avail / 1024)) MB / $((mem_total / 1024)) MB), swap band ${swap_pct}% ($(( (swap_total - swap_free) / 1024 )) MB / $((swap_total / 1024)) MB)"
if [ "$avail_pct" -lt "$MEM_MIN_AVAIL_PCT" ] || [ "$swap_pct" -gt "$SWAP_MAX_PCT" ] || [ "${oom:-0}" -gt 0 ]; then
    result memory fail "$mem_detail, OOM: ${oom:-0}"
    transition memory fail "xotira yetmayapti: $mem_detail, so'nggi 5 daqiqada OOM: ${oom:-0}. Tekshiring: free -m; journalctl -k | grep -i oom" ""
else
    result memory ok "$mem_detail"
    transition memory ok "" "xotira me'yorda: $mem_detail."
fi

# ---- 5. HTTPS certificate -------------------------------------------------------
cert="/etc/letsencrypt/live/$CERT_NAME/cert.pem"
if [ -f "$cert" ]; then
    end="$(openssl x509 -enddate -noout -in "$cert" 2>/dev/null | cut -d= -f2)"
    end_s="$(date -d "$end" +%s 2>/dev/null || echo 0)"
    days=$(( (end_s - NOW) / 86400 ))
    if [ "$days" -lt "$CERT_MIN_DAYS" ]; then
        result cert fail "$days kun qoldi ($end)"
        transition cert fail "HTTPS sertifikati $days kundan keyin tugaydi. Tekshiring: sudo certbot renew --dry-run; systemctl list-timers | grep certbot" ""
    else
        result cert ok "$days kun qoldi"
        transition cert ok "" "HTTPS sertifikati yangilandi: $days kun qoldi."
    fi
else
    result cert skip "sertifikat hali yo'q (certbot.sh ishga tushirilmagan)"
fi

# ---- 6. DB backup age -----------------------------------------------------------
if [ -d "$BACKUP_DIR" ]; then
    newest="$(find "$BACKUP_DIR" -maxdepth 1 -name '*.dump' -size +0 -printf '%T@ %f\n' 2>/dev/null | sort -nr | head -1)"
    if [ -n "$newest" ]; then
        age_h=$(( (NOW - ${newest%%.*}) / 3600 ))
        if [ "$age_h" -gt "$BACKUP_MAX_HOURS" ]; then
            result backup fail "oxirgi zaxira ${age_h} soat oldin (${newest#* })"
            transition backup fail "ma'lumotlar bazasi zaxirasi eskirgan: oxirgisi ${age_h} soat oldin (chegara ${BACKUP_MAX_HOURS} soat). Tekshiring: sudo /etc/cron.daily/tekshirai-pgdump" ""
        else
            result backup ok "oxirgi zaxira ${age_h} soat oldin (${newest#* })"
            transition backup ok "" "ma'lumotlar bazasi zaxirasi yangilandi (${age_h} soat oldin)."
        fi
    else
        dir_age_h=$(( (NOW - $(stat -c %Y "$BACKUP_DIR")) / 3600 ))
        if [ "$dir_age_h" -gt "$BACKUP_MAX_HOURS" ]; then
            result backup fail "zaxira yo'q (papka ${dir_age_h} soat oldin yaratilgan)"
            transition backup fail "ma'lumotlar bazasi zaxirasi umuman yo'q ($BACKUP_DIR). Tekshiring: sudo /etc/cron.daily/tekshirai-pgdump" ""
        else
            result backup skip "birinchi tungi zaxira hali olinmagan"
        fi
    fi
else
    result backup skip "$BACKUP_DIR yo'q (server-setup.sh ishga tushirilmagan)"
fi

# ---- last.txt (for deploy.sh status) ----------------------------------------------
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
