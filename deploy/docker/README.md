# TekshirAI — umumiy airnet serverida Docker Compose bilan deploy

Server `46.8.194.107` **umumiy**: unda boshqa loyihalar ham ishlaydi. Server adminining qoidalari:

- TekshirAI faqat **`/srv/tekshirai`** papkasida va faqat **`tekshirai`** compose loyihasi sifatida ishlaydi.
- Portlar **faqat `127.0.0.1` da** ochiladi va **8000 dan yuqori** bo'ladi. Bizda: ilova `8010`, sayt+dashboard `8011`.
- 80/443 portlari va HTTPS adminning **Caddy**'siga tegishli. Domenlarni Caddy'ga admin ulaydi.
- O'zimizning login: **`tekshirai`** (`docker` guruhida, sudo yo'q).
- **Taqiqlangan:** reboot, `docker system prune` (va filtrsiz har qanday prune), firewall/SSH/Caddy sozlamalarini o'zgartirish, paket o'rnatish, `/srv/tekshirai` dan tashqaridagi papkalar va boshqa loyihalarning konteynerlariga tegish.

Eski `deploy/vps/` to'plami (nginx, ufw, systemd, apt, certbot) **bu serverda ishlatilmaydi**. U faqat toza, o'zimizga tegishli server uchun.

Barcha buyruqlar **Git Bash**'da, repo ildizidan (`/d/myprojects/termizmilliyhackathon`) ishga tushiriladi. rsync kerak emas: faqat `ssh`, `scp` va `tar`.

## Tuzilish

| Servis | Image | Vazifasi | Host porti |
|---|---|---|---|
| `db` | `postgres:16-alpine` | Ma'lumotlar bazasi (volume `tekshirai_pgdata`) | yo'q (faqat ichki tarmoq) |
| `app` | `tekshirai-app:<vaqt>` | FastAPI + Telegram bot + asosiy ilova + `/admin` | `127.0.0.1:8010` |
| `web` | `nginx:alpine` | `tekshirai.uz`, `www` (sayt) va `dashboard.tekshirai.uz` (vazirlik dashboardi) | `127.0.0.1:8011` |

- **Faqat 1 ta uvicorn worker.** Telegram bot shu jarayon ichida polling qiladi. 2 ta worker = 2 ta bot = `Conflict: terminated by other getUpdates`.
- Xotira limitlari: app 768 MB, db 256 MB, web 64 MB. Jami ~1.1 GB, chunki server RAM'i boshqa loyihalar bilan umumiy.
- Loglar `json-file` drayverida aylanadi: har servisga 10 MB × 3 fayl.
- `web` saytni `Host` sarlavhasiga qarab tanlaydi: `dashboard.*` bo'lsa dashboard, aks holda sayt. Agar Caddy `Host` ni o'zgartirsa, `X-Forwarded-Host` bo'yicha tanlaydi.

Serverdagi papkalar (`/srv/tekshirai`):

| Yo'l | Nima |
|---|---|
| `docker-compose.yml`, `docker-compose.caddy.yml` | Compose fayllari |
| `compose.vars` | Maxfiy bo'lmagan sozlamalar: `APP_TAG`, portlar, xotira limitlari |
| `.env` | **Maxfiy** (chmod 600): bot tokeni, Gemini kalitlari, DB paroli, `ADMIN_*` |
| `bin/dc` | `docker compose -p tekshirai` ning qisqa yo'li. **Serverda compose faqat shu orqali chaqiriladi** |
| `bin/backup.sh`, `bin/monitor.sh` | Zaxira va monitoring |
| `releases/<vaqt>/` | Har bir reliz manba kodi, `tekshirai-app:<vaqt>` image shundan build qilinadi |
| `shared/lesson-models/` | 3D GLB modellar (git'da yo'q), ilovaga faqat o'qish uchun ulanadi |
| `web/website`, `web/dashboard` | Sayt va dashboard build'lari |
| `backups/` | `pg_dump` fayllari (oxirgi 7 tasi saqlanadi) |
| `monitor/`, `logs/` | Monitoring holati (`monitor/last.txt`) va loglari |

