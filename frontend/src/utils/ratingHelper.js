/**
 * Rating modal ko'rsatish chastotasi boshqaruvi.
 * Foydalanuvchi haftada 1 marta baholash so'rovini ko'radi.
 */

const LAST_SHOWN_KEY = 'ratingLastShown'
const INTERVAL_DAYS = 7  // Haftada 1 marta

/**
 * Rating modalni ko'rsatish kerakmi tekshirish.
 * @returns {boolean} True — ko'rsatish kerak, False — o'tkazib yuborish
 */
export function shouldShowRating() {
  try {
    const last = localStorage.getItem(LAST_SHOWN_KEY)
    if (!last) return true  // Hech qachon ko'rinmagan
    const lastMs = parseInt(last, 10)
    if (isNaN(lastMs)) return true
    const daysSince = (Date.now() - lastMs) / (1000 * 60 * 60 * 24)
    return daysSince >= INTERVAL_DAYS
  } catch {
    return true
  }
}

/**
 * Rating ko'rsatilgan vaqtni qayd qilish (keyingi safar haftadan keyin ko'rinadi).
 */
export function markRatingShown() {
  try {
    localStorage.setItem(LAST_SHOWN_KEY, String(Date.now()))
  } catch {}
}
