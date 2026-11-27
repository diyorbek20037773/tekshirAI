// "Anytime, anywhere": laboratoriya fayllarini oldindan keshga yuklash.
// Service worker /mediapipe/* ni CacheFirst bilan saqlaydi (vite.config.js) — bu yerda
// biz ularni bir marta so'rab, keshga tushishini ta'minlaymiz va holatini tekshiramiz.

export const OFFLINE_ASSETS = [
  '/mediapipe/wasm/vision_wasm_internal.js',
  '/mediapipe/wasm/vision_wasm_internal.wasm',
  '/mediapipe/wasm/vision_wasm_nosimd_internal.js',
  '/mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
  '/mediapipe/models/hand_landmarker.task',
  '/mediapipe/models/blaze_face_short_range.tflite',
  '/lab-hands/left.glb',
  '/lab-hands/right.glb',
]

const CACHE = 'mediapipe-v1'

export const swActive = () => typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller

export async function offlineStatus() {
  if (!('caches' in window)) return { supported: false, ready: 0, total: OFFLINE_ASSETS.length }
  try {
    const c = await caches.open(CACHE)
    let ready = 0
    for (const u of OFFLINE_ASSETS) if (await c.match(u)) ready++
    return { supported: swActive(), ready, total: OFFLINE_ASSETS.length }
  } catch {
    return { supported: false, ready: 0, total: OFFLINE_ASSETS.length }
  }
}

// Ovozli kliplar ro'yxati (public/lab-voice/manifest.json)
async function voiceAssets() {
  try {
    const r = await fetch('/lab-voice/manifest.json', { cache: 'reload' })
    if (!r.ok) return []
    const m = await r.json()
    return ['/lab-voice/manifest.json', ...Object.values(m).map(f => '/lab-voice/' + f)]
  } catch { return [] }
}

// Fayllarni yuklab keshga yozadi. onProgress(done, total)
export async function prepareOffline(onProgress) {
  let done = 0
  const assets = [...OFFLINE_ASSETS, ...(await voiceAssets())]
  const total = assets.length
  const c = 'caches' in window ? await caches.open(CACHE) : null
  for (const u of assets) {
    try {
      const hit = c && await c.match(u)
      if (!hit) {
        const r = await fetch(u, { cache: 'reload' })
        // SW bo'lmasa (masalan Telegram ichida) o'zimiz keshga yozamiz
        if (r.ok && c) await c.put(u, r.clone())
      }
    } catch { /* tarmoq yo'q — keyingisi */ }
    done++
    onProgress?.(done, total)
  }
  return offlineStatus()
}
