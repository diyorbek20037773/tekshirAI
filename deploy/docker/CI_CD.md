# TekshirAI — CI/CD (GitHub Actions → umumiy airnet serveri, Docker)

Fayllar lokal tayyorlangan, lekin **hali commit/push qilinmagan va GitHub secretlar qo'yilmagan**. Buni loyiha egasi qiladi.

## Nima qayerda

| Fayl | Nima qiladi |
|---|---|
| `.github/workflows/ci.yml` | Har bir PR va `main` ga push'da: `compileall backend`, backend import tekshiruvi (DB va botsiz), `frontend` build, `admin_panel` lint + build. Faqat `website/`, `vazirlik-dashboard/` yoki `*.md` o'zgargan push'larda ishlamaydi |
| `.github/workflows/deploy.yml` → `app` job | `main` da CI muvaffaqiyatli o'tgandan keyin: `bash deploy/docker/deploy.sh app --build`. Yangi image yaratadi, health check qiladi, xato bo'lsa avtomatik oldingi image'ga qaytadi |
| `.github/workflows/deploy.yml` → `web` job | `main` ga `website/**` yoki `vazirlik-dashboard/**` o'zgarishi push qilinganda: `bash deploy/docker/deploy.sh web`. Ikkala saytni build qiladi, almashtiradi va `Host` bo'yicha tekshiradi |

- Sayt va dashboard endi asosiy repoda turadi (`website/`, `vazirlik-dashboard/`). Alohida repolardagi eski workflow'lar (`TEKSHIRAI_WEBSITE`, `tekshir_AI_xalq_talimi`) `/var/www/...` ga yozadi, shuning uchun bu serverda **ishlatilmaydi**. Ularni o'chirib qo'ying.
- Ikkita deploy hech qachon bir vaqtda ishlamaydi (`concurrency: deploy-vps`).
- 3D GLB modellar git'da yo'q. Ular serverda `/srv/tekshirai/shared/lesson-models` da turadi va CI ularga tegmaydi. Modellar o'zgarsa, kompyuterdan: `bash deploy/docker/deploy.sh models`.

## 1. Bir martalik ishlar (tartib bilan)

