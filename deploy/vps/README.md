# TekshirAI — airnet.uz VPS ga ko'chirish (deploy kit)

> **Toza server uchun; airnet umumiy serverida ishlatilmaydi.**
> `46.8.194.107` endi boshqa loyihalar bilan umumiy server: unda nginx, ufw, systemd, apt, swap va certbot'ga tegish taqiqlangan, 80/443 portlari adminning Caddy'siga tegishli. U yerga deploy qilish uchun **`deploy/docker/`** ishlatiladi (qarang: [`../docker/README.md`](../docker/README.md)). Bu papka faqat o'zimizga tegishli, toza Ubuntu server uchun saqlab qo'yilgan.

Railway'dagi servislar o'chib ketgan. Bu papka TekshirAI'ni o'zimizning **Ubuntu 22.04 / 24.04** VPS'ga (airnet.uz) ko'chirish uchun kerakli hamma narsani o'z ichiga oladi.

Barcha buyruqlar **Windows'dagi Git Bash**'da, repo ildizidan (`/d/myprojects/termizmilliyhackathon`) ishga tushiriladi. Kompyuterda rsync shart emas: faqat `ssh`, `scp` va `tar` ishlatiladi.

## Natija qanday ko'rinadi

| Manzil | Nima | Qayerda |
|---|---|---|
| `https://tekshirai.uz`, `https://www.tekshirai.uz` | Marketing sayt (statik) | `/var/www/tekshirai/website` |
| `https://app.tekshirai.uz` | FastAPI: API + asosiy ilova + `/admin` + Telegram Mini App | `127.0.0.1:8000` (nginx proxy) |
| `https://dashboard.tekshirai.uz` | Vazirlik dashboardi (statik SPA) | `/var/www/tekshirai/dashboard` |
| `http://<SERVER_IP>/` | DNS tayyor bo'lgunicha ilovani sinash uchun | app bilan bir xil |

