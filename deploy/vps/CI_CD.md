# TekshirAI — CI/CD (GitHub Actions → airnet.uz VPS)

Bu hujjat GitHub Actions orqali avtomatik tekshirish va serverga avtomatik deploy qilishni tushuntiradi. Fayllar lokal tayyorlangan, lekin **hali commit/push qilinmagan va GitHub secretlar qo'yilmagan**. Buni loyiha egasi qiladi.

## Qaysi repoda nima bor

| Repo | Fayl | Nima qiladi |
|---|---|---|
| TekshirAI asosiy repo | `.github/workflows/ci.yml` | Har bir PR va `main` ga push'da: `python -m compileall backend`, backend import tekshiruvi (DB va botsiz), `frontend` build, `admin_panel` lint + build |
| TekshirAI asosiy repo | `.github/workflows/deploy.yml` | `main` da CI muvaffaqiyatli o'tgandan keyin: `bash deploy/vps/deploy.sh app --build` (yangi reliz, health check, xato bo'lsa avtomatik oldingi relizga qaytadi) |
| Marketing sayt (`TEKSHIRAI_WEBSITE`) | `.github/workflows/deploy.yml` | PR: faqat build. `main` ga push: build, `dist/` ni serverga yuklash, `/var/www/tekshirai/website` ni atomik almashtirish |
| Vazirlik dashboardi (`tekshir_AI_xalq_talimi`) | `.github/workflows/deploy.yml` | Xuddi shunday, `/var/www/tekshirai/dashboard` ga |

Ikkita deploy hech qachon bir vaqtda ishlamaydi (`concurrency`): yangisi navbatda kutadi.

3D dars modellari (GLB, ~110 MB) git'da yo'q. Ular serverda `/opt/tekshirai/shared/lesson-models` da bir marta saqlanadi va har relizga hard-link qilinadi. CI ularni yuklamaydi. Modellar o'zgarsa, kompyuterdan: `bash deploy/vps/deploy.sh models`.

## 1. Birinchi marta (bir martalik ishlar)

Tartib bilan:

1. Server tayyor bo'lishi kerak: `deploy.sh setup`, `make-env.sh`, `deploy.sh models` va kamida bitta qo'lda `deploy.sh all` bajarilgan bo'lsin.
2. **CI kaliti.** Faqat GitHub Actions uchun alohida kalit: `~/.ssh/tekshirai_ci` (maxfiy) va `~/.ssh/tekshirai_ci.pub` (ochiq). U allaqachon yaratilgan. Serverga qo'shish:
   ```bash
   bash deploy/vps/deploy.sh ci-key
   ```
   - Kalit `ubuntu` foydalanuvchisining `authorized_keys` fayliga `no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty` cheklovlari bilan yoziladi.
   - Buyruq oxirida `VPS_KNOWN_HOSTS` uchun server host-kaliti qatorini chiqaradi.
3. **`.github/` va `deploy/vps/` ni commit qilib, push qiling.** `deploy.yml` asosiy repoda `deploy/vps/deploy.sh` ni ishlatadi, shuning uchun `deploy/` ham repoda bo'lishi shart.
4. Har uchala repoga quyidagi secretlarni qo'shing.

## 2. GitHub secretlar (har uchala repoda bir xil nomlar)

GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**.

| Nomi | Qiymati | Qayerdan olinadi |
|---|---|---|
| `VPS_HOST` | Server IP manzili | airnet.uz paneli (hozir `46.8.194.107`) |
| `VPS_USER` | SSH foydalanuvchi | `ubuntu` |
| `VPS_SSH_KEY` | CI kalitining **maxfiy** qismi (butun fayl, `-----BEGIN OPENSSH PRIVATE KEY-----` dan `-----END ...-----` gacha) | Git Bash: `cat ~/.ssh/tekshirai_ci` |
| `VPS_KNOWN_HOSTS` | Server host-kalitining qatori (`46.8.194.107 ssh-ed25519 AAAA...`) | `bash deploy/vps/deploy.sh ci-key` oxirida chiqadi, yoki `ssh-keyscan -t ed25519 46.8.194.107` |

`gh` CLI bilan ham qo'yish mumkin. Bunda qiymat ekranga chiqmaydi:
```bash
gh secret set VPS_HOST        -R <egasi>/<repo> --body "46.8.194.107"
gh secret set VPS_USER        -R <egasi>/<repo> --body "ubuntu"
gh secret set VPS_SSH_KEY     -R <egasi>/<repo> < ~/.ssh/tekshirai_ci
ssh-keyscan -t ed25519 46.8.194.107 2>/dev/null | gh secret set VPS_KNOWN_HOSTS -R <egasi>/<repo>
```

