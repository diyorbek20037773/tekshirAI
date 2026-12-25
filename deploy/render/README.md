# TekshirAI — Render'ga joylash (owner uchun qo'llanma)

Bitta **web service** (FastAPI + Telegram bot + ilova + admin panel, Docker) va bitta
**Render Postgres** bazasi. Hammasi repo ildizidagi `render.yaml` (Blueprint) da yozilgan.
Image `deploy/render/Dockerfile` dan quriladi: ikkala frontend Render'ning o'zida build qilinadi.

> Eski VPS kit (`deploy/docker/`) o'zgarmagan, u alohida ishlaydi.

## 0. Avval bilish kerak bo'lganlar

Siz **Free** tarifni tanladingiz (web ham, baza ham). Bu $0, lekin cheklovlari bor:

| Narsa | Free'da nima bo'ladi | Nima qildik |
|---|---|---|
| Web service (0.1 CPU, 512 MB RAM) | 15 daqiqa hech kim kirmasa **uxlaydi**; birinchi so'rovda ~**1 daqiqada** uyg'onadi | Bot **webhook** rejimida (`BOT_MODE=webhook`): Telegram xabari kelishi serverni uyg'otadi |
| Postgres (1 GB) | **30 kundan keyin o'chadi**; yana 14 kun ichida pullik tarifga o'tkazmasangiz, **barcha ma'lumot bilan o'chiriladi**. Backup yo'q | Kalendarga eslatma qo'ying: **yaratilgan kundan +25 kun** |
| Disk | Vaqtinchalik — har uxlash/deploy'da yoziladigan fayllar yo'qoladi | Backend rasmlarni diskka saqlamaydi |
| Soatlar | Workspace'ga oyiga 750 soat; tugasa Free service'lar oy oxirigacha **to'xtatiladi** | Workspace'da boshqa Free web service ochmang |
| Region | Frankfurt | O'zbekistonga eng yaqin; keyin o'zgartirib bo'lmaydi |

**Uxlash nimani anglatadi:** 15 daqiqa jimlikdan keyin birinchi kirgan odam ilovani ~1 daqiqa
kutadi (Render "loading" sahifasini ko'rsatadi). Botga yozilgan birinchi xabarga javob ham
~1 daqiqa kechikishi mumkin. Ba'zan uyg'otgan birinchi xabar yo'qolishi mumkin (Render buni
hujjatlarda kafolatlamaydi) — foydalanuvchi qayta yozsa ishlaydi. Serverni "ping" bilan
majburan uyg'oq tutish tavsiya etilmaydi.

**Pullik tarifga o'tish** (taqdimot/sinov oldidan tavsiya): `render.yaml` da web `plan: 0.5c-512mb`
($7/oy, hech qachon uxlamaydi) va baza `plan: 0.1c-256mb` ($6/oy, muddatsiz, backup bor),
yoki Dashboard → service → **Settings** → **Instance Type**.

