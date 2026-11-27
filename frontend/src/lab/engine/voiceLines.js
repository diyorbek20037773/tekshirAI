// AI o'qituvchining ovozli gaplari — bitta manba.
// 1) Generator (scripts/gen-lab-voice.py) shu ro'yxatdan MP3 yaratadi -> public/lab-voice/
// 2) Ilova voqealarni shu kalitlar bilan ijro etadi (oflayn ham).
// Matn ekranda ko'rinadigan matn bilan bir xil ma'noda, lekin talaffuz uchun formulalar so'z bilan yoziladi.
import { EXPERIMENTS, FREE_LAB, REACTION_TEXT, MISTAKE_TEXT } from './experiments.js'
import { REAGENTS } from './substances.js'

const SAY = [
  // nomdan keyin keladigan formulani tashlab yuboramiz (ikki marta aytilmasin)
  [/(gidroksid|oksid|xlorid)\s*\(?(?:Cu\(OH\)₂|CuO|Fe\(OH\)₃|AgCl)\)?/g, '$1'],
  [/\(II\)/g, ' ikki'],
  [/\(III\)/g, ' uch'],
  [/I = U\s*\/\s*R/g, "tok kuchi kuchlanishning qarshilikka nisbatiga teng"],
  [/U\/I nisbati/g, "kuchlanishning tok kuchiga nisbati"],
  [/T ~ √L/g, "davr uzunlikning kvadrat ildiziga proporsional"],
  [/0,5 soniya/g, 'yarim soniya'],
  [/Cu\(OH\)₂/g, 'mis gidroksid'],
  [/Fe\(OH\)₃/g, 'temir gidroksid'],
  [/CuSO₄/g, 'mis sulfat'],
  [/NaOH/g, 'natriy gidroksid'],
  [/HCl/g, 'xlorid kislota'],
  [/NaCl/g, 'natriy xlorid'],
  [/AgCl/g, 'kumush xlorid'],
  [/ZnCl₂/g, 'rux xlorid'],
  [/CuO/g, 'mis oksid'],
  [/CO₂/g, 'karbonat angidrid'],
  [/H₂O/g, 'suv'],
  [/H₂/g, 'vodorod'],
  [/OH⁻/g, 'gidroksid'],
  [/\bZn\b/g, 'rux'],
  [/≈\s*/g, 'taxminan '],
  [/(\d+)\s*ml\b/g, '$1 millilitr'],
  [/(\d+)\s*°/g, '$1 daraja'],
  [/(\d+)–(\d+)/g, '$1-$2'],
  [/[«»]/g, ''],
  [/\s—\s/g, ', '],
  [/pH\s*>\s*([\d,]+)/g, 'pH $1 dan yuqori'],
  [/[≤>]/g, ''],
]
export function speakable(text) {
  let t = String(text || '')
  for (const [re, rep] of SAY) t = t.replace(re, rep)
  return t.replace(/\s+/g, ' ').trim()
}

const PRAISE_SHORT = ['Ofarin!', "Zo'r!", 'Barakalla!', "To'g'ri!"]

export const MISC_TEXT = {
  heater_on: 'Isitgich yoqildi. Haroratni kuzating.',
  heater_off: "Isitgich o'chirildi.",
  flask_on_heater: "Kolba isitgich ustida. Endi isitgichni yoqing.",
  switch_on: "Zanjir ulandi. Asboblar ko'rsatkichlariga qarang.",
  measured: "Yozib olindi. Jadvalga qarang.",
  period: "Davr o'lchandi. Yozib olish tugmasini bosing.",
  resistor_in: 'Rezistor ulandi.',
  nocamera: "Kamera topilmadi. Sichqoncha yoki barmoq bilan boshqarishingiz mumkin.",
  need_circuit: "Avval rezistorni qo'yib, kalitni yoping, keyin yozib oling.",
  need_period: "Sekundomer besh marta tebranishni sanab bo'lishini kuting.",
  bottle_empty: "Bu shisha bo'shab qoldi.",
  hello_free: "Erkin laboratoriyaga xush kelibsiz! Reaktivlar omboridan istalgan moddalarni oling va aralashtiring.",
  watch: "Diqqat bilan kuzating.",
}

// Barcha gaplar: { kalit: matn } (generator uchun)
export function allVoiceLines() {
  const out = {}
  for (const e of EXPERIMENTS) {
    out[`intro_${e.slug}`] = `Salom! Bugungi tajriba: ${e.title}. Birinchi qadam: ${e.steps[0].title}.`
    e.steps.forEach((st, i) => {
      if (i > 0) out[`next_${e.slug}_${i}`] = `${PRAISE_SHORT[i % PRAISE_SHORT.length]} Keyingi qadam: ${st.title}.`
      out[`hint_${e.slug}_${i}`] = `Maslahat: ${st.hint}`
    })
    out[`done_${e.slug}`] = `Ajoyib! Tajriba yakunlandi. ${e.conclusion}`
  }
  out.intro_free = MISC_TEXT.hello_free
  for (let n = 2; n <= 5; n++) out[`score_${n}`] = `Bahoyingiz: ${n}.`
  for (const [id, t] of Object.entries(REACTION_TEXT)) out[`rx_${id}`] = t
  for (const [code, t] of Object.entries(MISTAKE_TEXT)) if (typeof t === 'string') out[`mk_${code}`] = t
  for (const r of Object.values(REAGENTS)) {
    out[`mk_wrong_${r.id}`] = MISTAKE_TEXT.wrong_reagent(r.name.split(' (')[0].toLowerCase())
    out[`grab_${r.id}`] = r.kind === 'liquid' ? `${r.name.split(' (')[0]} shishasini oldingiz.` : r.kind === 'drops' ? `${r.formula} tomizgichini oldingiz.` : `${r.name.split(' (')[0]}ni oldingiz.`
  }
  for (const [k, t] of Object.entries(MISC_TEXT)) out[`misc_${k}`] = t
  return Object.fromEntries(Object.entries(out).map(([k, t]) => [k, speakable(t)]))
}

export { FREE_LAB }
