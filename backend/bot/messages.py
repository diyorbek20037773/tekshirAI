"""Barcha bot xabarlari o'zbek tilida (lotin alifbosi).

Formatlash: HTML (parse_mode="HTML"). Dinamik qiymatlar (AI matni, ism, mavzu)
DOIM backend.bot.utils.esc() orqali qo'yilsin. Har bir HTML teg bitta qatorda
ochilib-yopilsin — split_message() qatorlar bo'yicha bo'ladi.
"""

WELCOME_MESSAGE = """🎓 <b>TekshirAI</b> ga xush kelibsiz!

Men sizning shaxsiy AI repetitoringizman.
Uyga vazifangizni suratga olib yuboring — men tekshirib, xatolarni tushuntirib beraman.

📸 <b>Qanday ishlaydi:</b>
1. Daftaringizni suratga oling
2. Menga yuboring
3. Taxminan 15-30 soniyada natija oling!

Boshlash uchun ro'yxatdan o'ting 👇"""

HELP_MESSAGE = """📚 <b>TekshirAI yordam</b>

📸 Daftar suratini yuboring — har bir masalani tekshirib beraman (odatda 15-30 soniya).
Rasmni fayl sifatida yuborsangiz ham bo'ladi.

<b>Buyruqlar:</b>
/start — Ilovani ochish
/stats — Statistikangiz va yutuqlaringiz
/myid — Telegram ID raqamingiz
/connect — Farzandni bog'lash (ota-onalar uchun)
/tushundim — AI suhbatni yakunlash
/help — Shu yordam

💡 Natijadagi «Tushuntir» tugmasini bossangiz, masalani batafsil tushuntirib beraman."""

REGISTRATION_ROLE = "Kim sifatida ro'yxatdan o'tmoqchisiz?"
REGISTRATION_NAME = "Ismingizni kiriting:"
REGISTRATION_GRADE = "Nechanchi sinfda o'qiysiz?"
REGISTRATION_SUBJECT = "Qaysi fanni tekshirmoqchisiz?"

# Plain-text templates (no parse_mode) — user-entered names are inserted as is.
REGISTRATION_SUCCESS = """✅ Ro'yxatdan o'tdingiz!

👤 Ism: {name}
📚 Sinf: {grade}-sinf
📐 Fan: {subject}

Endi daftar suratini yuboring! 📸"""

REGISTRATION_TEACHER_SUCCESS = """✅ O'qituvchi sifatida ro'yxatdan o'tdingiz!

👤 Ism: {name}
📐 Fan: {subject}

Sinflar va natijalarni ko'rish uchun /start bosib, ilovani oching."""

REGISTRATION_PARENT_SUCCESS = """✅ Ota-ona sifatida ro'yxatdan o'tdingiz!

👤 Ism: {name}

Farzandingiz botdan foydalanganda natijalarni avtomatik olasiz.
Farzandni bog'lash: /connect"""

SUBMIT_PROCESSING = "⏳ Tekshirilmoqda... Odatda 15-30 soniya davom etadi."
SUBMIT_PROCESSING_MIDWAY = "🔍 Masalalar tekshirilmoqda... Natija tez orada tayyor bo'ladi."

SUBMIT_OCR_FAIL = """❌ Rasmdagi yozuvni o'qiy olmadim.

Iltimos:
📸 Yaxshi yorug'likda suratga oling
📐 Daftarni tekis qo'ying
🔍 Yozuv aniq ko'rinsin
📏 Faqat yechilgan qismni suratga oling

Qayta yuboring 👇"""

SUBMIT_DAILY_LIMIT = """⚠️ Bugungi bepul limitingiz tugadi ({limit} ta).

Ertaga yana tekshirishingiz mumkin.
💎 Cheksiz tekshiruvli Premium obuna tez orada ishga tushadi."""

SUBMIT_PIPELINE_ERROR = """❌ Tekshirishda xatolik yuz berdi.

Iltimos, birozdan so'ng rasmni qayta yuboring. Muammo davom etsa, /help ni bosing."""

