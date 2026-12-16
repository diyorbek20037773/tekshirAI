// Markaziy sozlamalar — linklar bir joyda, o'zgartirish oson.

export const LINKS = {
  telegram: 'https://t.me/TekshirAI_uz_bot',
  app: 'https://app.tekshirai.uz',
  // Vazirlik geovizual dashboardi (namunaviy ma'lumotlar bilan)
  dashboard: 'https://dashboard.tekshirai.uz',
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

// Jamoa (Grand-final) — team_for_grand.pptx "Our team" slaydi; rasmlar public/team/ da
// years: tajriba (yil, "+" bilan); linkedin: profil havolasi; photo: null bo'lsa bosh harflar
export const TEAM = [
  { name: 'Shaxobiddin Najmiddinov', roleKey: 'ceo', years: 2, photo: '/team/grand-1.jpg', linkedin: 'https://www.linkedin.com/in/shaxobiddin-najmiddinov-4a487b233/' },
  { name: 'Ibragimov Azizbek', roleKey: 'business', years: 2, photo: '/team/grand-2.jpg', linkedin: 'https://www.linkedin.com/in/azizbek-ibragimov-33817a401/' },
  { name: 'Ibragimov Diyorbek', roleKey: 'ai', years: 3, photo: '/team/grand-3.jpg', linkedin: 'https://www.linkedin.com/in/diyorbek-ibragimov-757830338/' },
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

// Fan kartalar (Imkoniyatlar bo'limida rang aksentlari uchun)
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
