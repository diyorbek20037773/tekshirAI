// Virtual laboratoriya tajribalari ro'yxati.
// Backend'dagi LAB_EXPERIMENTS (backend/api/lab.py) bilan slug'lar bir xil bo'lishi SHART.
//
// Har bir qadam `check(s)` — sahna holati (snapshot) bo'yicha bajarilganini tekshiradi.
// Kimyo snapshot: { selected, mix (Mixture.summary()), seen:Set, heaterOn, onHeater, h2Seconds }
// Om snapshot:    { resistor, switchOn, voltage, current, measurements:[{U,R,I}] }
// Mayatnik:       { length, lengthTouched, released, lastAmp, measurements:[{L,T}] }

const has = (s, id) => s.seen?.has(id)
const vol = (s, id) => s.mix?.volumes?.[id] || 0

export const SUBJECTS = [
  { id: 'kimyo', title: 'Kimyo', icon: '🧪', accent: 'from-cyan-500 to-blue-600' },
  { id: 'fizika', title: 'Fizika', icon: '⚡', accent: 'from-amber-500 to-orange-600' },
]

export const EXPERIMENTS = [
  {
    slug: 'cu-hydroxide', subject: 'kimyo', bench: 'chem', grade: 8, icon: '💧',
    title: "Mis(II) gidroksid olish",
    short: "Mis(II) sulfat eritmasiga ishqor qo'shib, moviy cho'kma oling va uni qizdiring.",
    reagents: ['CuSO4', 'NaOH'],
    equation: 'CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄',
    equation2: 'Cu(OH)₂ —t°→ CuO + H₂O',
    strictOrder: true,
    steps: [
      { id: 'select', title: "Reaktivlar omboridan CuSO₄ va NaOH ni tanlang", hint: "Pastdagi «Reaktivlar ombori» tugmasini bosing va kerakli ikki moddani belgilang.", check: s => s.selected.includes('CuSO4') && s.selected.includes('NaOH') },
      { id: 'cuso4', title: "Kolbaga CuSO₄ eritmasidan quying (≈20 ml)", hint: "Shishani barmoqlaringiz bilan chimdib oling va kolba ustiga olib boring — eritma o'zi quyiladi.", check: s => vol(s, 'CuSO4') >= 15, reagent: 'CuSO4' },
      { id: 'naoh', title: "Ustiga NaOH eritmasini qo'shing", hint: "NaOH shishasini kolba ustiga olib boring. Moviy cho'kma hosil bo'lishini kuzating.", check: s => has(s, 'cuoh2') && vol(s, 'NaOH') >= 4, reagent: 'NaOH' },
      { id: 'heat', title: "Kolbani isitgichga qo'yib qizdiring", hint: "Kolbani chimdib olib, isitgich ustiga qo'ying va isitgichni yoqing. Cho'kma qorayadi (CuO).", check: s => has(s, 'cuo') },
    ],
    conclusion: "Yorqin moviy iviqsimon Cu(OH)₂ cho'kmasi tushdi. Mis(II) gidroksid suvda erimaydi, qizdirilganda esa qora CuO va suvga parchalanadi.",
  },
  {
    slug: 'phenolphthalein', subject: 'kimyo', bench: 'chem', grade: 7, icon: '🌸',
    title: "Ishqorni indikator bilan aniqlash",
    short: "Fenolftalein yordamida eritma ishqoriy ekanini isbotlang.",
    reagents: ['NaOH', 'PHTH'],
    equation: 'NaOH → Na⁺ + OH⁻  (pH > 8,2 — fenolftalein pushti)',
    strictOrder: true,
    steps: [
      { id: 'select', title: "NaOH va fenolftaleinni tanlang", hint: "Reaktivlar omboridan «Asoslar» va «Indikatorlar» bo'limlariga qarang.", check: s => s.selected.includes('NaOH') && s.selected.includes('PHTH') },
      { id: 'naoh', title: "Kolbaga NaOH eritmasidan quying (≈20 ml)", hint: "NaOH shishasini kolba ustiga olib boring.", check: s => vol(s, 'NaOH') >= 15, reagent: 'NaOH' },
      { id: 'drops', title: "2–3 tomchi fenolftalein tomizing", hint: "Tomizgichni kolba ustida ushlab turing — har 0,5 soniyada bir tomchi tushadi.", check: s => has(s, 'pink'), reagent: 'PHTH' },
    ],
    conclusion: "Eritma pushti rangga kirdi: fenolftalein ishqoriy muhitda (pH > 8,2) rang beradi. Demak, NaOH eritmasida OH⁻ ionlari ko'p.",
  },
  {
    slug: 'neutralization', subject: 'kimyo', bench: 'chem', grade: 8, icon: '⚖️',
    title: "Neytrallanish reaksiyasi",
    short: "Ishqorni kislota bilan neytrallang — indikator rangi yo'qolguncha.",
    reagents: ['NaOH', 'PHTH', 'HCl'],
    equation: 'NaOH + HCl → NaCl + H₂O',
    strictOrder: true,
    steps: [
      { id: 'select', title: "NaOH, fenolftalein va HCl ni tanlang", hint: "Uchta modda kerak: asos, indikator va kislota.", check: s => ['NaOH', 'PHTH', 'HCl'].every(id => s.selected.includes(id)) },
      { id: 'naoh', title: "Kolbaga NaOH eritmasidan quying (≈20 ml)", hint: "NaOH shishasini kolba ustiga olib boring.", check: s => vol(s, 'NaOH') >= 15, reagent: 'NaOH' },
      { id: 'drops', title: "Fenolftalein tomizing — eritma pushti bo'ladi", hint: "Tomizgichni kolba ustida ushlang.", check: s => has(s, 'pink'), reagent: 'PHTH' },
      { id: 'hcl', title: "HCl ni sekin qo'shing — rang yo'qolguncha", hint: "Rang yo'qolishi bilan shishani kolbadan uzoqlashtiring. Ortiqcha kislota — xato!", check: s => has(s, 'neutral') && has(s, 'pink'), reagent: 'HCl' },
    ],
    conclusion: "Pushti rang yo'qoldi — ishqor kislota bilan to'liq neytrallandi: tuz (NaCl) va suv hosil bo'ldi, eritma biroz isidi (ekzotermik reaksiya).",
  },
  {
    slug: 'zinc-hcl', subject: 'kimyo', bench: 'chem', grade: 8, icon: '🫧',
    title: "Rux va xlorid kislota",
    short: "Metall kislotadan vodorodni siqib chiqarishini kuzating.",
    reagents: ['Zn', 'HCl'],
    equation: 'Zn + 2HCl → ZnCl₂ + H₂↑',
    strictOrder: true,
    steps: [
      { id: 'select', title: "Rux (Zn) va HCl ni tanlang", hint: "«Metallar» va «Kislotalar» bo'limlari.", check: s => s.selected.includes('Zn') && s.selected.includes('HCl') },
      { id: 'zn', title: "Rux donachalarini kolbaga soling", hint: "Rux idishini chimdib oling va kolba ustida ushlab turing.", check: s => (s.mix?.solids?.Zn || 0) > 0 || has(s, 'h2'), reagent: 'Zn' },
      { id: 'hcl', title: "Ustiga HCl quying (≈20 ml)", hint: "Kislota shishasini kolba ustiga olib boring.", check: s => vol(s, 'HCl') >= 10 && has(s, 'h2'), reagent: 'HCl' },
      { id: 'observe', title: "Vodorod pufakchalarini 8 soniya kuzating", hint: "Rux donachalari atrofidan gaz chiqmoqda — kuting.", check: s => (s.h2Seconds || 0) >= 8 },
    ],
    conclusion: "Rux kislotada erib, vodorod gazi ajraldi. Rux vodoroddan faolroq metall bo'lgani uchun uni kislotadan siqib chiqaradi (mis bilan bu reaksiya bormaydi).",
  },
  {
    slug: 'ohm-law', subject: 'fizika', bench: 'ohm', grade: 8, icon: '🔋',
    title: "Om qonuni",
    short: "Qarshilik va kuchlanishni o'zgartirib, tok kuchi ularga qanday bog'liqligini aniqlang.",
    equation: 'I = U / R',
    strictOrder: true,
    steps: [
      { id: 'resistor', title: "Rezistorni zanjirdagi bo'sh joyga qo'ying", hint: "Patnisdan rezistorni chimdib oling va platadagi yorug' uyachaga olib boring.", check: s => s.resistor != null },
      { id: 'switch', title: "Kalitni yoping (zanjirni ulang)", hint: "Kalit dastasini chimdib bosing. Ampermetr strelkasi og'adi.", check: s => s.switchOn && s.resistor != null },
      { id: 'record', title: "Ko'rsatkichlarni yozib oling", hint: "«Yozib olish» tugmasini bosing — U, R va I jadvalga yoziladi.", check: s => s.measurements.length >= 1 },
      { id: 'repeat', title: "Yana 2 xil rezistor bilan takrorlang", hint: "Kalitni oching, rezistorni almashtiring, yana yoping va yozib oling.", check: s => new Set(s.measurements.map(m => m.R)).size >= 3 },
    ],
    conclusion: "Kuchlanish o'zgarmas bo'lganda qarshilik ortsa, tok kuchi kamayadi: I = U/R. Har bir o'lchovda U/I nisbati rezistor qarshiligiga teng chiqdi.",
  },
  {
    slug: 'pendulum', subject: 'fizika', bench: 'pendulum', grade: 9, icon: '⏱️',
    title: "Matematik mayatnik",
    short: "Ip uzunligi tebranish davriga qanday ta'sir qilishini aniqlang.",
    equation: 'T = 2π·√(L / g)',
    strictOrder: true,
    steps: [
      { id: 'length', title: "Ip uzunligini tanlang", hint: "«L −» / «L +» tugmalari bilan uzunlikni o'zgartiring.", check: s => s.lengthTouched },
      { id: 'release', title: "Sharchani 15° gacha og'dirib qo'yib yuboring", hint: "Sharchani chimdib yon tomonga torting va barmoqlaringizni oching.", check: s => s.released && s.lastAmp > 3 && s.lastAmp <= 15 },
      { id: 'record', title: "Tebranish davrini yozib oling", hint: "Sekundomer 5 ta tebranishni o'lchaydi, so'ng «Yozib olish» ni bosing.", check: s => s.measurements.length >= 1 },
      { id: 'repeat', title: "Yana 2 xil uzunlik uchun takrorlang", hint: "Uzunlikni o'zgartiring, sharchani qo'yib yuboring va yozib oling.", check: s => new Set(s.measurements.map(m => m.L.toFixed(2))).size >= 3 },
    ],
    conclusion: "Ip uzunligi ortishi bilan davr ham ortdi: T ~ √L. Kichik burchaklarda davr amplitudaga va sharcha massasiga bog'liq emas.",
  },
]

