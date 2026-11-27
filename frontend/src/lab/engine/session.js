// Tajriba sessiyasi: qadamlar, xatolar, vaqt va baho.
// Toza JS (React'siz) — LabRun uni ref'da saqlaydi va o'zgarishlarni HUD'ga uzatadi.
import { MISTAKE_TEXT, PRAISE } from './experiments'

export function scoreFor(mistakes, completed) {
  if (!completed) return 2
  return Math.max(2, 5 - mistakes)
}

export class LabSession {
  constructor(exp, { assignmentId = null } = {}) {
    this.exp = exp
    this.assignmentId = assignmentId
    this.reset()
  }

  reset() {
    this.stepIndex = 0
    this.doneAt = {}              // step id -> ms
    this.mistakes = []            // {code, text, step, t}
    this.mistakeKeys = new Set()  // bir xil xato bir qadamda takror sanalmaydi
    this.startedAt = Date.now()
    this.finishedAt = null
    this.lastProgressAt = Date.now()
  }

  get completed() { return this.finishedAt != null }
  get currentStep() { return this.exp.steps[this.stepIndex] || null }
  get elapsedSec() { return Math.round(((this.finishedAt || Date.now()) - this.startedAt) / 1000) }
  get score() { return scoreFor(this.mistakes.length, this.completed) }

  // Snapshot bo'yicha qadamlarni tekshiradi. Qaytaradi: yangi bajarilgan qadamlar ro'yxati.
  evaluate(snapshot) {
    if (this.completed) return []
    const advanced = []
    while (this.stepIndex < this.exp.steps.length) {
      const step = this.exp.steps[this.stepIndex]
      let ok = false
      try { ok = !!step.check(snapshot) } catch { ok = false }
      if (!ok) break
      this.doneAt[step.id] = Date.now()
      advanced.push(step)
      this.stepIndex++
      this.lastProgressAt = Date.now()
    }
    if (this.stepIndex >= this.exp.steps.length && !this.finishedAt) this.finishedAt = Date.now()
    return advanced
  }

  // Xato qayd etish. Qaytaradi: matn (yangi xato bo'lsa) yoki null.
  mistake(code, arg) {
    if (this.completed) return null
    const key = `${code}:${this.stepIndex}:${arg || ''}`
    if (this.mistakeKeys.has(key)) return null
    this.mistakeKeys.add(key)
    const t = MISTAKE_TEXT[code]
    const text = typeof t === 'function' ? t(arg) : (t || code)
    this.mistakes.push({ code, text, step: this.currentStep?.id || null, t: this.elapsedSec })
    return text
  }

  // Qat'iy tartib: kelajakdagi qadam reaktivi hozirgi qadamdan oldin ishlatilsa — xato
  checkOrder(reagentId) {
    if (!this.exp.strictOrder || this.completed) return null
    const future = this.exp.steps.slice(this.stepIndex + 1).some(st => st.reagent === reagentId)
    const current = this.currentStep?.reagent === reagentId
    if (future && !current) return this.mistake('order', reagentId)
    return null
  }

  praise() { return PRAISE[Math.floor(Math.random() * PRAISE.length)] }

  result() {
    return {
      experiment_slug: this.exp.slug,
      assignment_id: this.assignmentId,
      score: this.score,
      mistakes: this.mistakes.length,
      duration_sec: this.elapsedSec,
      completed: this.completed,
      details: {
        steps: this.exp.steps.map(st => ({ id: st.id, title: st.title, done: !!this.doneAt[st.id], at: this.doneAt[st.id] ? Math.round((this.doneAt[st.id] - this.startedAt) / 1000) : null })),
        mistakes: this.mistakes,
      },
    }
  }
}