**Host-kalitni tekshiring.** `ssh-keyscan` natijasi soxta bo'lmasligi uchun barmoq izini solishtiring:
- lokal: `ssh-keyscan -t ed25519 46.8.194.107 2>/dev/null | ssh-keygen -lf -`
- serverda (airnet web-konsol): `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`

Ikkala `SHA256:...` bir xil bo'lishi kerak.

Maxfiy kalitni chatga, issue'ga yoki boshqa joyga yozmang. U faqat GitHub secretda turadi.

## 3. Kundalik ish

- **Asosiy ilova:** `main` ga push qiling. CI o'tsa, deploy o'zi boshlanadi. Natija GitHub → **Actions → Deploy app to VPS** da ko'rinadi.
- **Sayt va dashboard:** o'z repolarida `main` ga push qiling.
- **Qo'lda ishga tushirish:** Actions → kerakli workflow → **Run workflow**.
- **Avtomatik deployni vaqtincha o'chirish** (masalan, taqdimot paytida): Actions → workflow → **⋯ → Disable workflow**.

## 4. Orqaga qaytarish (rollback)

**Asosiy ilova:**
1. **Eng tezi, kompyuterdan:**
   ```bash
   bash deploy/vps/deploy.sh rollback
   ```
   `current` oldingi relizga o'tadi (serverda oxirgi 5 ta reliz saqlanadi, har birining o'z `.venv` i bor).
2. **GitHub orqali:** Actions → **Deploy app to VPS** → **Run workflow** → `ref` maydoniga eski commit SHA sini yozing. O'sha commitda `deploy/vps` bo'lishi kerak.
3. Health check o'tmasa, `deploy.sh` o'zi oldingi relizga qaytadi. Muvaffaqiyatsiz reliz `/opt/tekshirai/releases/<vaqt>` da tahlil uchun qoladi.

**Sayt / dashboard:**
1. Actions → **Deploy website (dashboard) to VPS** → **Run workflow** → `ref` = eski commit SHA.
2. Yoki serverda oldingi versiyaga qaytish (u `.prev` papkada saqlanadi):
   ```bash
   cd /var/www/tekshirai
   sudo mv website website.bad && sudo mv website.prev website     # dashboard uchun ham xuddi shunday
   ```
   nginx'ni qayta yuklash shart emas.

**Ma'lumotlar bazasi** kod bilan birga orqaga qaytmaydi. Ma'lumot buzilgan bo'lsa, tungi `pg_dump` dan tiklanadi. Qarang: `README.md` → "Ma'lumotlar bazasi".

## 5. Xavfsizlik

- CI kaliti faqat GitHub secretda turadi. U SSH orqali `ubuntu` sifatida kiradi va `sudo -n` ishlatadi, ya'ni amalda root huquqiga teng. Shuning uchun:
  - secretlarni faqat repo egasi ko'radi;
  - boshqalarning PR'larida deploy ishlamaydi (deploy faqat `main` ga push va qo'lda ishga tushirishda bo'ladi; PR'dan kelgan workflow'larga secret berilmaydi).
- **CI kalitini bekor qilish** (masalan, sizib chiqqan bo'lsa):
  1. Serverda: `sudo sed -i '/tekshirai-ci-github-actions/d' /home/ubuntu/.ssh/authorized_keys`.
  2. Yangi kalit yarating: `ssh-keygen -t ed25519 -N '' -C tekshirai-ci-github-actions -f ~/.ssh/tekshirai_ci`.
  3. `bash deploy/vps/deploy.sh ci-key` ni ishga tushiring.
  4. Uchala repoda `VPS_SSH_KEY` ni yangilang.
- Bot tokeni, Gemini kalitlari va DB paroli GitHub'ga **umuman** qo'yilmaydi. Ular faqat serverdagi `/opt/tekshirai/shared/.env` da turadi.

## Avtomatik deployni yoqish

Avtomatik deploy secret'lar qo'shilmaguncha **o'chiq** turadi, shuning uchun GitHub'da qizil xato chiqmaydi. Secret'larni qo'shgandan keyin uni shunday yoqasiz: repo → **Settings → Secrets and variables → Actions → Variables** → yangi o'zgaruvchi `DEPLOY_ENABLED` = `true`.

Qo'lda deploy qilish ("Run workflow" tugmasi) har doim ishlaydi.