1. Server tayyor bo'lsin: `check`, `init`, `env`, `models`, `all`, `monitoring` kamida bir marta qo'lda bajarilgan bo'lishi kerak (`README.md`).
2. **CI kaliti.** Faqat GitHub Actions uchun alohida kalit: `~/.ssh/tekshirai_ci` (maxfiy) va `~/.ssh/tekshirai_ci.pub` (ochiq). U allaqachon yaratilgan.
   ```bash
   bash deploy/docker/deploy.sh ci-key
   ```
   - Bu buyruq serverni **o'zgartirmaydi**. U faqat ikki narsani chiqaradi: `authorized_keys` uchun cheklovli qatorni va `VPS_KNOWN_HOSTS` uchun host-kalit qatorini.
   - Server umumiy, shuning uchun CI kalitini `tekshirai` foydalanuvchisiga qo'shishni **adminga** so'rang (README'dagi xabarda bu band bor).
3. `.github/` va `deploy/docker/` ni commit qilib, push qiling. Bu ishni egasi ruxsat bergandan keyin egasi qiladi.
4. Secretlarni qo'ying (pastda).
5. Avtomatik deployni yoqing (oxirgi bo'lim).

## 2. GitHub secretlar

GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**.

| Nomi | Qiymati | Qayerdan olinadi |
|---|---|---|
| `VPS_HOST` | `46.8.194.107` | airnet / admin |
| `VPS_USER` | `tekshirai` | admin bergan login (`ubuntu` **emas**) |
| `VPS_SSH_KEY` | CI kalitining **maxfiy** qismi (butun fayl) | Git Bash: `cat ~/.ssh/tekshirai_ci` |
| `VPS_KNOWN_HOSTS` | `46.8.194.107 ssh-ed25519 AAAA...` qatori | `bash deploy/docker/deploy.sh ci-key` oxirida chiqadi |

`gh` CLI bilan ham qo'yish mumkin (qiymat ekranga chiqmaydi):
```bash
gh secret set VPS_HOST        -R <egasi>/<repo> --body "46.8.194.107"
gh secret set VPS_USER        -R <egasi>/<repo> --body "tekshirai"
gh secret set VPS_SSH_KEY     -R <egasi>/<repo> < ~/.ssh/tekshirai_ci
ssh-keyscan -t ed25519 46.8.194.107 2>/dev/null | gh secret set VPS_KNOWN_HOSTS -R <egasi>/<repo>
```

**Host-kalitni tekshiring.** Barmoq izini admin bilan solishtiring:
- lokal: `ssh-keyscan -t ed25519 46.8.194.107 2>/dev/null | ssh-keygen -lf -`
- admin serverda: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`

Ikkala `SHA256:...` bir xil bo'lishi kerak.

Bot tokeni, Gemini kalitlari va DB paroli GitHub'ga **umuman** qo'yilmaydi. Ular faqat serverdagi `/srv/tekshirai/.env` da turadi.

## 3. Kundalik ish

- **Ilova:** `main` ga push qiling. CI o'tsa, `app` deploy o'zi boshlanadi.
- **Sayt / dashboard:** `website/` yoki `vazirlik-dashboard/` dagi o'zgarishni `main` ga push qiling. `web` deploy o'zi boshlanadi.
- **Qo'lda:** Actions → **Deploy to VPS** → **Run workflow**. `target` = `app`, `web` yoki `all`.
- **Vaqtincha o'chirish** (masalan, taqdimot paytida): repo o'zgaruvchisi `DEPLOY_ENABLED` ni `false` qiling yoki Actions → workflow → **⋯ → Disable workflow**.

## 4. Orqaga qaytarish (rollback)

**Ilova:**
1. **Eng tezi, kompyuterdan:** `bash deploy/docker/deploy.sh rollback`. Bu oldingi `tekshirai-app:<vaqt>` image'ga o'tkazadi. Serverda oxirgi 3 ta image saqlanadi.
2. **GitHub orqali:** **Run workflow** → `target=app`, `ref` = eski commit SHA. O'sha commitda `deploy/docker` bo'lishi kerak.
3. Health check o'tmasa, `deploy.sh` o'zi oldingi image'ga qaytadi.

**Sayt / dashboard:** **Run workflow** → `target=web`, `ref` = eski SHA. Yoki serverda (oldingi versiya `.prev` papkada turadi):
```bash
cd /srv/tekshirai/web && mv website website.bad && mv website.prev website   # dashboard uchun ham xuddi shunday
```
Konteynerni qayta ishga tushirish shart emas.

**Ma'lumotlar bazasi** kod bilan birga orqaga qaytmaydi. Har bir `app` deploydan oldin `backups/tekshirai-<vaqt>-predeploy.dump` olinadi. Tiklash tartibi `README.md` da.

## 5. Xavfsizlik

- `tekshirai` foydalanuvchisi `docker` guruhida. Bu amalda **root darajasidagi huquq**: docker orqali hostdagi istalgan faylni o'qish mumkin. Shuning uchun:
  - `VPS_SSH_KEY` faqat GitHub secretda turadi va uni faqat repo egasi ko'radi;
  - PR'larda deploy ishlamaydi: deploy faqat `main` ga push va qo'lda ishga tushirishda bo'ladi, PR workflow'lariga secret berilmaydi;
  - CI kaliti `no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty` bilan qo'shiladi.
- **CI kalitini bekor qilish** (masalan, sizib chiqqan bo'lsa):
  1. Admindan `tekshirai-ci-github-actions` qatorini `authorized_keys` dan o'chirishni so'rang.
  2. Yangi kalit yarating: `ssh-keygen -t ed25519 -N '' -C tekshirai-ci-github-actions -f ~/.ssh/tekshirai_ci`.
  3. Admin yangisini qo'shsin. Keyin `VPS_SSH_KEY` ni yangilang.

## Avtomatik deployni yoqish

Avtomatik deploy secret'lar qo'shilmaguncha **o'chiq** turadi. Yoqish: repo → **Settings → Secrets and variables → Actions → Variables** → `DEPLOY_ENABLED` = `true`.

Qo'lda ishga tushirish ("Run workflow") har doim ishlaydi.
