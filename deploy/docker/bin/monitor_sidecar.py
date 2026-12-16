"""TekshirAI fallback monitor (compose profile "monitor").

Only used when our login may not use crontab (MONITOR_MODE=sidecar in compose.vars).
Runs inside the app image, every 5 minutes:
  app     /api/health + /api/lessons/subjects (http://app:8000)
  bot     bot_running=true when TELEGRAM_BOT_TOKEN is set
  web     website + dashboard via Host header (http://web:8080)
  disk    filesystem holding /srv/tekshirai (via the /state mount)
  backup  newest tekshirai-*.dump in /backups (written by the "backup" service)
Alerts (Uzbek) go to ADMIN_TELEGRAM_IDS on state change only. The token comes from the
container env (env_file: .env), never argv, and is never logged.

No auto-restart here: that would need the Docker socket (= root on the host). Crashes
are still restarted by Docker (restart: unless-stopped).
"""

import json
import os
import shutil
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

APP = os.environ.get("MON_APP_URL", "http://app:8000")
WEB = os.environ.get("MON_WEB_URL", "http://web:8080")
ROOT_DOMAIN = os.environ.get("MON_ROOT_DOMAIN", "tekshirai.uz")
DASH_DOMAIN = os.environ.get("MON_DASHBOARD_DOMAIN", "dashboard.tekshirai.uz")
STATE = Path(os.environ.get("MON_STATE_DIR", "/state"))
BACKUPS = Path(os.environ.get("MON_BACKUP_DIR", "/backups"))
INTERVAL = int(os.environ.get("MON_INTERVAL_SEC", "300"))
DISK_MAX_PCT = int(os.environ.get("DISK_MAX_PCT", "85"))
BACKUP_MAX_HOURS = int(os.environ.get("BACKUP_MAX_HOURS", "36"))
HOST = os.environ.get("MON_HOSTNAME") or socket.gethostname()


