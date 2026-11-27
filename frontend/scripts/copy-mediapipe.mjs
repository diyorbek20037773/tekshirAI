// MediaPipe Tasks WASM fayllarini public/ ga ko'chiradi — CDN'siz, oflayn ishlashi uchun.
// `npm run dev` / `npm run build` dan oldin avtomatik ishga tushadi (predev/prebuild).
import { cpSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const dst = join(root, 'public', 'mediapipe', 'wasm')

if (!existsSync(src)) {
  console.error('[copy-mediapipe] topilmadi:', src, '— avval `npm install` qiling')
  process.exit(1)
}
mkdirSync(dst, { recursive: true })
cpSync(src, dst, { recursive: true })
console.log('[copy-mediapipe] WASM ->', dst)
