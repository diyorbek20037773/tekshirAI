// Boshqaruv tizimlari (Canvas ichida): qo'l -> kursor, sichqoncha -> kursor, ushlash/bosish, kamera.
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useLabStore, BENCH_Y, CARRY_Y } from '../input/store'

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0))

const PINCH_ON = 0.32   // kaft o'lchamiga nisbatan
const PINCH_OFF = 0.52  // gisterezis — qo'l qaltirasa ham obyekt tushib ketmaydi
const LOST_MS = 260

// ── Qo'l kuzatuvi -> kursorlar ──────────────────────────────────────────────
// Rejimlar:
//   'table'    — stol ustida ishlash: kadrda qo'l yuqori/past -> stol bo'ylab oldinga/orqaga,
//                kameraga yaqinlashtirish -> qo'l pastga (buyumga) tushadi. Kamera oldida eng qulay.
//   'vertical' — mayatnik kabi tik tajribalar: kadrda yuqori/past -> balandlik.
// Koordinatalar kadr nisbatiga (16:9 / 4:3) to'g'rilanadi — aks holda qo'l eniga cho'ziladi.
export function HandInput({ workArea = { mode: 'table', x: 0.72, zNear: 0.22, zFar: -0.36, yLow: 0.07, yHigh: 0.26 } }) {
  const store = useLabStore()
  const target = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => { store.settings.handMode = workArea.mode || 'table' }, [store, workArea.mode])
  useFrame((_, dt) => {
    const now = performance.now()
    const A = store.vision.aspect || 4 / 3
    const hands = store.vision.hands || []
    // barqaror slot: ekran bo'yicha chapdagi qo'l -> 0, o'ngdagi -> 1
    const sorted = [...hands].sort((a, b) => (1 - a.lm[0].x) - (1 - b.lm[0].x))
    let slots = [sorted[0] || null, sorted[1] || null]
    // Bitta qo'l qolsa va u avval 1-slotda obyekt ushlab turgan bo'lsa — o'sha slotda qoldiramiz
    if (sorted.length === 1 && store.cursors[1].holding && !store.cursors[0].holding) slots = [null, sorted[0]]
    const P = (p) => ({ x: p.x * A, y: p.y, z: (p.z || 0) * A }) // izotrop birliklar (kadr balandligi = 1)

    store.cursors.forEach((c, i) => {
      const h = slots[i]
      if (h) {
        const lm = h.lm
        const w = P(lm[0]), m9 = P(lm[9]), t4 = P(lm[4]), i8 = P(lm[8])
        const palm = Math.max(d3(w, m9), 0.02)          // kaft uzunligi (musht qilganda o'zgarmaydi)
        const pinchD = d3(t4, i8) / palm
        if (c.pinch) { if (pinchD > PINCH_OFF) c.pinch = false }
        else if (pinchD < PINCH_ON) c.pinch = true
        c.pinchStrength = clamp(1 - (pinchD - PINCH_ON * 0.6) / (PINCH_OFF - PINCH_ON * 0.6))
        const ax = (lm[4].x + lm[8].x) / 2, ay = (lm[4].y + lm[8].y) / 2
        const sx = 1 - ax // ko'zgu (selfie): o'ngga harakat -> o'ngga
        const depth = clamp((palm - 0.11) / 0.16) // 0 — uzoq, 1 — kameraga yaqin
        const X = lerp(-workArea.x, workArea.x, clamp((sx - 0.12) / 0.76))
        if ((workArea.mode || 'table') === 'table') {
          target.set(
            X,
            BENCH_Y + lerp(workArea.yHigh, workArea.yLow, depth),
            lerp(workArea.zFar, workArea.zNear, clamp((ay - 0.15) / 0.65)),
          )
        } else {
          target.set(
            X,
            BENCH_Y + lerp(workArea.yHigh, workArea.yLow, clamp((ay - 0.12) / 0.72)),
            lerp(workArea.zNear, workArea.zFar, depth),
          )
        }
        if (c.source !== 'hand' || !c.active) c.pos.copy(target)
        const k = 1 - Math.exp(-dt * (c.holding ? 12 : 18))
        c.pos.lerp(target, k)
        c.active = true
        c.source = 'hand'
        c.planar = false
        c.landmarks = lm
        c.handed = h.handed
        c.handSize = palm
        c.lastSeen = now
      } else if (c.source === 'hand' && now - c.lastSeen > LOST_MS) {
        c.active = false
        c.pinch = false
        c.landmarks = null
        c.source = 'none'
      }
    })
  }, -3)
  return null
}