// Erkin laboratoriya — qadamlar yo'q, barcha reaktivlar ochiq (baho qo'yilmaydi)
export const FREE_LAB = {
  slug: 'free', subject: 'kimyo', bench: 'chem', icon: '🧫',
  title: 'Erkin laboratoriya',
  short: "Istalgan moddalarni aralashtirib, o'zingiz reaksiyalarni kashf qiling.",
  equation: "Reaktivlarni tanlang va aralashtiring",
  steps: [],
  conclusion: '',
}

export const getExperiment = slug => (slug === 'free' ? FREE_LAB : EXPERIMENTS.find(e => e.slug === slug))

// Reaksiya izohlari — AI o'qituvchi aytadi
export const REACTION_TEXT = {
  cuoh2: "Ana! Moviy iviqsimon cho'kma — mis(II) gidroksid Cu(OH)₂ hosil bo'ldi.",
  cuo: "Qizdirilganda Cu(OH)₂ parchalanib, qora mis(II) oksid (CuO) va suv hosil bo'ldi.",
  feoh3: "Qizil-qo'ng'ir cho'kma — temir(III) gidroksid Fe(OH)₃.",
  agcl: "Oq suzmasimon cho'kma — kumush xlorid AgCl. Bu xlorid ioniga sifat reaksiyasi!",
  co2: "Shiddatli pufaklanish — karbonat kislota bilan reaksiyaga kirishib, CO₂ gazi ajraldi.",
  h2: "Metall sirtidan pufakchalar chiqmoqda — bu vodorod gazi H₂.",
  pink: "Eritma pushti rangga kirdi — muhit ishqoriy.",
  pink_off: "Pushti rang yo'qoldi — ishqor neytrallandi.",
  neutral: "Muhit neytral holatga keldi.",
  excess_acid: "Ehtiyot bo'ling — kislota ortiqcha qo'shildi, muhit kislotali bo'lib qoldi.",
}

export const MISTAKE_TEXT = {
  wrong_reagent: r => `Bu tajribada ${r} kerak emas edi. Topshiriqni qayta o'qing.`,
  order: "Qadamlar tartibi buzildi — avval oldingi qadamni bajaring.",
  overfill: "Kolba to'lib ketdi! Eritma to'kildi — kamroq quying.",
  empty_heat: "Bo'sh kolbani qizdirish xavfli — shisha yorilishi mumkin.",
  excess_acid: "Kislota ortiqcha qo'shildi — rang yo'qolishi bilan to'xtash kerak edi.",
  short_circuit: "Qisqa tutashuv! Rezistorsiz zanjirni ulash tok manbaini ishdan chiqaradi.",
  big_angle: "Burchak juda katta (> 15°). Matematik mayatnik formulasi faqat kichik burchaklarda o'rinli.",
}

export const PRAISE = [
  "Ofarin! To'g'ri bajardingiz.",
  "Zo'r! Davom eting.",
  "Barakalla, aynan shunday!",
  "To'g'ri qadam!",
  "Ajoyib kuzatuvchanlik!",
]
