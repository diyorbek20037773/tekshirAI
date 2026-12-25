// "Xatodan xotiraga" API (backend/api/quiz.py). Every call returns parsed JSON or throws an Error
// with a friendly Uzbek message — the page never shows raw server text.

const FRIENDLY = "Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring."

async function post(url, body, timeoutMs = 45000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : FRIENDLY)
    return data
  } catch (e) {
    if (e.name === 'AbortError') throw new Error("Javob kutish uzoq cho'zildi. Qayta urinib ko'ring.")
    if (e instanceof TypeError) throw new Error(FRIENDLY)
    throw e
  } finally {
    clearTimeout(t)
  }
}

export const getTelegramId = () => Number(localStorage.getItem('telegramId') || 0)

export const startQuiz = (subject, topic) =>
  post('/api/quiz/start', { telegram_id: getTelegramId(), subject, topic: topic || null }, 40000)

export const submitQuiz = (attemptId, answers) =>
  post(`/api/quiz/${attemptId}/submit`, { telegram_id: getTelegramId(), answers })

export const fetchMnemonics = (attemptId) =>
  post(`/api/quiz/${attemptId}/mnemonics`, { telegram_id: getTelegramId() }, 40000)

export const submitRetry = (attemptId, answers) =>
  post(`/api/quiz/${attemptId}/retry`, { telegram_id: getTelegramId(), answers })

export async function fetchHistory(limit = 5) {
  try {
    const res = await fetch(`/api/quiz/history?telegram_id=${getTelegramId()}&limit=${limit}`)
    return res.ok ? await res.json() : []
  } catch {
    return []
  }
}

// Same formula as backend quiz_service.answer_points (server re-grades; this is for instant feedback)
export function answerPoints(isCorrect, timeMs, streak, limitS = 20) {
  if (!isCorrect) return 0
  const limit = limitS * 1000
  const t = Math.min(Math.max(timeMs, 0), limit)
  return 500 + Math.round(500 * (1 - t / limit)) + 100 * Math.min(Math.max(streak - 1, 0), 5)
}

export function haptic(kind) {
  try {
    const tg = window.Telegram?.WebApp
    // Outside Telegram the SDK reports version 6.0 and only logs warnings
    if (!tg?.HapticFeedback || !tg.isVersionAtLeast?.('6.1')) return
    const h = tg.HapticFeedback
    if (kind === 'success' || kind === 'error') h.notificationOccurred(kind)
    else h.impactOccurred('light')
  } catch { /* not in Telegram */ }
}

export const SUBJECTS = [
  { key: 'biologiya', label: 'Biologiya', emoji: '🌿', topics: ['Hujayra', 'Odam anatomiyasi', "O'simliklar", 'Mitoz'] },
  { key: 'tarix', label: 'Tarix', emoji: '🏛️', topics: ['Amir Temur davri', 'Buyuk allomalar', "Mustaqil O'zbekiston"] },
  { key: 'geografiya', label: 'Geografiya', emoji: '🗺️', topics: ["O'zbekiston tabiati", 'Materiklar va okeanlar', "Daryolar va ko'llar"] },
  { key: 'kimyo', label: 'Kimyo', emoji: '🧪', topics: ['Kimyoviy elementlar', 'Kislota va ishqorlar', 'Havo tarkibi'] },
  { key: 'ingliz tili', label: 'Ingliz tili', emoji: '🇬🇧', topics: ['Past Simple', 'Artikllar', 'Sifat darajalari', "So'z boyligi"] },
]

export const MNEMONIC_TYPES = {
  qisqartma: 'Qisqartma',
  ibora: 'Kulgili ibora',
  hikoya: 'Qisqa hikoya',
  tasavvur: 'Tasavvur qiling',
}
