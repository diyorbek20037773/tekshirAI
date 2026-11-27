// Kimyoviy aralashma modeli — kolbadagi eritma, ionlar, cho'kmalar, gaz va harorat.
// Maqsad: maktab darajasida TO'G'RI natija (stexiometriya, pH, indikator ranglari) va
// grafikaga kerakli ko'rsatkichlar (rang, cho'kma miqdori, pufakchalar tezligi).
import { REAGENTS } from './substances'

const ROOM_T = 22
const WATER = [0.9, 0.95, 1.0]
const lerp = (a, b, t) => a + (b - a) * t
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const EPS = 1e-9

export const PRECIPITATES = {
  CuOH2: { name: 'Cu(OH)₂', color: '#5aa8ff' },
  FeOH3: { name: 'Fe(OH)₃', color: '#8f4317' },
  AgCl:  { name: 'AgCl', color: '#f2f2ee' },
  CuO:   { name: 'CuO', color: '#1b1b1d' },
}

export class Mixture {
  constructor(capacity = 250) {
    this.capacity = capacity
    this.reset()
  }

  reset() {
    this.volumes = {}          // reagent id -> ml
    this.totalVol = 0
    this.ions = { H: 0, OH: 0, HA: 0, Cu: 0, Fe: 0, Ag: 0, Cl: 0, CO3: 0 }
    this.solids = { Zn: 0, Mg: 0, Cu: 0 }   // gramm
    this.granules = { Zn: 0, Mg: 0, Cu: 0 } // vizual bo'lakchalar soni
    this.ppt = { CuOH2: 0, FeOH3: 0, AgCl: 0, CuO: 0 } // mol
    this.pptPeak = { CuOH2: 0 }
    this.drops = { phenolphthalein: 0, methylorange: 0 }
    this.temp = ROOM_T
    this.gasRate = 0           // mol/s (vizual pufakchalar uchun)
    this.gasPulse = 0          // CO2 "portlash" pufakchalari
    this.flags = { pink: false, wasBasic: false, neutral: false }
    this.neutralized = 0       // neytrallangan OH⁻ (mol) — ortiqcha kislotani baholash uchun
    this.seen = new Set()
  }

  get empty() { return this.totalVol < 0.5 && !this.hasSolids }
  get hasSolids() { return Object.values(this.solids).some(g => g > 0.001) }
  get volumeL() { return this.totalVol / 1000 }

  addLiquid(id, ml) {
    const r = REAGENTS[id]
    if (!r || ml <= 0) return []
    this.volumes[id] = (this.volumes[id] || 0) + ml
    this.totalVol += ml
    const L = ml / 1000
    for (const [ion, c] of Object.entries(r.ions || {})) this.ions[ion] += c * L
    // Aralashtirish harorati: qo'shilgan suyuqlik xona haroratida
    const before = this.totalVol - ml
    this.temp = before > 0 ? (this.temp * before + ROOM_T * ml) / this.totalVol : ROOM_T
    return this.resolve()
  }

  addDrops(id, n = 1) {
    const r = REAGENTS[id]
    if (!r?.indicator) return []
    this.drops[r.indicator] += n
    this.volumes[id] = (this.volumes[id] || 0) + 0.05 * n
    this.totalVol += 0.05 * n
    return this.resolve()
  }

  addSolid(id, grams = 0.4, count = 1) {
    const r = REAGENTS[id]
    if (!r || r.kind !== 'solid') return []
    this.solids[id] += grams
    this.granules[id] += count
    return this.resolve()
  }

