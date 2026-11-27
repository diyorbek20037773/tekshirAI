// Kod bilan chiziladigan teksturalar (canvas) — tashqi rasm/shrift fayllari yo'q, oflayn ishlaydi.
import * as THREE from 'three'

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif'
const cache = new Map()

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')]
}

function toTexture(c, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = aniso
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]) }
  t.needsUpdate = true
  return t
}

const memo = (key, fn) => { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key) }

function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}

// Pol plitkalari (yorug' kulrang, mayda tekstura bilan)
export const floorTexture = () => memo('floor', () => {
  const [c, g] = canvas(1024, 1024)
  const n = 4, s = 1024 / n
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 226 + Math.round(Math.random() * 10)
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`
    g.fillRect(x * s, y * s, s, s)
    for (let k = 0; k < 900; k++) {
      const a = Math.random() * 0.05
      g.fillStyle = `rgba(90,100,120,${a})`
      g.fillRect(x * s + Math.random() * s, y * s + Math.random() * s, 2, 2)
    }
  }
  g.strokeStyle = 'rgba(150,160,175,0.9)'; g.lineWidth = 4
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 1024); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(1024, i * s); g.stroke() }
  return toTexture(c, { repeat: [6, 6] })
})

// Olti burchakli devor plitkasi (laboratoriya aksent devori)
export const hexWallTexture = () => memo('hexwall', () => {
  const [c, g] = canvas(512, 512)
  g.fillStyle = '#eef2f7'; g.fillRect(0, 0, 512, 512)
  const r = 32, h = Math.sqrt(3) * r
  g.strokeStyle = 'rgba(160,175,195,0.55)'; g.lineWidth = 3
  for (let row = -1; row < 512 / h + 1; row++) for (let col = -1; col < 512 / (1.5 * r) + 1; col++) {
    const cx = col * 1.5 * r, cy = row * h + (col % 2 ? h / 2 : 0)
    g.beginPath()
    for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; g[k ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)) }
    g.closePath(); g.stroke()
  }
  return toTexture(c, { repeat: [3, 2] })
})

// Reaktiv shishasi yorlig'i
export function labelTexture({ formula, name, conc, accent = '#1e6fd9' }) {
  return memo(`label:${formula}:${conc}:${accent}`, () => {
    const [c, g] = canvas(512, 512)
    g.fillStyle = '#fbfcfd'; g.fillRect(0, 0, 512, 512)
    g.fillStyle = accent; g.fillRect(0, 0, 512, 64); g.fillRect(0, 448, 512, 64)
    g.fillStyle = '#ffffff'; g.font = `700 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('TekshirAI LAB', 256, 33)
    g.fillStyle = '#0f172a'
    const fs = formula.length > 8 ? 78 : 118
    g.font = `800 ${fs}px ${FONT}`
    g.fillText(formula, 256, 210)
    g.fillStyle = '#334155'; g.font = `600 40px ${FONT}`
    g.fillText(name.length > 18 ? name.slice(0, 18) + '…' : name, 256, 312)
    if (conc) { g.fillStyle = accent; g.font = `800 48px ${FONT}`; g.fillText(conc, 256, 380) }
    return toTexture(c)
  })
}

// Analog o'lchov asbobi shkalasi (ampermetr/voltmetr)
export function gaugeTexture({ letter, max, unit, color = '#e11d48' }) {
  return memo(`gauge:${letter}:${max}`, () => {
    const [c, g] = canvas(512, 512)
    const grd = g.createRadialGradient(256, 300, 40, 256, 300, 300)
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#e8edf3')
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512)
    const cx = 256, cy = 330, R = 210
    g.lineWidth = 6; g.strokeStyle = '#1f2937'
    g.beginPath(); g.arc(cx, cy, R, Math.PI * 1.15, Math.PI * 1.85); g.stroke()
    g.textAlign = 'center'; g.textBaseline = 'middle'
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * (1.15 + 0.7 * k / 10)
      const r1 = R, r2 = k % 5 === 0 ? R - 34 : R - 20
      g.lineWidth = k % 5 === 0 ? 6 : 3
      g.beginPath(); g.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); g.lineTo(cx + r2 * Math.cos(a), cy + r2 * Math.sin(a)); g.stroke()
      if (k % 2 === 0) {
        g.fillStyle = '#111827'; g.font = `700 30px ${FONT}`
        const v = (max * k / 10)
        g.fillText(Number.isInteger(v) ? v : v.toFixed(1), cx + (R - 62) * Math.cos(a), cy + (R - 62) * Math.sin(a))
      }
    }
    g.fillStyle = color; g.font = `900 120px ${FONT}`; g.fillText(letter, cx, 420)
    g.fillStyle = '#475569'; g.font = `600 34px ${FONT}`; g.fillText(unit, cx, 476)
    return toTexture(c)
  })
}