def http(url, host=None, timeout=15):
    """Return (status, body) — status 0 when there is no answer."""
    req = urllib.request.Request(url, headers={"Host": host} if host else {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(4096).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception:
        return 0, ""


def tg_send(text):
    print("ALERT:", text, flush=True)
    if (STATE / "pause").exists():
        print("telegram: paused, not sent", flush=True)
        return
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    ids = [i.strip() for i in os.environ.get("ADMIN_TELEGRAM_IDS", "").split(",") if i.strip()]
    if not token or not ids:
        print("telegram: token or ADMIN_TELEGRAM_IDS empty, alert logged only", flush=True)
        return
    sent = failed = 0
    for chat_id in ids:
        data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode()
        try:
            with urllib.request.urlopen(
                f"https://api.telegram.org/bot{token}/sendMessage", data=data, timeout=15
            ) as r:
                sent += r.status == 200
        except Exception:
            failed += 1
    print(f"telegram: sent={sent} failed={failed}", flush=True)


def transition(check, new, fail_text, ok_text):
    f = STATE / f"state.{check}"
    old = f.read_text().strip() if f.exists() else ""
    if new == old:
        return
    f.write_text(new + "\n")
    if new == "fail":
        tg_send(f"TekshirAI ({HOST}) | XATO | {fail_text}")
    elif new == "ok" and old == "fail":
        tg_send(f"TekshirAI ({HOST}) | TIKLANDI | {ok_text}")


def run_once():
    results = []

    def result(check, status, detail):
        results.append(f"{check:<8} {status:<5} {detail}")
        print(f"{check}: {status} - {detail}", flush=True)

    code, body = http(f"{APP}/api/health", timeout=5)
    subj, _ = http(f"{APP}/api/lessons/subjects")
    if code == 200 and subj == 200:
        result("app", "ok", "/api/health va /api/lessons/subjects javob berdi")
        transition("app", "ok", "", "ilova yana ishlayapti.")
        try:
            running = json.loads(body).get("bot_running")
        except ValueError:
            running = None
        if not os.environ.get("TELEGRAM_BOT_TOKEN", "").strip():
            result("bot", "skip", "TELEGRAM_BOT_TOKEN bo'sh (egasi serverda qo'yadi)")
        elif running:
            result("bot", "ok", "bot_running=true")
            transition("bot", "ok", "", "Telegram bot yana ishlayapti.")
        else:
            result("bot", "fail", "bot_running=false, token qo'yilgan")
            transition("bot", "fail", "Telegram bot ishlamayapti (bot_running=false). Tokenni tekshiring.", "")
    else:
        result("app", "fail", f"/api/health HTTP {code}, /api/lessons/subjects HTTP {subj}")
        transition("app", "fail",
                   f"ilova javob bermayapti (/api/health HTTP {code}, /api/lessons/subjects HTTP {subj}). "
                   "Tekshiring: /srv/tekshirai/bin/dc logs --tail 100 app", "")

    c1, _ = http(f"{WEB}/", ROOT_DOMAIN, timeout=10)
    c2, _ = http(f"{WEB}/", DASH_DOMAIN, timeout=10)
    if 200 <= c1 < 400 and 200 <= c2 < 400:
        result("web", "ok", f"sayt HTTP {c1}, dashboard HTTP {c2}")
        transition("web", "ok", "", "sayt va dashboard yana ochilyapti.")
    else:
        result("web", "fail", f"sayt HTTP {c1}, dashboard HTTP {c2}")
        transition("web", "fail", f"sayt yoki dashboard ochilmayapti (sayt HTTP {c1}, dashboard HTTP {c2}).", "")

    du = shutil.disk_usage(STATE)
    pct = int(du.used * 100 / du.total) if du.total else 0
    free_gb = du.free / 1024 ** 3
    if pct > DISK_MAX_PCT:
        result("disk", "fail", f"{pct}% band, bo'sh: {free_gb:.1f} GB")
        transition("disk", "fail", f"disk to'lib qolmoqda: {pct}% band, bo'sh joy {free_gb:.1f} GB.", "")
    else:
        result("disk", "ok", f"{pct}% band, bo'sh: {free_gb:.1f} GB")
        transition("disk", "ok", "", f"disk me'yorda: {pct}% band.")

    dumps = [p for p in BACKUPS.glob("tekshirai-*.dump") if p.stat().st_size > 0]
    if dumps:
        newest = max(dumps, key=lambda p: p.stat().st_mtime)
        age_h = int((time.time() - newest.stat().st_mtime) / 3600)
        if age_h > BACKUP_MAX_HOURS:
            result("backup", "fail", f"oxirgi zaxira {age_h} soat oldin ({newest.name})")
            transition("backup", "fail", f"ma'lumotlar bazasi zaxirasi eskirgan: {age_h} soat oldin.", "")
        else:
            result("backup", "ok", f"oxirgi zaxira {age_h} soat oldin ({newest.name})")
            transition("backup", "ok", "", f"ma'lumotlar bazasi zaxirasi yangilandi ({age_h} soat oldin).")
    else:
        result("backup", "skip", "hali zaxira yo'q")

    banner = "  [PAUSE]" if (STATE / "pause").exists() else ""
    out = STATE / "last.txt"
    tmp = STATE / "last.txt.tmp"
    tmp.write_text(
        f"TekshirAI monitor (sidecar): {time.strftime('%Y-%m-%d %H:%M:%S %Z')}{banner}\n"
        + "\n".join(results) + "\nauto-restart: sidecar rejimida yo'q (Docker restart siyosati ishlaydi)\n"
    )
    tmp.replace(out)


def main():
    STATE.mkdir(parents=True, exist_ok=True)
    time.sleep(60)  # let app/web finish starting after a deploy
    while True:
        try:
            run_once()
        except Exception as e:  # never die: Docker would restart-loop us
            print("monitor error:", type(e).__name__, e, flush=True)
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
