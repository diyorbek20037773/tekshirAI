// Grafika sifati darajalari — kuchsiz qurilmalarda ham silliq ishlashi uchun.
export const QUALITY = {
  high:   { label: 'Yuqori', dpr: [1, 2], shadows: true, shadowMap: 2048, glass: 'physical', post: 'full', envRes: 256 },
  medium: { label: "O'rta", dpr: [1, 1.5], shadows: true, shadowMap: 1024, glass: 'physical', post: 'bloom', envRes: 128 },
  low:    { label: 'Past', dpr: [0.8, 1], shadows: false, shadowMap: 512, glass: 'simple', post: 'none', envRes: 64 },
}

export function detectQuality() {
  try {
    const saved = localStorage.getItem('labQuality')
    if (saved && QUALITY[saved]) return saved
  } catch { /* */ }
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  const cores = navigator.hardwareConcurrency || 4
  const mem = navigator.deviceMemory || 4
  if (mobile) return cores >= 8 && mem >= 6 ? 'medium' : 'low'
  if (cores <= 4 || mem <= 4) return 'medium'
  return 'high'
}

export function saveQuality(q) { try { localStorage.setItem('labQuality', q) } catch { /* */ } }