  // Ionlar orasidagi tez reaksiyalar (darhol sodir bo'ladi)
  resolve() {
    const ev = []
    const i = this.ions
    const p = this.ppt
    const V = Math.max(this.volumeL, EPS)
    const heat = n => { this.temp += (n * 57000) / (V * 1000 * 4.184) } // neytrallanish issiqligi

    // 1) Neytrallanish: H⁺ + OH⁻ → H₂O
    let n = Math.min(i.H, i.OH); i.H -= n; i.OH -= n; heat(n); this.neutralized += n
    n = Math.min(i.HA, i.OH); i.HA -= n; i.OH -= n; heat(n * 0.9); this.neutralized += n

    // 2) Kislota gidroksid/oksid cho'kmalarni eritadi
    if (i.H > EPS) {
      n = Math.min(p.CuOH2, i.H / 2); p.CuOH2 -= n; i.Cu += n; i.H -= 2 * n
      n = Math.min(p.FeOH3, i.H / 3); p.FeOH3 -= n; i.Fe += n; i.H -= 3 * n
      n = Math.min(p.CuO, i.H / 2); p.CuO -= n; i.Cu += n; i.H -= 2 * n
    }

    // 3) Karbonat + kislota → CO₂↑
    n = Math.min(i.CO3, i.H / 2)
    if (n > EPS) { i.CO3 -= n; i.H -= 2 * n; this.gasPulse += n; this.emitOnce(ev, 'co2') }
    n = Math.min(i.CO3, i.HA / 2)
    if (n > EPS) { i.CO3 -= n; i.HA -= 2 * n; this.gasPulse += n * 0.6; this.emitOnce(ev, 'co2') }

    // 4) Cho'kmalar
    n = Math.min(i.Cu, i.OH / 2)
    if (n > EPS) { i.Cu -= n; i.OH -= 2 * n; p.CuOH2 += n; this.pptPeak.CuOH2 = Math.max(this.pptPeak.CuOH2, p.CuOH2); this.emitOnce(ev, 'cuoh2') }
    n = Math.min(i.Fe, i.OH / 3)
    if (n > EPS) { i.Fe -= n; i.OH -= 3 * n; p.FeOH3 += n; this.emitOnce(ev, 'feoh3') }
    n = Math.min(i.Ag, i.Cl)
    if (n > EPS) { i.Ag -= n; i.Cl -= n; p.AgCl += n; this.emitOnce(ev, 'agcl') }

    this.updateIndicatorFlags(ev)
    return ev
  }

  emitOnce(ev, id) {
    if (this.seen.has(id)) return
    this.seen.add(id)
    ev.push({ type: 'reaction', id })
  }

  updateIndicatorFlags(ev) {
    const pH = this.pH
    if (pH == null) return
    if (pH > 9) this.flags.wasBasic = true
    if (this.drops.phenolphthalein > 0) {
      const pink = pH > 8.2
      if (pink && !this.flags.pink) { this.flags.pink = true; ev.push({ type: 'reaction', id: 'pink' }) }
      if (!pink && this.flags.pink) { this.flags.pink = false; ev.push({ type: 'reaction', id: 'pink_off' }) }
    }
    // Ekvivalent nuqta juda keskin (0.01 ml) — shuning uchun ishqoriy muhit tugashi bilan
    // (indikator rangsizlanganda) neytrallangan deb hisoblaymiz; ortiqcha kislota 15% dan oshsa — xato.
    if (this.flags.wasBasic && pH <= 8.5 && !this.flags.neutral) {
      this.flags.neutral = true
      ev.push({ type: 'reaction', id: 'neutral' })
    }
    if (this.flags.neutral && this.ions.H > 0.15 * this.neutralized && !this.seen.has('excess_acid')) {
      this.seen.add('excess_acid')
      ev.push({ type: 'reaction', id: 'excess_acid' })
    }
  }

  // Vaqtga bog'liq jarayonlar: metall erishi, qizdirish, CuO hosil bo'lishi
  tick(dt, { heaterOn = false, heaterTemp = 95 } = {}) {
    const ev = []
    const i = this.ions
    const V = this.volumeL

    // Metall + kislota → H₂↑ (sekin, sirt yuzasiga bog'liq)
    let gas = 0
    if (V > 0) {
      for (const id of ['Zn', 'Mg']) {
        const g = this.solids[id]
        if (g <= 0.0005) continue
        const m = REAGENTS[id].metal
        const strong = clamp(i.H / V)          // mol/L
        const weak = clamp(i.HA / V) * 0.2
        const acidity = strong + weak
        if (acidity <= 1e-4) continue
        const area = Math.pow(g, 2 / 3)
        let n = m.rate * 0.00028 * area * acidity * (1 + Math.max(0, this.temp - ROOM_T) / 30) * dt
        n = Math.min(n, g / m.molar, (i.H + i.HA) / 2)
        if (n <= 0) continue
        this.solids[id] -= n * m.molar
        const fromStrong = Math.min(i.H, 2 * n); i.H -= fromStrong; i.HA = Math.max(0, i.HA - (2 * n - fromStrong))
        gas += n
        if (this.solids[id] < 0.002) { this.solids[id] = 0; this.granules[id] = 0 }
        this.emitOnce(ev, 'h2')
      }
    }
    this.gasRate = dt > 0 ? gas / dt : 0
    this.gasPulse *= Math.exp(-dt * 0.9)

    // Isitgich
    if (heaterOn) {
      const target = Math.min(heaterTemp, V > 0 ? 100 : 160)
      this.temp += (target - this.temp) * (1 - Math.exp(-dt * (V > 0 ? 0.09 : 0.3)))
    } else {
      this.temp += (ROOM_T - this.temp) * (1 - Math.exp(-dt * 0.012))
    }

    // Cu(OH)₂ → CuO + H₂O (qizdirilganda qorayadi)
    if (this.temp > 70 && this.ppt.CuOH2 > EPS) {
      const n = this.ppt.CuOH2 * (1 - Math.exp(-dt * 0.12 * (this.temp - 60) / 30))
      this.ppt.CuOH2 -= n; this.ppt.CuO += n
      if (this.ppt.CuO > 0.25 * (this.pptPeak.CuOH2 || 1)) this.emitOnce(ev, 'cuo')
    }
    return ev
  }