// ── Sichqoncha / sensor ekran -> kursor (kamera bo'lmasa yoki qo'l ko'rinmasa) ─
export function PointerInput() {
  const store = useLabStore()
  const { gl, camera } = useThree()
  const ray = useMemo(() => new THREE.Raycaster(), [])
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const hit = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const el = gl.domElement
    const m = store.mouse
    let lookDrag = null
    const setNdc = e => {
      const r = el.getBoundingClientRect()
      m.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      m.stamp = performance.now()
    }
    const onMove = e => {
      setNdc(e); m.inside = true
      if (lookDrag) {
        store.look.manualYaw = clamp(lookDrag.yaw - (e.clientX - lookDrag.x) * 0.004, -0.9, 0.9)
        store.look.manualPitch = clamp(lookDrag.pitch - (e.clientY - lookDrag.y) * 0.003, -0.35, 0.3)
      }
    }
    const onDown = e => {
      setNdc(e); m.inside = true
      if (e.button === 2 || e.button === 1) {
        lookDrag = { x: e.clientX, y: e.clientY, yaw: store.look.manualYaw || 0, pitch: store.look.manualPitch || 0 }
        return
      }
      m.down = true
      try { el.setPointerCapture(e.pointerId) } catch { /* */ }
    }
    const onUp = e => {
      if (e.button === 2 || e.button === 1) { lookDrag = null; return }
      m.down = false
      try { el.releasePointerCapture(e.pointerId) } catch { /* */ }
    }
    const onLeave = e => { if (e.pointerType === 'mouse' && !m.down) m.inside = false }
    const onCtx = e => e.preventDefault()
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('contextmenu', onCtx)
    el.style.touchAction = 'none'
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('contextmenu', onCtx)
    }
  }, [gl, store])

  useFrame(() => {
    const c = store.cursors[0]
    const anyHand = store.cursors.some(k => k.source === 'hand' && k.active)
    if (anyHand) return
    const m = store.mouse
    if (!m.inside) {
      if (c.source === 'mouse') { c.active = false; c.pinch = false; c.source = 'none' }
      return
    }
    // xz doim stol tekisligidan (ko'rsatgich ostidagi nuqta); ushlanganda faqat balandlik ko'tariladi
    ray.setFromCamera(m.ndc, camera)
    plane.constant = -(BENCH_Y + 0.05)
    if (ray.ray.intersectPlane(plane, hit)) {
      hit.x = clamp(hit.x, -1.1, 1.1); hit.z = clamp(hit.z, -0.5, 0.42)
      hit.y = c.holding ? CARRY_Y : BENCH_Y + 0.05
      c.pos.lerp(hit, c.source === 'mouse' ? 0.6 : 1)
    }
    c.active = true
    c.source = 'mouse'
    c.planar = true
    c.pinch = m.down
    c.pinchStrength = m.down ? 1 : 0
    c.landmarks = null
  }, -3)
  return null
}