**IP manzil haqida:** Render alohida server IP **bermaydi**. Ilovaning manzili
`https://<nom>.onrender.com` bo'ladi (aniq nom Dashboard'da service sahifasining tepasida
ko'rinadi, odatda `https://tekshirai.onrender.com`). Domen ulash uchun:
- `app.tekshirai.uz` (subdomen) → **CNAME** → `<nom>.onrender.com`
- faqat ildiz domen (`tekshirai.uz`) Render'ga yo'naltirilsa → **A** → `216.24.57.1`
  (bu Render'ning umumiy load balancer IP'si, hamma mijozlarniki bitta; unga SSH qilib bo'lmaydi).

## 1. GitHub repo'ni ulash
1. https://dashboard.render.com → GitHub bilan kiring (yoki Account Settings → GitHub → Connect).
2. Render'ga `neofordev7-spec/tekshirai_hakaton` repo'siga ruxsat bering
   (GitHub'da "Only select repositories" → shu repo).

## 2. Blueprint yaratish
1. Dashboard → **New** → **Blueprint**.
2. Ro'yxatdan `tekshirai_hakaton` repo'sini tanlab **Connect** bosing.
3. Blueprint Name: `tekshirai`. Branch: `main`. Blueprint Path bo'sh qoladi (`render.yaml`).
4. Render 2 ta resursni ko'rsatadi: web service `tekshirai` va Postgres `tekshirai-db`.

## 3. Maxfiy qiymatlarni kiritish
Blueprint formasi quyidagilarni so'raydi (ular faqat **birinchi marta** so'raladi).
Qiymatlarni hech kimga chatda yubormang, faqat shu formaga yozing:

| Kalit | Nima yoziladi |
|---|---|
| `GEMINI_API_KEYS` | Gemini kalitlari, vergul bilan: `key1,key2,key3` |
| `TELEGRAM_BOT_TOKEN` | BotFather bergan token (pastdagi ⚠️ ogohlantirishni o'qing) |
| `WEBAPP_URL` | `https://app.tekshirai.uz` (domen hali ulanmagan bo'lsa: vaqtincha `https://tekshirai.onrender.com`) |
| `ADMIN_PASSWORD` | `/admin` ga kirish paroli |
| `ADMIN_SECRET` | `/admin` ga kirish uchun ikkinchi maxfiy so'z |

Avtomatik to'ladi (siz yozmaysiz): `DATABASE_URL` (bazadan), `SECRET_KEY` (tasodifiy),
`APP_ENV=production`, `GEMINI_MODEL`, `WEBAUTHN_*`, `DEMO_MODE=1`.

Ixtiyoriy (keyin **Environment** bo'limida qo'shiladi): `ADMIN_TELEGRAM_IDS`
(vergul bilan Telegram ID'lar), `FREE_DAILY_LIMIT` va boshqa limitlar.

**Deploy Blueprint** tugmasini bosing.

## 4. Birinchi deploy
1. `tekshirai` service → **Logs**. Build 5–10 daqiqa oladi (npm + pip).
2. Muvaffaqiyatli bo'lsa logda `Telegram bot ishga tushdi (webhook mode)` chiqadi. Bot o'zi
   Telegram'ga `https://<nom>.onrender.com/api/telegram/webhook` manzilini ro'yxatdan o'tkazadi
   (Render bergan `RENDER_EXTERNAL_URL` dan). Domen ulangandan keyin ham shu manzil ishlayveradi.
3. Tekshirish: `https://<nom>.onrender.com/api/health` →
   `{"status":"ok","bot_running":true}`. `https://<nom>.onrender.com/` → ilova ochiladi.
4. Baza bo'sh boshlanadi. Jadvallar va darslar ilova ishga tushganda o'zi yaratiladi.

## 5. Domen ulash (Plesk — panel1.eskiz.uz)
`render.yaml` `app.tekshirai.uz` ni service'ga allaqachon qo'shadi.
1. panel1.eskiz.uz → **Websites & Domains** → `tekshirai.uz` → **DNS Settings**.
2. `app` uchun eski **A** va **AAAA** yozuvlarini o'chiring (eski VPS IP `46.8.194.107`).
   CNAME bilan bir nomda boshqa yozuv turolmaydi.
3. **Add Record** → Type `CNAME`, Domain name `app`, Canonical name `<nom>.onrender.com`
   → OK → **Update** (Plesk o'zgarishni faqat shundan keyin qo'llaydi).
4. Render → service → **Settings** → **Custom Domains** → `app.tekshirai.uz` yonida **Verify**.
   Bir necha daqiqadan keyin TLS (https) sertifikat o'zi chiqadi.
5. Agar `WEBAPP_URL` ga onrender manzili yozilgan bo'lsa → **Environment** → uni
   `https://app.tekshirai.uz` ga o'zgartiring → **Save, rebuild, and deploy**.

`tekshirai.uz` (sayt) va `dashboard.tekshirai.uz` bu Blueprint'da **yo'q** — ular eski VPS'da
nginx orqali berilardi. Ularni Render'ga ko'chirish alohida ish (Render Static Site).

## 6. BotFather — Menu Button
1. Telegram → @BotFather → `/mybots` → botni tanlang → **Bot Settings** → **Menu Button**
   → **Configure menu button**.
2. URL: `https://app.tekshirai.uz` (domen ulanmaguncha `https://<nom>.onrender.com`).
3. Tugma nomi: `TekshirAI`.

## ⚠️ Bot faqat BITTA joyda ishlashi kerak
Render'da bot **webhook** rejimida. Boshqa joyda (eski VPS, lokal kompyuter) shu token bilan
backend **polling** rejimida ishga tushsa, u Telegram'dagi webhook'ni **o'chirib yuboradi** va
bot Render'dan "o'g'irlanadi" — Render'dagi bot jim qoladi. Shuning uchun:
- **Eski VPS (46.8.194.107) qayta yonsa**, u yerdagi `.env` da `TELEGRAM_BOT_TOKEN` ni bo'shating
  yoki app konteynerini to'xtating.
- Lokal kompyuterda `.env` dagi `TELEGRAM_BOT_TOKEN` bo'sh tursin (yoki boshqa test bot tokeni).
- Agar bot shunday "o'g'irlangan" bo'lsa: Render → service → **Manual Deploy** →
  **Restart service** — ishga tushganda webhook qayta o'rnatiladi.

## Kundalik ishlar
- **Yangi versiya:** `main` branch'ga push → Render o'zi deploy qiladi.
- **Qo'lda deploy:** service → **Manual Deploy** → **Deploy latest commit**.
- **Orqaga qaytish:** service → **Events/Deploys** → eski muvaffaqiyatli deploy → **Rollback**.
  Rollback auto-deploy'ni o'chiradi; tuzatgandan keyin **Settings** da qayta yoqing.
- **Env o'zgartirish:** service → **Environment** → o'zgartiring → **Save, rebuild, and deploy**.
- **Loglar:** service → **Logs**.

## Cheklovlar
- Disk vaqtinchalik (ephemeral): konteynerga yozilgan fayllar har deploy/restart'da yo'qoladi.
  Backend hozir rasmlarni diskka saqlamaydi, shuning uchun bu muammo emas.
- 512 MB RAM, 0.1 CPU. Lokal sinovda ilova ~130 MB RAM ishlatdi. Sekinlik yoki `out of memory`
  bo'lsa — pullik tarif (`0.5c-512mb` yoki `1c-2g`).
- Baza tashqaridan yopiq (`ipAllowList: []`). Eski ma'lumotni `pg_restore` qilish uchun
  vaqtincha `tekshirai-db` → **Info** → **Networking** bo'limida o'z IP'ingizni (`x.x.x.x/32`)
  qo'shing, External Database URL bilan ulaning, keyin IP'ni olib tashlang.
- Free Postgres 30 kundan keyin o'chadi, backup yo'q. Muhim ma'lumot yig'ilsa — 25-kungacha
  `tekshirai-db` → **Settings** → pullik tarifga o'tkazing.

## Hujjatlar
- Blueprint: https://render.com/docs/blueprint-spec
- Free cheklovlari: https://render.com/docs/free
- Narxlar: https://render.com/pricing
- Custom domen: https://render.com/docs/custom-domains, https://render.com/docs/configure-other-dns
- Health check: https://render.com/docs/health-checks
- Rollback: https://render.com/docs/rollbacks
- Render env o'zgaruvchilari (`RENDER_EXTERNAL_URL`): https://render.com/docs/environment-variables