  get pH() {
    const V = this.volumeL
    if (V <= 0.0004) return null
    const i = this.ions
    let pH
    if (i.H > EPS) pH = -Math.log10(i.H / V)
    else if (i.OH > EPS) pH = 14 + Math.log10(i.OH / V)
    else if (i.HA > EPS) pH = 0.5 * (4.76 - Math.log10(i.HA / V))
    else if (i.CO3 > EPS) pH = 11.3
    else pH = 7
    return clamp(pH, 0, 14)
  }

  // Grafika uchun: suyuqlik rangi, shaffofligi, cho'kmalar, pufakchalar
  visual() {
    const V = this.volumeL
    const pH = this.pH
    let col = WATER
    let alpha = 0.22
    if (V > 0) {
      const cCu = this.ions.Cu / V
      if (cCu > 1e-4) { const t = clamp(cCu / 0.22); col = mix3(col, [0.13, 0.52, 0.9], t); alpha = lerp(alpha, 0.72, t) }
      const cFe = this.ions.Fe / V
      if (cFe > 1e-4) { const t = clamp(cFe / 0.12); col = mix3(col, [0.86, 0.56, 0.12], t); alpha = lerp(alpha, 0.7, t) }
      if (this.drops.phenolphthalein > 0 && pH != null && pH > 8.2) {
        const t = clamp((pH - 8.2) / 1.6) * clamp(this.drops.phenolphthalein / 2)
        col = mix3(col, [0.95, 0.16, 0.6], t); alpha = lerp(alpha, 0.78, t)
      }
      if (this.drops.methylorange > 0 && pH != null) {
        const tone = pH < 3.1 ? [0.92, 0.14, 0.12] : pH < 4.4 ? [0.97, 0.45, 0.12] : [0.98, 0.78, 0.18]
        const t = clamp(this.drops.methylorange / 3)
        col = mix3(col, tone, t); alpha = lerp(alpha, 0.75, t)
      }
      const cloud = clamp(this.ppt.CuOH2 / V / 0.06)
      if (cloud > 0) { col = mix3(col, [0.4, 0.68, 0.98], cloud * 0.45); alpha = lerp(alpha, 0.85, cloud * 0.5) }
      const dark = clamp(this.ppt.CuO / V / 0.05)
      if (dark > 0) { col = mix3(col, [0.12, 0.12, 0.14], dark * 0.55); alpha = lerp(alpha, 0.9, dark * 0.6) }
      const brown = clamp(this.ppt.FeOH3 / V / 0.04)
      if (brown > 0) { col = mix3(col, [0.55, 0.26, 0.08], brown * 0.4) }
    }
    const toHex = c => '#' + c.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('')
    const precip = Object.entries(this.ppt)
      .filter(([, mol]) => mol > 2e-5)
      .map(([id, mol]) => ({ id, color: PRECIPITATES[id].color, count: Math.min(320, Math.round(mol * 26000) + 6) }))
    return {
      color: toHex(col),
      opacity: alpha,
      level: this.totalVol,
      precip,
      bubbles: clamp(this.gasRate * 5000 + this.gasPulse * 400, 0, 1),
      steam: clamp((this.temp - 78) / 18),
      boiling: this.temp > 97 && V > 0,
      granules: { ...this.granules },
      pH,
      temp: this.temp,
    }
  }

  summary() {
    const pH = this.pH
    return {
      volumes: { ...this.volumes },
      totalVol: this.totalVol,
      pH,
      temp: this.temp,
      ppt: { ...this.ppt },
      solids: { ...this.solids },
      drops: { ...this.drops },
      pink: this.flags.pink,
      neutral: this.flags.neutral,
      seen: [...this.seen],
    }
  }
}
