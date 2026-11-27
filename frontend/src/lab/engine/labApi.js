// Laboratoriya natijalarini serverga yuborish — internet bo'lmasa navbatga yoziladi
// va keyin (online bo'lganda / lab sahifasi ochilganda) avtomatik yuboriladi.

const OUTBOX_KEY = 'labOutbox.v1'
const LOCAL_KEY = 'labLocalResults.v1'   // o'quvchining o'z qurilmasidagi natijalar (oflayn ko'rish uchun)

const readJSON = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb } catch { return fb } }
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* to'lgan/taqiqlangan */ } }

const uuid = () => (crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function getTelegramId() {
  const v = Number(localStorage.getItem('telegramId'))
  return Number.isFinite(v) && v !== 0 ? v : null
}

export function getRole() { return localStorage.getItem('userRole') }
export const isStudentRole = () => ['student', 'parent_student'].includes(getRole())

export function localResults() { return readJSON(LOCAL_KEY, []) }

function rememberLocal(result) {
  const list = localResults()
  list.unshift(result)
  writeJSON(LOCAL_KEY, list.slice(0, 60))
}

export function pendingCount() { return readJSON(OUTBOX_KEY, []).length }

async function post(payload) {
  const r = await fetch('/api/lab/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (r.status >= 400 && r.status < 500) {
    // Ma'lumot xato (o'quvchi topilmadi va h.k.) — qayta yuborishning foydasi yo'q
    const msg = await r.json().catch(() => ({}))
    const err = new Error(msg.detail || `HTTP ${r.status}`)
    err.permanent = true
    throw err
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

// Natijani yuboradi. Qaytaradi: { status: 'sent' | 'queued' | 'local', error? }
export async function submitResult(result) {
  const payload = { ...result, client_id: uuid(), finished_at: new Date().toISOString() }
  rememberLocal({ ...payload, saved_at: Date.now() })

  const telegramId = getTelegramId()
  if (!telegramId || !isStudentRole()) return { status: 'local' } // o'qituvchi/mehmon — faqat mashq
  payload.telegram_id = telegramId

  if (!navigator.onLine) { enqueue(payload); return { status: 'queued' } }
  try {
    await post(payload)
    return { status: 'sent' }
  } catch (e) {
    if (e.permanent) return { status: 'local', error: e.message }
    enqueue(payload)
    return { status: 'queued' }
  }
}

function enqueue(payload) {
  const box = readJSON(OUTBOX_KEY, [])
  box.push(payload)
  writeJSON(OUTBOX_KEY, box.slice(-100))
}

let flushing = false
export async function flushOutbox() {
  if (flushing || !navigator.onLine) return 0
  flushing = true
  let sent = 0
  try {
    const box = readJSON(OUTBOX_KEY, [])
    const keep = []
    for (const item of box) {
      try { await post(item); sent++ }
      catch (e) { if (!e.permanent) keep.push(item) }
    }
    writeJSON(OUTBOX_KEY, keep)
  } finally { flushing = false }
  return sent
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flushOutbox() })
}

export async function fetchStudentAttempts() {
  const tid = getTelegramId()
  if (!tid) return []
  try {
    const r = await fetch(`/api/lab/attempts/student?telegram_id=${tid}`)
    if (r.ok) return await r.json()
  } catch { /* oflayn */ }
  return []
}

export async function fetchLabAssignments() {
  const tid = getTelegramId()
  if (!tid) return []
  try {
    const r = await fetch(`/api/assignments/student?telegram_id=${tid}`)
    if (r.ok) {
      const list = await r.json()
      const labOnly = Array.isArray(list) ? list.filter(a => a.lab_experiment) : []
      writeJSON('labAssignmentsCache.v1', labOnly)
      return labOnly
    }
  } catch { /* oflayn */ }
  return readJSON('labAssignmentsCache.v1', [])
}