Serverda:
- Kod: `/opt/tekshirai/releases/<vaqt>/`, ishlayotgan versiya: `/opt/tekshirai/current` (symlink).
- Sozlamalar: `/opt/tekshirai/shared/.env` (faqat `tekshirai` foydalanuvchisi o'qiy oladi).
- Ilova `tekshirai` tizim foydalanuvchisi nomidan `tekshirai.service` (systemd) orqali ishlaydi.
- **Faqat 1 ta uvicorn worker.** Telegram bot polling shu jarayon ichida ishlaydi. 2 ta worker = 2 ta bot = `Conflict: terminated by other getUpdates`.
- PostgreSQL lokal: `tekshirai` roli va bazasi. Parol serverda tasodifiy yaratiladi va `/root/.tekshirai-db-password` faylida saqlanadi (faqat root o'qiy oladi).
- Har kecha `pg_dump` ishlaydi: nusxalar `/var/backups/tekshirai/` da, 7 kun saqlanadi.

## Fayllar

| Fayl | Vazifasi |
|---|---|
| `config.sh` | **Yagona sozlama fayli**: IP, SSH foydalanuvchi/port/kalit, domenlar, `DEMO_MODE`, Python versiyasi |
| `server-setup.sh` | Serverni bir marta tayyorlaydi: swap, paketlar, ufw, foydalanuvchi, uv+Python 3.11, PostgreSQL, nginx, systemd. Qayta ishga tushirsa ham xavfsiz |
| `nginx-tekshirai.conf` | nginx saytlari (shablon; domenlar `config.sh` dan qo'yiladi) |
| `nginx-snippet-*.conf` | Umumiy nginx bo'laklari: gzip, proxy sarlavhalari, app joylashuvlari |
| `tekshirai.service` | systemd unit (`--workers 1`) |
| `env.production.example` | Barcha env o'zgaruvchilar ro'yxati, izohlar bilan (qiymatsiz) |
| `make-env.sh` | Serverda `/opt/tekshirai/shared/.env` faylini yig'adi |
| `deploy.sh` | `setup`, `env`, `app`, `models`, `website`, `dashboard`, `all`, `rollback`, `status`, `logs`, `monitoring`, `ci-key` |
| `certbot.sh` | Let's Encrypt HTTPS. DNS tayyor bo'lmasa, aniq xabar bilan to'xtaydi |
| `monitor.sh`, `monitor-install.sh`, `tekshirai-monitor.{service,timer}` | Monitoring: har 5 daqiqada tekshiruv, avtomatik restart, Telegram ogohlantirishlari (9-bo'lim) |
| `CI_CD.md` | GitHub Actions: avtomatik tekshirish va deploy, secretlar, rollback |

---

## 0. `config.sh` ni to'ldiring

`deploy/vps/config.sh` allaqachon to'ldirilgan:

```bash
SERVER_IP="${SERVER_IP:-46.8.194.107}"   # airnet.uz VPS (Ubuntu 24.04)
SSH_USER="${SSH_USER:-ubuntu}"           # root emas: skriptlar "sudo -n" ishlatadi
SSH_PORT="${SSH_PORT:-22}"
```

- `ubuntu` foydalanuvchisiga **parolsiz sudo** (NOPASSWD) kerak. Skriptlar hech qachon parol so'ramaydi va parol ishlatmaydi.
- Qiymatlarni muhit o'zgaruvchisi bilan almashtirish mumkin. GitHub Actions shunday qiladi (qarang: `CI_CD.md`).

Domenlar standart holatda `tekshirai.uz`, `www.`, `app.` va `dashboard.` bo'lib turadi.

## 1. SSH kalitni serverga qo'shish

Kalit allaqachon yaratilgan: `~/.ssh/tekshirai_vps` (maxfiy qismi) va `~/.ssh/tekshirai_vps.pub` (ochiq qismi).

Server faqat kalit bilan kirishga ruxsat beradi (parol bilan SSH o'chirilgan).

1. airnet web-konsolida `ubuntu` sifatida kiring.
2. `~/.ssh/tekshirai_vps.pub` faylidagi bitta qatorni `/home/ubuntu/.ssh/authorized_keys` ga qo'shing. Fayl huquqi `600`, papka huquqi `700` bo'lsin.
3. Agar `sudo -n true` parol so'rasa, o'sha konsolda parolsiz sudo yoqing:
   ```bash
   echo 'ubuntu ALL=(ALL) NOPASSWD:ALL' | sudo tee /etc/sudoers.d/90-ubuntu-nopasswd
   sudo chmod 440 /etc/sudoers.d/90-ubuntu-nopasswd && sudo visudo -c
   ```

Tekshirish (parol so'ramasligi kerak):
```bash
ssh -i ~/.ssh/tekshirai_vps -o BatchMode=yes ubuntu@46.8.194.107 'sudo -n true && echo OK; free -m; df -h /'
```

## 2. Eskiz DNS

Eskiz panelida `tekshirai.uz` zonasini oching.

1. **O'chiring:**
   - `www` uchun eski **CNAME** (Railway'ga ko'rsatadi);
   - `@` uchun eski **A** yozuv `45.138.159.4`.
2. **Qo'shing (A yozuvlar):**

| Nomi | Turi | Qiymati |
|---|---|---|
| `@` | A | `SERVER_IP` |
| `www` | A | `SERVER_IP` |
| `app` | A | `SERVER_IP` |
| `dashboard` | A | `SERVER_IP` |

Tarqalishi odatda 5–30 daqiqa oladi (TTL'ga bog'liq). Shu vaqt ichida 3–5-qadamlarni bajarib, ilovani `http://SERVER_IP/` orqali sinab turish mumkin.

## 3. Serverni tayyorlash (bir marta)

```bash
bash deploy/vps/deploy.sh setup
```

Bu buyruq shablonlarni `/tmp/tekshirai-setup` ga yuklaydi, keyin `server-setup.sh` ni root sifatida `bash -s` orqali ishga tushiradi. Birinchi marta 3–6 daqiqa davom etadi. Qayta ishga tushirsa ham xavfsiz: bor narsalarni buzmaydi va DB parolini o'zgartirmaydi.

Agar nginx konfigi certbot'dan keyin qayta yozilishi kerak bo'lsa: `FORCE_NGINX=1 bash deploy/vps/deploy.sh setup`, keyin `bash deploy/vps/certbot.sh`.

## 4. `.env` va bot tokeni

```bash
bash deploy/vps/make-env.sh
```

- `GEMINI_API_KEYS`, `GEMINI_MODEL`, `ADMIN_TELEGRAM_IDS` va limitlar lokal `.env` dan ssh orqali o'tkaziladi. Qiymatlar ekranga chiqmaydi.
- DB URL `/root/.tekshirai-db-password` dan olinadi. `SECRET_KEY`, `ADMIN_PASSWORD` va `ADMIN_SECRET` serverda yaratiladi va qayta ishga tushirilganda saqlanib qoladi.
- **`TELEGRAM_BOT_TOKEN` bo'sh qoladi.** Lokal `.env` da u ataylab bo'sh turadi. Tokenni serverda o'zingiz qo'yasiz:

```bash
ssh -i ~/.ssh/tekshirai_vps ubuntu@46.8.194.107
sudo nano /opt/tekshirai/shared/.env   # TELEGRAM_BOT_TOKEN= dan keyin tokenni qo'ying, Ctrl+O, Enter, Ctrl+X
sudo systemctl restart tekshirai       # (agar ilova allaqachon deploy qilingan bo'lsa)
```

Admin panel (`/admin`) login ma'lumotlarini ko'rish: `sudo grep '^ADMIN_' /opt/tekshirai/shared/.env` (faqat serverda).

Token qo'yilgandan keyin monitoring ogohlantirishlari ham shu bot orqali `ADMIN_TELEGRAM_IDS` dagi adminlarga keladi (9-bo'lim).

> Ogohlantirish: bitta tokenni faqat bitta joy ishlatishi mumkin. Lokal `.env` ga haqiqiy tokenni hech qachon qo'ymang, aks holda lokal server prod botni "o'g'irlab" qo'yadi.

## 5. Deploy

```bash
bash deploy/vps/deploy.sh all          # app + website + dashboard
```

Yoki alohida:
```bash
bash deploy/vps/deploy.sh app          # backend + frontend/dist + admin_panel/dist (dist tayyor holda yuboriladi)
bash deploy/vps/deploy.sh app --build  # avval frontend va admin_panel ni lokal build qiladi
bash deploy/vps/deploy.sh website      # TEKSHIRAI_WEBSITE: npm run build va dist/ ni yuklash
bash deploy/vps/deploy.sh dashboard    # vazirlik dashboardi: npm run build va dist/ ni yuklash
bash deploy/vps/deploy.sh models       # 3D GLB modellarni (~110 MB) qayta yuklash
```

`app` qadamlari:
1. Ishchi daraxtni `tar` qiladi (`.git`, `node_modules`, `.env*`, pptx/pdf, `founders/`, `TEKSHIRAI_WEBSITE/`, `.claude/`, `deploy/`, videolar va hokazolarsiz; ~25 MB).
2. Arxivni `scp` bilan `/opt/tekshirai/releases/<vaqt>` ga yuboradi.
3. Shu reliz uchun alohida `.venv` yaratadi va `uv pip install -r requirements.txt` bajaradi.
4. `current` symlink'ini yangi relizga almashtiradi va servisni restart qiladi.
5. `127.0.0.1:8000/api/health` va `/api/lessons/subjects` (DB bilan) ni tekshiradi. Xato bo'lsa, **avtomatik ravishda oldingi relizga qaytadi**.

GLB modellar har deployda qayta yuklanmaydi. Ular `/opt/tekshirai/shared/lesson-models` da bir marta saqlanadi va har relizga hard-link qilinadi. Birinchi `app` deployida avtomatik yuklanadi.

Sinash (DNS'siz): brauzerda `http://SERVER_IP/` va `http://SERVER_IP/api/health` ni oching.

## 6. HTTPS (certbot)

DNS `SERVER_IP` ga ko'rsatgandan keyin:
```bash
bash deploy/vps/certbot.sh
```

Skript avval 80-port tashqaridan ochiqligini va 4 ta domen ham `SERVER_IP` ga ko'rsatishini tekshiradi. Biror narsa tayyor bo'lmasa, nima qilish kerakligini aytib to'xtaydi. Keyin bitta sertifikat (`tekshirai`) chiqaradi, HTTP'dan HTTPS'ga redirect qo'yadi va avtomatik yangilanish taymerini ko'rsatadi.

## 7. BotFather

Telegram'da @BotFather oching:
1. `/mybots` → botni tanlang → **Bot Settings** → **Configure Mini App** → **Main App URL**: `https://app.tekshirai.uz`.
2. **Bot Settings** → **Menu Button** → URL: `https://app.tekshirai.uz` (tugma nomi, masalan: `Ilovani ochish`).

Bot ichidagi "🚀 Ilovani ochish" tugmasi `.env` dagi `WEBAPP_URL` dan olinadi (`make-env.sh` uni `https://app.tekshirai.uz` qilib yozadi).

## 8. Muammolarni hal qilish

```bash
bash deploy/vps/deploy.sh status       # servis, health, relizlar, sertifikat, disk, xotira, monitoring natijalari
bash deploy/vps/deploy.sh logs 300     # ilova logining oxirgi 300 qatori
bash deploy/vps/deploy.sh rollback     # oldingi relizga qaytish
```

Serverda:
```bash
journalctl -u tekshirai -f                 # ilova logi (jonli)
journalctl -u tekshirai --since "1 hour ago"
systemctl status tekshirai
tail -f /var/log/nginx/error.log
tail -f /var/log/nginx/access.log
nginx -t && systemctl reload nginx
curl -s http://127.0.0.1:8000/api/health
free -m; df -h /; dmesg | grep -i -E 'killed process|oom'
```

| Belgi | Sabab va yechim |
|---|---|
| `502 Bad Gateway` | Ilova ishlamayapti: `systemctl status tekshirai`, `journalctl -u tekshirai -n 100` |
| `504 Gateway Timeout` | Gemini 180 soniyadan ko'p javob bermadi. Kalitlar limitini tekshiring (har bir kalitga kuniga 250 ta) |
| `413 Request Entity Too Large` | Rasm 25 MB dan katta (nginx `client_max_body_size 25m`) |
| `"bot_running": false` | `TELEGRAM_BOT_TOKEN` bo'sh yoki noto'g'ri. `.env` ni tuzatib, `systemctl restart tekshirai` qiling |
| Logda `Conflict: terminated by other getUpdates` | Shu token boshqa joyda ham ishlayapti (lokal `.env`, eski server) |
| 3D darslarda model chiqmaydi | `bash deploy/vps/deploy.sh models` |
| certbot xatosi | DNS hali tarqalmagan, eski `www` CNAME qolgan, yoki airnet panelidagi firewall 80/443 ni yopib qo'ygan |
| Face ID / barmoq izi ishlamaydi | `.env` da `WEBAUTHN_RP_ID=app.tekshirai.uz` va `WEBAUTHN_ORIGIN=https://app.tekshirai.uz` bo'lishi kerak |
| Server sekin / OOM | `free -m`. RAM 2 GB dan kam bo'lsa, 2 GB swap avtomatik qo'shiladi. Workerlar sonini **oshirmang** |

## 9. Monitoring va ogohlantirishlar

`deploy.sh setup` monitoringni o'zi o'rnatadi. Qayta o'rnatish yoki yangilash uchun:
```bash
bash deploy/vps/deploy.sh monitoring
```

`tekshirai-monitor.timer` har 5 daqiqada quyidagilarni tekshiradi:

| Tekshiruv | Xato hisoblanadi |
|---|---|
| Ilova | `127.0.0.1:8000/api/health` yoki `/api/lessons/subjects` javob bermasa |
| Bot | Token qo'yilgan, lekin `bot_running=false` bo'lsa |
| nginx | Servis ishlamasa yoki sayt 5xx/javobsiz bo'lsa |
| Disk | `/` 85% dan ko'p band bo'lsa |
| Xotira | Bo'sh RAM 10% dan kam, swap 80% dan ko'p band, yoki OOM bo'lsa |
| HTTPS | Sertifikat tugashiga 14 kundan kam qolsa (sertifikat olingandan keyin) |
| Zaxira | Oxirgi `pg_dump` 36 soatdan eski bo'lsa |

**Avtomatik restart:**
- Ilova 3 marta ketma-ket (~15 daqiqa) javob bermasa, `systemctl restart tekshirai` qilinadi.
- Restartlar orasida kamida 15 daqiqa bo'ladi, 6 soatda ko'pi bilan 3 marta.
- Har bir restart `/var/lib/tekshirai-monitor/restarts` ga yoziladi.
- Limit tugasa, monitoring restartni to'xtatadi va bitta ogohlantirish yuboradi.

**Telegram ogohlantirishlari:**
- O'zbekcha yuboriladi, faqat holat o'zgarganda: avval `XATO`, keyin `TIKLANDI`. Har 5 daqiqada takrorlanmaydi.
- Xabarlar botning o'zi orqali `ADMIN_TELEGRAM_IDS` ga boradi. Admin avval botga `/start` yozgan bo'lishi kerak.
- Token bo'sh bo'lsa, xabarlar faqat jurnalga yoziladi: `journalctl -u tekshirai-monitor`.

**Boshqa sozlamalar:**
- Oxirgi natijalarni ko'rish: `bash deploy/vps/deploy.sh status`, yoki serverda `cat /var/lib/tekshirai-monitor/last.txt`.
- Chegaralar `/etc/default/tekshirai-monitor` faylida. O'zgartirgandan keyin: `sudo systemctl start tekshirai-monitor`.
- Texnik ishlar paytida (masalan, ilovani to'xtatib `pg_restore` qilish): `sudo touch /var/lib/tekshirai-monitor/pause`. Shunda monitoring restart qilmaydi va ogohlantirish yubormaydi. Tugagach: `sudo rm /var/lib/tekshirai-monitor/pause`.

**Tashqi tekshiruv (egasi qiladi, tavsiya etiladi).** Server butunlay o'chib qolsa, ichki monitoring ham o'chadi va hech narsa yubora olmaydi. Buni faqat tashqi xizmat sezadi.
1. **UptimeRobot** (uptimerobot.com) yoki **Better Stack** (betterstack.com/uptime) da bepul akkaunt oching.
2. HTTP monitor qo'shing:
   - URL: `https://app.tekshirai.uz/api/health` (DNS tayyor bo'lgunicha `http://46.8.194.107/api/health`);
   - tekshirish oralig'i: 5 daqiqa;
   - kalit so'z: `"status":"ok"`.
3. Ogohlantirishni e-mail yoki Telegram'ga ulang.
4. Xohlasangiz, `https://tekshirai.uz` va `https://dashboard.tekshirai.uz` uchun ham monitor qo'shing.

## 10. CI/CD (GitHub Actions)

Har bir PR va `main` ga push'da avtomatik tekshirish ishlaydi, `main` da esa avtomatik deploy ham. Batafsil (secretlar, CI kaliti, rollback): [`CI_CD.md`](CI_CD.md).

## Ma'lumotlar bazasi

Standart holatda baza **bo'sh** boshlanadi: eski foydalanuvchi ma'lumotlari ko'chirilmaydi, bu egasining qarori. Jadvallar va dars seed'i ilova birinchi marta ishga tushganda avtomatik yaratiladi.

Qo'lda zaxira nusxa olish (xavfli o'zgarishdan oldin **albatta**):
```bash
ssh -i ~/.ssh/tekshirai_vps ubuntu@46.8.194.107 \
  'sudo runuser -u postgres -- pg_dump -Fc -f /var/backups/tekshirai/manual-$(date +%Y%m%d-%H%M%S).dump tekshirai'
```

**Ixtiyoriy:** eski `.dump` faylni tiklash (faqat egasi aniq so'rasa):
```bash
scp -i ~/.ssh/tekshirai_vps old.dump ubuntu@46.8.194.107:/tmp/old.dump
ssh -i ~/.ssh/tekshirai_vps ubuntu@46.8.194.107
sudo -i
touch /var/lib/tekshirai-monitor/pause          # monitoring bu vaqtda restart qilmasin
systemctl stop tekshirai
runuser -u postgres -- pg_dump -Fc -f /var/backups/tekshirai/before-restore.dump tekshirai
runuser -u postgres -- pg_restore --clean --if-exists --no-owner --role=tekshirai -d tekshirai /tmp/old.dump
systemctl start tekshirai && rm /tmp/old.dump
rm /var/lib/tekshirai-monitor/pause
```

`pg_restore` versiyasi dump'nikidan past bo'lmasligi kerak. Ubuntu 22.04 da PostgreSQL 14, 24.04 da 16 o'rnatiladi. Railway dump'i yangiroq versiyada olingan bo'lsa, 24.04 ni tanlang.

## Qoidalar

- Har bir deploydan oldin loyiha egasining **aniq ruxsati** kerak (final-guard).
- Faqat **1 ta worker**.
- Maxfiy qiymatlar (`.env`, tokenlar, kalitlar, DB URL) ekranga, chatga yoki git'ga chiqmasin.
- Xavfli o'zgarishdan oldin `pg_dump` qiling.