## Fayllar (`deploy/docker/`)

| Fayl | Vazifasi |
|---|---|
| `config.sh` | **Yagona sozlama fayli**: IP, login (`tekshirai`), SSH kaliti, portlar, xotira limitlari, domenlar, `DEMO_MODE` |
| `deploy.sh` | Barcha buyruqlar (pastda) |
| `docker-compose.yml` | `db`, `app`, `web` (+ zaxira rejimdagi `monitor`/`backup` sidecar'lar, `monitor` profili) |
| `docker-compose.caddy.yml` | Ixtiyoriy: Caddy tarmog'iga qo'shilish (`CADDY_NETWORK` berilganda) |
| `Dockerfile` | Python 3.11-slim, `requirements.txt`, `backend/`, `scripts/`, tayyor `frontend/dist` va `admin_panel/dist` |
| `nginx-web.conf` | `web` konteyneri sozlamasi: sayt + dashboard, kesh qoidalari, SPA fallback |
| `.env.example` | Server `.env` dagi kalitlar ro'yxati (qiymatsiz) |
| `bin/` | Serverga o'rnatiladigan `dc`, `backup.sh`, `monitor.sh`, `monitor_sidecar.py` |
| `CI_CD.md` | GitHub Actions orqali avtomatik deploy |

## Buyruqlar

```bash
bash deploy/docker/deploy.sh check              # faqat o'qish: login, docker, portlar, disk, RAM, crontab
bash deploy/docker/deploy.sh init               # /srv/tekshirai papkalari + compose/Dockerfile/nginx/bin
bash deploy/docker/deploy.sh env                # server .env ni yig'adi (qiymatlar ekranga chiqmaydi)
bash deploy/docker/deploy.sh models             # 3D GLB modellarni yuklaydi (~112 MB, bir marta)
bash deploy/docker/deploy.sh app [--build]      # yangi image, ishga tushirish, health check, xato bo'lsa orqaga qaytish
bash deploy/docker/deploy.sh web [--no-build]   # sayt + dashboard: lokal build, yuklash, almashtirish
bash deploy/docker/deploy.sh all [--build]      # app + web
bash deploy/docker/deploy.sh rollback           # oldingi image'ga qaytish
bash deploy/docker/deploy.sh restart            # app konteynerini qayta yaratish (.env o'zgargandan keyin)
bash deploy/docker/deploy.sh status             # konteynerlar, health, image'lar, disk, RAM, monitoring, zaxiralar
bash deploy/docker/deploy.sh logs [N] [servis]  # oxirgi N qator log (standart: 200, app)
bash deploy/docker/deploy.sh backup             # hozir pg_dump qilish
bash deploy/docker/deploy.sh monitoring         # crontab: har 5 daqiqada monitoring + har kuni zaxira
bash deploy/docker/deploy.sh ci-key             # CI kalitini va host-kalit qatorini chiqaradi (serverni o'zgartirmaydi)
```

**Birinchi marta:** `check` → `init` → `env` → `models` → `all` → `monitoring`.

### `app` qanday ishlaydi
1. Faqat kerakli fayllarni `tar` qiladi: `requirements.txt`, `backend/`, `scripts/`, `frontend/dist`, `admin_panel/dist` (GLB'larsiz, `.env` siz). Ichida `.env`, `.db` yoki dump bo'lsa, to'xtaydi.
2. Serverda `releases/<vaqt>/` ga ochadi va `Dockerfile` ni qo'shadi.
3. Ishlayotgan baza bo'lsa, avval `pg_dump` oladi (`backups/tekshirai-<vaqt>-predeploy.dump`).
4. `tekshirai-app:<vaqt>` image'ni build qiladi. Bu vaqtda eski konteyner ishlashda davom etadi.
5. `docker compose up -d` bilan yangi konteynerga o'tadi (~10–20 soniya uzilish).
6. `127.0.0.1:8010/api/health` va `/api/lessons/subjects` ni tekshiradi. 3 daqiqada javob bo'lmasa, **avtomatik oldingi image'ga qaytadi**.
7. Oxirgi 3 ta `tekshirai-app` image saqlanadi, eskilari o'chiriladi (faqat bizning image'lar).

`--build` — avval `frontend` va `admin_panel` ni lokal build qiladi. `src` papkasi `dist` dan yangiroq bo'lsa, skript ogohlantiradi.

## Bot tokeni (faqat egasi, serverda)

Token chatga, git'ga yoki lokal `.env` ga yozilmaydi.

```bash
ssh -i ~/.ssh/tekshirai_vps tekshirai@46.8.194.107
nano /srv/tekshirai/.env                 # TELEGRAM_BOT_TOKEN= dan keyin tokenni qo'ying. Ctrl+O, Enter, Ctrl+X
/srv/tekshirai/bin/dc up -d --no-deps --force-recreate app
curl -s http://127.0.0.1:8010/api/health  # "bot_running":true bo'lishi kerak
```

Shu yerda `ADMIN_TELEGRAM_IDS=` ga o'z Telegram ID'ingizni yozing (vergul bilan bir nechta). Monitoring ogohlantirishlari shu ID'larga boradi. Avval botga `/start` yozing.

Admin panel (`/admin`) login ma'lumotlari: `grep '^ADMIN_' /srv/tekshirai/.env` (faqat serverda).

> Ogohlantirish: bitta tokenni faqat bitta joy ishlatishi mumkin. Railway yoki lokal kompyuterda shu token bilan bot ishlayotgan bo'lsa, o'chiring.

`.env` qoidasi: `KALIT=qiymat`, qo'shtirnoqsiz, `=` atrofida bo'sh joysiz. Qiymatlarda `$` belgisi bo'lmasin, chunki docker compose uni o'zgartirib yuboradi.

## Monitoring

`deploy.sh monitoring` `tekshirai` foydalanuvchisining **o'z crontab**'iga 2 qator qo'shadi (`# tekshirai-managed` belgisi bilan; boshqa qatorlarga tegmaydi):
- har 5 daqiqada `bin/monitor.sh`;
- har kuni soat 03:17 da `bin/backup.sh daily`.

| Tekshiruv | Xato hisoblanadi |
|---|---|
| Ilova | `127.0.0.1:8010/api/health` yoki `/api/lessons/subjects` javob bermasa |
| Bot | Token qo'yilgan, lekin `bot_running=false` bo'lsa |
| Konteynerlar | `db`/`app`/`web` ishlamasa yoki `unhealthy` bo'lsa |
| Sayt | `127.0.0.1:8011` sayt yoki dashboard uchun 2xx/3xx bermasa |
| Disk | `/srv/tekshirai` turgan disk 85% dan ko'p band bo'lsa |
| Xotira | Bizning konteyner OOM bilan o'ldirilsa yoki serverda bo'sh RAM 5% dan kam bo'lsa |
| Zaxira | Oxirgi `pg_dump` 36 soatdan eski bo'lsa |

- **Avtomatik restart** faqat bizning `app` konteynerimiz uchun (`bin/dc restart app`). Bu 3 marta ketma-ket xatodan keyin bo'ladi. Restartlar orasida kamida 15 daqiqa bo'ladi, 6 soatda ko'pi bilan 3 marta.
- **Telegram xabarlari** o'zbekcha va faqat holat o'zgarganda yuboriladi (`XATO` / `TIKLANDI`). Token `.env` dan o'qiladi va stdin orqali uzatiladi.
- Natijalar: `cat /srv/tekshirai/monitor/last.txt`, log: `/srv/tekshirai/logs/monitor.log`.
- Texnik ishlar paytida: `touch /srv/tekshirai/monitor/pause`. Shunda restart ham, xabar ham bo'lmaydi. Tugagach: `rm /srv/tekshirai/monitor/pause`.
- Chegaralarni o'zgartirish: `/srv/tekshirai/monitor.conf` (masalan `DISK_MAX_PCT=90`).
- Agar crontab taqiqlangan bo'lsa: `deploy.sh monitoring --sidecar`. Bunda kichik `monitor` va `backup` konteynerlari ishlaydi. Ular tekshiradi, xabar yuboradi va har kuni zaxira oladi, lekin avtomatik restart qilmaydi (Docker socket bermaymiz).
- **Tashqi tekshiruv (tavsiya):** UptimeRobot yoki Better Stack'da `https://app.tekshirai.uz/api/health` uchun 5 daqiqalik monitor qo'ying (kalit so'z: `"status":"ok"`). Server butunlay o'chsa, ichki monitoring buni xabar qila olmaydi.

## Zaxira va tiklash

```bash
bash deploy/docker/deploy.sh backup                    # hozir zaxira
ssh -i ~/.ssh/tekshirai_vps tekshirai@46.8.194.107 'ls -lh /srv/tekshirai/backups'
```

Tiklash (faqat egasi aniq so'rasa, avval yangi zaxira oling):
```bash
cd /srv/tekshirai
touch monitor/pause
bin/backup.sh before-restore
bin/dc stop app
bin/dc exec -T db pg_restore --clean --if-exists --no-owner -U tekshirai -d tekshirai < backups/<fayl>.dump
bin/dc start app
rm monitor/pause
```

## Muammolar

| Belgi | Sabab va yechim |
|---|---|
| `502` (Caddy) | `app`/`web` ishlamayapti yoki Caddy bizga yeta olmayapti: `deploy.sh status`, `deploy.sh logs 100` |
| `504` | Gemini javobi Caddy timeout'idan uzoq. Admin `read_timeout 180s` qo'yganini tekshiring |
| `413` | Rasm 25 MB dan katta (Caddy `request_body max_size 25MB`) |
| `"bot_running": false` | Token bo'sh yoki noto'g'ri: `.env` ni tuzating, keyin `deploy.sh restart` |
| `Conflict: terminated by other getUpdates` | Shu token boshqa joyda ham ishlayapti (Railway, lokal) |
| 3D darslarda model chiqmaydi | `deploy.sh models` |
| Konteyner OOM | `deploy.sh status` (xotira). `config.sh` da `APP_MEM_LIMIT` ni oshirishdan oldin admin bilan kelishing. Workerlar sonini **oshirmang** |
| Disk to'lmoqda | `docker system df` faqat ko'rish uchun. **Global prune taqiqlangan.** Faqat o'zimizning eski image'lar (`docker image rm tekshirai-app:<eski>`) va zaxiralar o'chiriladi |

---

## Server admini uchun xabar (tayyor matn)

> Assalomu alaykum! TekshirAI uchun login va `/srv/tekshirai` uchun rahmat. Hammasi sizning qoidalaringiz bo'yicha joylandi: `/srv/tekshirai`, compose loyiha nomi `tekshirai`, portlar faqat `127.0.0.1` da, prune/reboot/firewall o'zgarishlari yo'q.
>
> **Portlar:**
> - `127.0.0.1:8010` — ilova (FastAPI + Telegram Mini App): `app.tekshirai.uz`
> - `127.0.0.1:8011` — sayt va dashboard (bizning nginx, `Host` bo'yicha ajratadi): `tekshirai.uz`, `www.tekshirai.uz`, `dashboard.tekshirai.uz`
>
> Xotira limitlari: app 768 MB, db 256 MB, web 64 MB. Crontab'da 2 ta qator bor: har 5 daqiqada monitoring va har kuni soat 03:17 da `pg_dump`.
>
> **Hozirgi holat (2026-12-16, ulangan):** B variant. `compose.vars` da `CADDY_NETWORK=edge` (`config.sh` dagi standart qiymat ham shu). Sayt fayli: `/srv/edge/sites/tekshirai.caddy`, uning nusxasi repoda `deploy/docker/caddy/tekshirai.caddy`. Faylni o'zgartirgandan keyin: `docker exec <caddy> caddy validate ...`, so'ng `caddy reload ...`. Sertifikatlar Let's Encrypt'dan, Caddy ularni o'zi yangilaydi.
>
> **Caddy haqida.** Caddy konteynerda ishlagani uchun, uning ichidan `127.0.0.1:8010` hostga emas, konteynerning o'ziga qaraydi. Shuning uchun quyidagi variantlardan birini tanlashingizni so'raymiz:
>
> **A) Caddy'ni bizning tarmoqqa ulash (tavsiya, bizning tomonda o'zgarish yo'q):**
> ```
> docker network connect tekshirai_default <caddy-konteyner-nomi>
> ```
> Doimiy bo'lishi uchun Caddy'ning compose faylida ham yozish mumkin: `networks: { tekshirai_default: { external: true } }`. Bizning tarmoqda noyob nomlar bor: `tekshirai-app:8000` va `tekshirai-web:8080`.
>
> **B) Biz Caddy tarmog'iga qo'shilamiz:** tarmoq nomini ayting. Biz `CADDY_NETWORK=<nom>` qo'yamiz, va `tekshirai-app` / `tekshirai-web` aliaslari shu tarmoqda paydo bo'ladi. Upstream'lar A variantdagi bilan bir xil.
>
> **C) Caddy host tarmog'ida ishlasa** (`network_mode: host` yoki systemd): upstream'lar `127.0.0.1:8010` va `127.0.0.1:8011`.
>
> **Caddyfile qismi (A/B variant):**
> ```
> tekshirai.uz, www.tekshirai.uz, dashboard.tekshirai.uz {
>     reverse_proxy tekshirai-web:8080
> }
>
> app.tekshirai.uz {
>     request_body {
>         max_size 25MB
>     }
>     # Gemini tekshiruvi 20-60 s, ko'p sahifali tekshiruv undan uzoq davom etadi
>     reverse_proxy tekshirai-app:8000 {
>         transport http {
>             read_timeout 180s
>             write_timeout 180s
>         }
>     }
>     # Ixtiyoriy, lekin tavsiya etiladi: PWA eski build'da qolib ketmasligi uchun
>     @hashed path /assets/* /admin/assets/*
>     header @hashed Cache-Control "public, max-age=31536000, immutable"
>     # Qolgan hamma narsa (SPA sahifalari -> index.html, sw.js, manifest): keshlanmasin
>     @entry not path /assets/* /admin/assets/* /api/* /lesson-models/* /mediapipe/* /lab-voice/* /lab-hands/* /avatars/*
>     header @entry Cache-Control "no-cache, no-store, must-revalidate"
> }
> ```
> C variantda `tekshirai-web:8080` o'rniga `127.0.0.1:8011`, `tekshirai-app:8000` o'rniga esa `127.0.0.1:8010` yoziladi. `Host` sarlavhasi Caddy'da standart holatda o'zgarmay o'tadi. Bizning nginx shunga tayanadi, shuning uchun `header_up Host` qo'ymang.
>
> **DNS:** `tekshirai.uz`, `www`, `app`, `dashboard` A yozuvlarini `46.8.194.107` ga loyiha egasi Eskiz'da yo'naltiradi.
>
> **Ixtiyoriy (GitHub Actions avtomatik deploy uchun):** `tekshirai` foydalanuvchisining `authorized_keys` fayliga alohida CI kalitini qo'shish (`no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty` bilan). Kalitni egasi alohida yuboradi. Bu kalit `docker` guruhi orqali amalda root darajasidagi huquqqa ega, shuning uchun qaror sizniki.
>
> Rahmat!