// ── Ushlash va bosish ───────────────────────────────────────────────────────
const tmp = new THREE.Vector3()
const ndc = new THREE.Vector3()
export function InteractionSystem() {
  const store = useLabStore()
  const { camera, size } = useThree()
  useFrame(() => {
    const aspect = size.width / Math.max(1, size.height)
    for (const o of store.objects.values()) o.hovered = false
    for (const c of store.cursors) {
      if (!c.active) {
        if (c.holding) release(store, c)
        c.pinchPrev = false
        c.hover = null
        continue
      }
      // eng yaqin obyekt
      let best = null, bestD = Infinity
      if (!c.holding) {
        for (const o of store.objects.values()) {
          if (o.disabled || (!o.grabbable && !o.pressable)) continue
          if (o.grabbable && o.held != null) continue
          const p = o.getPos(tmp)
          let dist, limit
          if (c.planar) {
            // Sichqoncha/sensor: obyekt ekranda qayerda ko'rinsa — o'sha yerdan tanlanadi
            ndc.copy(p).project(camera)
            dist = Math.hypot((ndc.x - store.mouse.ndc.x) * aspect, ndc.y - store.mouse.ndc.y)
            limit = 0.11 * (o.radius / 0.06)
          } else {
            const dx = c.pos.x - p.x, dz = c.pos.z - p.z
            dist = Math.hypot(dx, dz) + Math.abs(c.pos.y - p.y) * 0.45
            limit = o.radius
          }
          const score = dist / limit - o.priority * 0.05
          if (dist < limit && score < bestD) { best = o; bestD = score }
        }
      }
      c.hover = best?.id || null
      if (best) best.hovered = true
      const edge = c.pinch && !c.pinchPrev
      if (edge && best && !c.holding) {
        if (best.grabbable) { best.held = c.id; c.holding = best.id; best.onGrab?.(c) }
        else if (best.pressable) best.onPress?.(c)
      }
      if (!c.pinch && c.holding) release(store, c)
      c.pinchPrev = c.pinch
    }
  }, -2)
  return null
}

function release(store, c) {
  const o = store.objects.get(c.holding)
  if (o) { o.held = null; o.onRelease?.(c) }
  c.holding = null
}

// ── Kamera: bosh burilishi + sichqoncha (o'ng tugma) + klaviatura ─────────
export function CameraRig({ position = [0, 1.4, 0.92], target = [0, 0.97, -0.1] }) {
  const store = useLabStore()
  const { camera } = useThree()
  const base = useMemo(() => new THREE.Vector3(...position), [position[0], position[1], position[2]]) // eslint-disable-line
  const tgt = useMemo(() => new THREE.Vector3(...target), [target[0], target[1], target[2]]) // eslint-disable-line
  const dir = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    store.look.manualYaw = 0; store.look.manualPitch = 0
    const onKey = e => {
      if (e.target?.tagName === 'INPUT') return
      if (e.key === 'ArrowLeft') store.look.manualYaw = clamp((store.look.manualYaw || 0) + 0.12, -0.9, 0.9)
      if (e.key === 'ArrowRight') store.look.manualYaw = clamp((store.look.manualYaw || 0) - 0.12, -0.9, 0.9)
      if (e.key === 'ArrowUp') store.look.manualPitch = clamp((store.look.manualPitch || 0) + 0.06, -0.35, 0.3)
      if (e.key === 'ArrowDown') store.look.manualPitch = clamp((store.look.manualPitch || 0) - 0.06, -0.35, 0.3)
      if (e.key === 'c' || e.key === 'C') { store.look.manualYaw = 0; store.look.manualPitch = 0 }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store])

  useFrame((_, dt) => {
    const L = store.look
    let headYaw = 0, headPitch = 0
    const f = store.vision.face
    if (store.settings.headLook && f) {
      const dz = 0.07
      const y = Math.abs(f.yaw) > dz ? f.yaw - Math.sign(f.yaw) * dz : 0
      // O'ngga qarasangiz kadrda burun chapga siljiydi (yaw < 0) -> ko'rinish o'ngga buriladi.
      // L.yaw > 0 — chapga qarash, shuning uchun ishora shu ko'rinishda (oldin teskari edi).
      headYaw = clamp(y * 1.7, -0.8, 0.8)
      const p = Math.abs(f.pitch) > 0.08 ? f.pitch - Math.sign(f.pitch) * 0.08 : 0
      headPitch = clamp(-p * 0.6, -0.25, 0.2)
    }
    L.targetYaw = clamp((L.manualYaw || 0) + headYaw, -1.1, 1.1)
    L.targetPitch = clamp((L.manualPitch || 0) + headPitch, -0.4, 0.35)
    const k = 1 - Math.exp(-dt * 5)
    L.yaw += (L.targetYaw - L.yaw) * k
    L.pitch += (L.targetPitch - L.pitch) * k

    dir.subVectors(tgt, base)
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), L.yaw)
    dir.y += L.pitch * dir.length()
    camera.position.set(base.x - Math.sin(L.yaw) * 0.06, base.y, base.z)
    look.copy(camera.position).add(dir)
    camera.lookAt(look)
  }, -1)
  return null
}