// Yangilanadigan raqamli displey (isitgich harorati, sekundomer, LCD)
export class DisplayTexture {
  constructor({ w = 256, h = 96, bg = '#0b1220', fg = '#5eead4', font = 64 } = {}) {
    const [c, g] = canvas(w, h)
    this.c = c; this.g = g; this.bg = bg; this.fg = fg; this.font = font; this.text = null
    this.texture = toTexture(c)
  }
  set(text, fg = this.fg) {
    if (text === this.text && fg === this.lastFg) return
    this.text = text; this.lastFg = fg
    const { g, c } = this
    g.fillStyle = this.bg; g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = fg; g.font = `700 ${this.font}px "Consolas", "Courier New", monospace`
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.shadowColor = fg; g.shadowBlur = 12
    g.fillText(text, c.width / 2, c.height / 2 + 2)
    g.shadowBlur = 0
    this.texture.needsUpdate = true
  }
  dispose() { this.texture.dispose() }
}

// Laboratoriya doskasi (reaksiya tenglamasi va qadamlar)
export class BoardTexture {
  constructor() {
    const [c, g] = canvas(1536, 768)
    this.c = c; this.g = g
    this.texture = toTexture(c)
    this.key = null
  }
  draw({ title, equation, equation2, lines = [], footer }) {
    const key = JSON.stringify([title, equation, equation2, lines, footer])
    if (key === this.key) return
    this.key = key
    const { g, c } = this
    const grd = g.createLinearGradient(0, 0, 0, c.height)
    grd.addColorStop(0, '#0f3d2e'); grd.addColorStop(1, '#0b2f24')
    g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height)
    for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 3, 1) }
    g.fillStyle = '#fde68a'; g.font = `800 64px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'top'
    g.fillText(title || '', 60, 44)
    g.strokeStyle = 'rgba(253,230,138,0.5)'; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 130); g.lineTo(c.width - 60, 130); g.stroke()
    let y = 160
    if (equation) {
      roundRect(g, 54, y, c.width - 108, 110, 18); g.fillStyle = 'rgba(16,185,129,0.18)'; g.fill()
      g.strokeStyle = 'rgba(110,231,183,0.7)'; g.lineWidth = 3; g.stroke()
      g.fillStyle = '#ecfeff'; g.font = `800 62px ${FONT}`; g.fillText(equation, 84, y + 24); y += 130
    }
    if (equation2) { g.fillStyle = '#a7f3d0'; g.font = `700 48px ${FONT}`; g.fillText(equation2, 84, y); y += 70 }
    g.font = `600 42px ${FONT}`
    for (const ln of lines.slice(0, 6)) {
      g.fillStyle = ln.done ? '#86efac' : ln.active ? '#ffffff' : 'rgba(255,255,255,0.55)'
      const mark = ln.done ? '✔' : ln.active ? '▶' : '•'
      const text = `${mark}  ${ln.text}`
      g.fillText(text.length > 60 ? text.slice(0, 60) + '…' : text, 84, y); y += 62
    }
    if (footer) { g.fillStyle = '#fca5a5'; g.font = `700 40px ${FONT}`; g.fillText(footer, 84, c.height - 80) }
    this.texture.needsUpdate = true
  }
  dispose() { this.texture.dispose() }
}

// Davriy jadval plakati (soddalashtirilgan, dekor uchun)
export const posterTexture = () => memo('poster', () => {
  const [c, g] = canvas(1024, 640)
  g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 1024, 640)
  g.fillStyle = '#0f172a'; g.font = `800 44px ${FONT}`; g.textAlign = 'center'; g.fillText('Kimyoviy elementlar davriy jadvali', 512, 56)
  const layout = [
    [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1],
    [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  ]
  const sym = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ')
  const palette = ['#fca5a5', '#fdba74', '#fde68a', '#bef264', '#86efac', '#67e8f9', '#93c5fd', '#c4b5fd', '#f9a8d4']
  const cw = 52, ch = 66, ox = (1024 - 18 * cw) / 2, oy = 92
  let k = 0
  layout.forEach((row, r) => row.forEach((on, col) => {
    if (!on) return
    const x = ox + col * cw, y = oy + r * ch
    g.fillStyle = palette[(col + r) % palette.length]
    roundRect(g, x + 2, y + 2, cw - 4, ch - 4, 6); g.fill()
    g.fillStyle = '#0f172a'; g.font = `700 22px ${FONT}`; g.fillText(sym[k] || '', x + cw / 2, y + 40)
    g.font = `500 11px ${FONT}`; g.fillText(String(k + 1), x + cw / 2, y + 16)
    k++
  }))
  return toTexture(c)
})

// Deraza tashqarisi — osmon, quyosh nuri va uzoqdagi daraxtlar/binolar
export const skyTexture = () => memo('sky', () => {
  const [c, g] = canvas(1024, 512)
  const grd = g.createLinearGradient(0, 0, 0, 512)
  grd.addColorStop(0, '#7cc4ff'); grd.addColorStop(0.6, '#cfeaff'); grd.addColorStop(1, '#f1f7ff')
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 512)
  for (let k = 0; k < 6; k++) {
    g.fillStyle = 'rgba(255,255,255,0.75)'
    const x = Math.random() * 1024, y = 60 + Math.random() * 140
    for (let j = 0; j < 6; j++) { g.beginPath(); g.ellipse(x + j * 26, y + Math.sin(j) * 8, 46, 22, 0, 0, Math.PI * 2); g.fill() }
  }
  g.fillStyle = '#9fb8cc'
  for (let x = 0; x < 1024; x += 70) { const h = 80 + Math.random() * 120; g.fillRect(x, 512 - 120 - h, 56, h + 120) }
  g.fillStyle = '#5f9e6e'
  for (let x = -20; x < 1044; x += 38) { g.beginPath(); g.ellipse(x, 470, 46, 70 + Math.random() * 30, 0, 0, Math.PI * 2); g.fill() }
  return toTexture(c)
})

// Yumshoq dumaloq sprite (bug', yorug'lik)
export const softSprite = () => memo('soft', () => {
  const [c, g] = canvas(128, 128)
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128)
  return toTexture(c, { srgb: false })
})

// Rezistor rangli halqalari
export function resistorTexture(bands) {
  return memo(`res:${bands.join()}`, () => {
    const [c, g] = canvas(256, 64)
    g.fillStyle = '#e9d8b4'; g.fillRect(0, 0, 256, 64)
    const xs = [70, 104, 138, 196]
    bands.forEach((b, i) => { g.fillStyle = b; g.fillRect(xs[i], 0, 18, 64) })
    return toTexture(c)
  })
}

// Teri detallari (g'ovaklar, mayda ajinlar, rang notekisligi) — qo'l modelini "multik"dan haqiqiyga yaqinlashtiradi
function valueNoise(size, cells, seed = 1) {
  let s = seed
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const grid = Array.from({ length: (cells + 1) * (cells + 1) }, rnd)
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gx = (x / size) * cells, gy = (y / size) * cells
    const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const g = (a, b) => grid[(b % cells) * (cells + 1) + (a % cells)]
    const top = g(ix, iy) + (g(ix + 1, iy) - g(ix, iy)) * sx
    const bot = g(ix, iy + 1) + (g(ix + 1, iy + 1) - g(ix, iy + 1)) * sx
    out[y * size + x] = top + (bot - top) * sy
  }
  return out
}

export const skinTextures = () => memo('skin', () => {
  const N = 512
  const h = new Float32Array(N * N)
  const layers = [[64, 0.5, 3], [128, 0.3, 7], [256, 0.2, 11]]
  for (const [cells, amp, seed] of layers) { const n = valueNoise(N, cells, seed); for (let i = 0; i < h.length; i++) h[i] += n[i] * amp }
  // g'ovaklar
  for (let k = 0; k < 9000; k++) { const x = (Math.random() * N) | 0, y = (Math.random() * N) | 0; h[y * N + x] -= 0.9 }
  // mayda ajinlar (ko'ndalang chiziqlar)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] += Math.sin(y * 0.9 + Math.sin(x * 0.05) * 3) * 0.06
  const [cn, gn] = canvas(N, N)
  const img = gn.createImageData(N, N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x
    const l = h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)]
    const u = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x]
    const nx = -l * 1.4, ny = -u * 1.4, nz = 1
    const len = Math.hypot(nx, ny, nz)
    img.data[i * 4] = (nx / len * 0.5 + 0.5) * 255
    img.data[i * 4 + 1] = (ny / len * 0.5 + 0.5) * 255
    img.data[i * 4 + 2] = (nz / len * 0.5 + 0.5) * 255
    img.data[i * 4 + 3] = 255
  }
  gn.putImageData(img, 0, 0)
  const normal = toTexture(cn, { srgb: false, repeat: [3, 3] })
  // rang: oq-pushti asos + qizg'ish dog'lar (qon tomirlari ostidagi rang notekisligi)
  const [cc, gc] = canvas(N, N)
  const im2 = gc.createImageData(N, N)
  const red = valueNoise(N, 16, 23)
  for (let i = 0; i < N * N; i++) {
    const v = 0.94 + (h[i] - 0.5) * 0.08
    const r = red[i]
    im2.data[i * 4] = Math.min(255, 255 * v)
    im2.data[i * 4 + 1] = Math.min(255, 255 * v * (0.97 - r * 0.06))
    im2.data[i * 4 + 2] = Math.min(255, 255 * v * (0.96 - r * 0.08))
    im2.data[i * 4 + 3] = 255
  }
  gc.putImageData(im2, 0, 0)
  const color = toTexture(cc, { repeat: [2, 2] })
  return { normal, color }
})
