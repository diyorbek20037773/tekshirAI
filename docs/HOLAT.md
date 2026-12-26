# TekshirAI — server holati

Oxirgi yangilanish: 2026-12-26.

## Manzillar

| Qism | Manzil | O'z domeni |
|---|---|---|
| Ilova + Telegram bot | https://app.tekshirai.uz | `tekshirai.onrender.com` ham ishlaydi |
| Loyiha haqidagi sayt | https://www.tekshirai.uz | `tekshirai.uz` → www'ga yo'naltiriladi |
| Vazirlik dashboardi | https://tekshirai-dashboard.onrender.com | yo'q (Hobby'da 2 ta bepul domen) |

- Hosting: Render.com.
- Workspace: "Neo's workspace".
- Region: Frankfurt.
- Kod: https://github.com/neofordev7-spec/tekshirai_hakaton (`main` branch).
- Asosiy repo (hakamlar uchun): https://github.com/diyorbek20037773/tekshirAI.

## Tariflar va narx

| Xizmat | Tarif | Oylik narx |
|---|---|---|
| tekshirai (ilova + bot) | Starter (`0.5c-512mb`): 0.5 CPU, 512 MB, uxlamaydi | $7 |
| tekshirai-db (PostgreSQL 16) | `0.1c-256mb` + 5 GB disk | $6 + $1.50 = $7.50 |
| tekshirai-website | static site | $0 |
| tekshirai-dashboard | static site | $0 |
| **Jami** | | **~$14.50/oy** |

Workspace tarifi "Hobby" bo'lib, unga 2 ta bepul domen kiradi (app va www). Narxlarni https://render.com/pricing da tekshiring.

## Qanday yangilanadi

- `main` branch'ga push qilinganda Render o'zi qayta deploy qiladi.
- Xizmatlar `render.yaml` (Blueprint) faylida yozilgan. Tarif yoki xizmatni o'zgartirish uchun shu faylni o'zgartirib push qiling.
- Maxfiy kalitlar Render'da, servisning **Environment** bo'limida turadi:
  - `GEMINI_API_KEYS`
  - `TELEGRAM_BOT_TOKEN`
  - `ADMIN_PASSWORD`
  - `ADMIN_SECRET`

  `WEBAPP_URL` (`https://app.tekshirai.uz`) maxfiy emas, u `render.yaml` da yozilgan.

  Kalitning qiymati o'zgarsa, kuchga kirishi uchun yangi deploy kerak.
- Lokal nusxa: `.env.render`. Bu fayl gitga yuklanmaydi.
- Bot webhook rejimida ishlaydi (`BOT_MODE=webhook`). Bitta bot tokeni faqat bitta joyda ishlashi kerak. Eski VPS qayta yonsa, undagi botni to'xtating.
- Texnik qo'llanma: `deploy/render/README.md`.

## Tekshirilgan (2026-12-26)

- `/api/health` qaytaradi: 200, `bot_running: true`.
- Telegram webhook `tekshirai.onrender.com` ga ulangan, xato yo'q.
- 200 qaytaradi:
  - viktorina (`/api/quiz/subjects`);
  - 3D darslar;
  - admin panel (`/admin/`);
  - demo kirish (bazaga yozish bilan).
- Website va dashboard ochiladi.
- DNS (my.eskiz.uz):
  - `www` → CNAME `tekshirai-website.onrender.com`;
  - `app` → CNAME `tekshirai.onrender.com`;
  - `tekshirai.uz` → A `216.24.57.1`.
- SSL hammasida bor.
- BotFather: Menu Button va Main App → `https://app.tekshirai.uz`.

## Nima qoldi

1. **Tarif o'zgarishini Render'da tasdiqlang.** Blueprint → Syncs bo'limida barcha sync'lar yashil bo'lishi kerak. Pullik tarif uchun workspace'da karta bo'lishi shart.
2. **Xavfsizlik.**
   - Chatga tushib qolgan Render API kaliti va GitHub tokenini bekor qiling.
   - Bot tokenini BotFather'da `/revoke` qilib yangilash tavsiya etiladi.
   - `ADMIN_PASSWORD` ni kuchliroq parolga almashtiring.
3. **Eski airnet VPS (46.8.194.107) hali ham o'chiq.** Kerak bo'lmasa, airnet'da to'lovni to'xtating.
4. **Vazirlik dashboardi.** "Foydalanuvchilar" sahifasi admin tokenisiz ma'lumot ololmaydi.