LOW_CONFIDENCE_NOTE = "✍️ <i>Yozuv biroz noaniq — o'qituvchingiz tasdiqlasin.</i>"

STATS_MESSAGE = """📊 <b>Sizning statistikangiz:</b>

📚 Jami tekshirilgan: {total} ta vazifa
✅ O'rtacha ball: {avg_score}%

💪 Kuchli tomoningiz: {strong_topics}
⚠️ Mashq qilish kerak: {weak_topics}

📅 Bugungi tekshiruvlar: {today_count}/{daily_limit}"""

GAMIFICATION_STATS = """🎮 <b>Yutuqlar:</b>

{level_emoji} Daraja: {level_name} ({level}-daraja)
⭐ XP: {xp}
🔥 Ketma-ket: {streak} kun
🏅 Nishonlar: {badges_count} ta

{badges_list}"""

XP_EARNED_MESSAGE = """
⭐ +{xp} XP oldingiz!{level_up}{new_badges}{streak_info}"""

LEVEL_UP_MESSAGE = "\n🆙 Tabriklaymiz! Yangi daraja: {level_emoji} <b>{level_name}</b>!"

NEW_BADGE_MESSAGE = "\n🏅 Yangi nishon: {emoji} <b>{name}</b>!"

STREAK_MESSAGE = "\n🔥 Ketma-ket: {streak} kun"

CHAT_START = """💬 <b>{problem_number}-masala haqida suhbat</b>

Savolingizni yozing — men tushuntirib beraman.
Masalan:
• "Nega bunday?"
• "Boshqa usulda ko'rsat"
• "Shunga o'xshash masala ber"
• "Hayotiy misol ber"

Tugatish uchun: /tushundim"""

CHAT_LIMIT_REACHED = """⚠️ Bu masala bo'yicha suhbat limiti tugadi ({limit} ta xabar).

Yangi vazifa yuborsangiz, yana suhbatlashishingiz mumkin. 📸"""

CHAT_RESOLVED = """✅ Ajoyib! Tushunganingiz uchun tabriklaymiz! 🎉

Davom eting — keyingi vazifani yuboring! 📸"""

CHAT_NOT_ACTIVE = "ℹ️ Hozir faol suhbat yo'q. Daftar suratini yuboring — tekshirib beraman. 📸"

PARENT_DAILY_REPORT = """📊 <b>{child_name}ning bugungi natijasi:</b>

📚 Fan: {subject}
✅ To'g'ri: {correct}/{total}
📊 Ball: {score}%

{status_emoji} {status_message}

💡 <b>Tavsiya:</b> {recommendation}"""

CAREER_PREDICTION_MESSAGE = """🧭 <b>Kasb yo'nalishi tahlili:</b>

{career_list}

📋 <b>Xulosa:</b> {summary}
💡 <b>Tavsiya:</b> {improvement}
✨ {motivation}

<i>Bu AI tavsiyasi — yakuniy baho emas.</i>"""

CAREER_NOT_READY_MESSAGE = """🧭 Kasb yo'nalishini aniqlash uchun ko'proq natija kerak.

📊 Hozircha: {current} ta natija (tekshiruv va viktorina)
📌 Kerak: kamida 5 ta natija, 2 ta fandan

Ko'proq vazifa yuboring yoki ilovada «Xatodan xotiraga» viktorinasini o'ynang! 📸🎯"""

ERROR_NOT_IMAGE = "📸 Iltimos, rasm yuboring. Boshqa turdagi fayllarni qabul qilmayman."
ERROR_IMAGE_TOO_LARGE = "📸 Rasm juda katta (max 10MB). Kichikroq rasm yuboring."
ERROR_GENERAL = "❌ Xatolik yuz berdi. Iltimos qayta urinib ko'ring."
ERROR_NOT_REGISTERED = "❌ Avval ro'yxatdan o'ting: /start"
