// Subjects are stored lowercase in the DB ("matematika", "ona tili").
// These helpers make display and lookups case-insensitive.

// "ona tili" -> "Ona tili"; null/empty -> fallback
export function displaySubject(subject, fallback = '') {
  if (!subject || typeof subject !== 'string') return fallback
  const s = subject.trim()
  if (!s) return fallback
  return s.charAt(0).toLocaleUpperCase('uz') + s.slice(1)
}

// Case-insensitive key lookup in a { 'Matematika': ... } map
export function lookupSubject(map, subject) {
  if (!subject || !map) return undefined
  if (map[subject]) return map[subject]
  const lower = String(subject).trim().toLowerCase()
  const key = Object.keys(map).find(k => k.toLowerCase() === lower)
  return key ? map[key] : undefined
}
