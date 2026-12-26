// Markaziy sozlamalar — linklar bir joyda, o'zgartirish oson.

export const LINKS = {
  telegram: 'https://t.me/TekshirAI_uz_bot',
  // Local run: VITE_APP_URL / VITE_DASHBOARD_URL override these (production keeps the defaults)
  app: import.meta.env.VITE_APP_URL || 'https://app.tekshirai.uz',
  // Vazirlik geovizual dashboardi (namunaviy ma'lumotlar bilan)
  dashboard: import.meta.env.VITE_DASHBOARD_URL || 'https://dashboard.tekshirai.uz',
  demoVideoId: 'W4SuE3XCEwM', // youtu.be/W4SuE3XCEwM
  email: 'diyorbek20037377@gmail.com',
}

// Ijtimoiy tarmoqlar (footer "Connect")
export const SOCIALS = [
  { key: 'telegram', label: 'Telegram', url: 'https://t.me/diyorbek_7377' },
  { key: 'channel', label: 'Telegram kanal', url: 'https://t.me/diyorbek_ds_7377' },
  { key: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/@DiyorbekIbragimov7377' },
  { key: 'x', label: 'X', url: 'https://x.com/Diyorbek7377' },
  { key: 'email', label: 'Email', url: 'mailto:diyorbek20037377@gmail.com' },
]

// Jamoa a'zolari o'qigan/ishlagan tashkilotlar logolari (public/team/logos/).
// Tashkilot to'liq nomi lokalizatsiyada: team.orgs.<kalit>
export const ORGS = {
  uwed: '/team/logos/uwed.webp',
  donga: '/team/logos/donga.webp',
  salubris: '/team/logos/salubris.webp',
  bojxona: '/team/logos/bojxona.webp',
  lexlab: '/team/logos/lexlab.webp',
  terdu: '/team/logos/terdu.webp',
  mercury: '/team/logos/mercury.webp',
}

// Jamoa — team_for_grand_final_UZ.pptx "Bizning jamoa" slaydi; rasmlar public/team/ da
// years: tajriba (yil, "+" bilan); linkedin: profil havolasi; photo: null bo'lsa bosh harflar
// grandFinal: true — Grand-final tarkibi (yuqorida, katta kartada); orgs: ORGS kalitlari
export const TEAM = [
  { name: 'Shaxobiddin Najmiddinov', roleKey: 'ceo', years: 2, photo: '/team/grand-1.jpg', linkedin: 'https://www.linkedin.com/in/shaxobiddin-najmiddinov-4a487b233/', grandFinal: true, orgs: ['uwed', 'donga', 'salubris'] },
  { name: 'Ibragimov Azizbek', roleKey: 'business', years: 2, photo: '/team/grand-2.jpg', linkedin: 'https://www.linkedin.com/in/azizbek-ibragimov-33817a401/', grandFinal: true, orgs: ['terdu', 'mercury'] },
  { name: 'Ibragimov Diyorbek', roleKey: 'ai', years: 3, photo: '/team/grand-3.jpg', linkedin: 'https://www.linkedin.com/in/diyorbek-ibragimov-757830338/', grandFinal: true, orgs: ['bojxona', 'lexlab'] },
  { name: "Ubaydullayev G'iyosiddin", roleKey: 'fullstack', years: 3, photo: '/team/grand-4.jpg', linkedin: 'https://www.linkedin.com/in/g-iyosiddin-ubaydullayev-52427b382/' },
  { name: 'Musayev Eldor', roleKey: 'cyber', years: null, photo: '/team/grand-5.jpg', linkedin: 'https://www.linkedin.com/in/eldor-musayev-366884331/' },
]

// Jamoa yutuqlari (hakatonlar)
export const ACHIEVEMENTS = [
  {
    // Kelgusi bosqich — rasm yo'q, gradient karta; upcoming: "G'olib" o'rniga "Finalist" belgisi
    key: 'grandFinal',
    image: null,
    date: '2026',
    place: 'Toshkent',
    rank: 'final',
    upcoming: true,
    link: null,
  },
  {
    key: 'aiHackathon',
    image: '/achievements/ai-hackathon.jpg',
    date: '30.03–03.04.2026',
    place: 'Termiz',
    rank: '1',
    link: null,
  },
  {
    key: 'cybershield',
    image: '/achievements/cybershield.jpg',
    date: '2026',
    place: 'Xalqaro',
    rank: '1',
    link: 'https://youtu.be/XyddedqgFs8',
  },
]

// Statistika — barcha raqamlar shu yerda. Faqat sanab tekshirilgan faktlar;
// manba har bir qator izohida (asosiy repo: ../frontend, ../backend).
export const STATS = {
  // Pilot: Surxondaryo viloyati, Bandixon tumani. O'quvchilar soni — QAMROV (taxminiy
  // hisob: maktablar × o'rtacha o'quvchi), faol foydalanuvchilar soni EMAS.
  pilot: {
    schools: 43,
    studentsPerSchool: 300, // taxminiy o'rtacha → qamrov ≈ 43 × 300 = 12 900
  },
  // Yuklama sinovi (load test). verified: false bo'lsa sayt umuman ko'rsatmaydi —
  // o'lchangan natija tayyor bo'lgach jamoa yetakchisi true qiladi.
  loadTest: {
    students: 10000,
    verified: false,
  },
  subjects: 13, // frontend/src/data/gradeSubjects.js — 1–11 sinflardagi turli fanlar
  grades: 11, // 1–11 sinf (gradeSubjects.js kalitlari)
  roles: 5, // student, teacher, parent, director, admin (DB CHECK constraint)
  lessonSubjects3d: 4, // lesson_seed.py SUBJECTS: biologiya, kimyo, fizika, astronomiya
  lessonModels3d: 9, // lesson_seed.py / lessonsData.js — 9 ta mavzu, har biri bitta .glb
  labExperiments: 6, // frontend/src/lab/engine/experiments.js — 4 kimyo + 2 fizika (+ erkin rejim)
  levels: 7, // backend/services/gamification.py LEVELS
  badges: 8, // backend/services/gamification.py BADGES
  regions: 14, // backend/api/geo.py VILOYATLAR
  districts: 203, // backend/data/uz-tumanlar.geojson — features soni
  quizSubjects: 5, // backend/services/quiz_bank.py QUIZ_SUBJECTS ("Xatodan xotiraga")
  hackathonPlace: 1, // ACHIEVEMENTS.aiHackathon — hududiy bosqich, 1-o'rin
}

export const TECH = [
  'FastAPI',
  'React 18',
  'Google Gemini 2.5',
  'PostgreSQL',
  'PWA',
  'WebAuthn',
  'Telegram Bot API',
  'three.js',
  'MediaPipe',
  'Tailwind CSS',
]

// Fan kartalar (Imkoniyatlar bo'limida rang aksentlari uchun).
// Qolgan fanlar "+N" bilan ko'rsatiladi: N = STATS.subjects - SUBJECT_CHIPS.length
export const SUBJECT_CHIPS = [
  { label: 'Matematika', emoji: '📐', color: 'primary' },
  { label: 'Fizika', emoji: '⚛️', color: 'accent' },
  { label: 'Kimyo', emoji: '🧪', color: 'rose' },
  { label: 'Biologiya', emoji: '🧬', color: 'success' },
  { label: 'Ona tili', emoji: '📖', color: 'purple' },
  { label: 'Ingliz tili', emoji: '🌍', color: 'primary' },
  { label: 'Tarix', emoji: '📜', color: 'accent' },
  { label: 'Informatika', emoji: '💻', color: 'success' },
]
