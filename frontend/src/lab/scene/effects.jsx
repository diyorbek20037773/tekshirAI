// Kolba ichidagi va atrofidagi effektlar: cho'kma, pufakchalar, oqim, tomchi, bug', metall donachalari.
import { useMemo, useRef, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { flaskLevelY, flaskRadiusAt } from './glass'
import { softSprite } from './textures'

const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpS = new THREE.Vector3()
const tmpP = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

// ── Cho'kma zarrachalari: yuqoridan tushadi, tubida uyum bo'ladi ──────────
const MAX_PPT = 320
export function Precipitate({ color, count, levelMl }) {
  const ref = useRef()
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 0), [])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 }), [])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  const target = useRef(new THREE.Color(color))
  target.current.set(color)
  const parts = useRef([])
  if (!parts.current.length) {
    for (let k = 0; k < MAX_PPT; k++) {
      const a = Math.random() * Math.PI * 2
      const rr = Math.sqrt(Math.random())
      parts.current.push({ a, rr, y: 0.2, vy: 0, rest: 0, s: 0.0018 + Math.random() * 0.0022, born: false, spin: Math.random() * 6 })
    }
  }
  useFrame((_, dt) => {
    if (!ref.current) return
    mat.color.lerp(target.current, 1 - Math.exp(-dt * 2))
    const top = flaskLevelY(levelMl) - 0.004
    const n = Math.min(MAX_PPT, count)
    for (let k = 0; k < MAX_PPT; k++) {
      const p = parts.current[k]
      if (k >= n) { tmpM.makeScale(0, 0, 0); ref.current.setMatrixAt(k, tmpM); p.born = false; continue }
      if (!p.born) {
        p.born = true
        p.y = top - Math.random() * 0.02
        p.vy = 0
        // uyum: markazda balandroq (konus)
        p.rest = 0.004 + (1 - p.rr) * 0.012 * Math.min(1, n / 160) + Math.random() * 0.002
      }
      if (p.y > p.rest) {
        p.vy = Math.min(p.vy + dt * 0.06, 0.05)
        p.y = Math.max(p.rest, p.y - p.vy * dt)
        p.a += dt * 0.6
      }
      const r = (flaskRadiusAt(p.y) - 0.004) * p.rr
      tmpP.set(Math.cos(p.a) * r, p.y, Math.sin(p.a) * r)
      tmpQ.setFromAxisAngle(UP, p.spin)
      tmpS.setScalar(p.s)
      ref.current.setMatrixAt(k, tmpM.compose(tmpP, tmpQ, tmpS))
    }
    ref.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, MAX_PPT]} frustumCulled={false} castShadow />
}

// ── Gaz pufakchalari (H₂ / CO₂) ─────────────────────────────────────────────
const MAX_BUB = 140
export function Bubbles({ intensity, levelMl, sources }) {
  const ref = useRef()
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), [])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1, envMapIntensity: 2 }), [])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  const st = useRef(Array.from({ length: MAX_BUB }, () => ({ alive: false, x: 0, y: 0, z: 0, v: 0, s: 0, w: Math.random() * 6 })))
  const acc = useRef(0)
  useFrame((_, dt) => {
    if (!ref.current) return
    const top = flaskLevelY(levelMl)
    acc.current += intensity * dt * 160
    for (let k = 0; k < MAX_BUB; k++) {
      const b = st.current[k]
      if (!b.alive && acc.current >= 1 && levelMl > 2) {
        acc.current -= 1
        b.alive = true
        const src = sources?.length ? sources[Math.floor(Math.random() * sources.length)] : null
        if (src) { b.x = src[0] + (Math.random() - 0.5) * 0.006; b.z = src[1] + (Math.random() - 0.5) * 0.006; b.y = 0.006 }
        else { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.03; b.x = Math.cos(a) * r; b.z = Math.sin(a) * r; b.y = 0.004 + Math.random() * 0.01 }
        b.v = 0.03 + Math.random() * 0.03
        b.s = 0.0012 + Math.random() * 0.0018
      }
      if (b.alive) {
        b.v = Math.min(b.v + dt * 0.08, 0.12)
        b.y += b.v * dt
        b.w += dt * 9
        const lim = flaskRadiusAt(b.y) - 0.004
        const r = Math.hypot(b.x, b.z)
        if (r > lim) { b.x *= lim / r; b.z *= lim / r }
        if (b.y > top - 0.001) b.alive = false
        tmpP.set(b.x + Math.sin(b.w) * 0.0007, b.y, b.z + Math.cos(b.w) * 0.0007)
        tmpS.setScalar(b.s * (1 + b.y * 3))
        ref.current.setMatrixAt(k, tmpM.compose(tmpP, tmpQ.identity(), tmpS))
      } else {
        ref.current.setMatrixAt(k, tmpM.makeScale(0, 0, 0))
      }
    }
    acc.current = Math.min(acc.current, 4)
    ref.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, MAX_BUB]} frustumCulled={false} renderOrder={3} />
}

// ── Metall donachalari kolba tubida (reaksiya davomida kichrayadi) ─────────
const granGeo = new THREE.DodecahedronGeometry(0.0055, 0)
export function FlaskGranules({ count, color, shrink = 1 }) {
  const seeds = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const a = i * 2.39996, r = 0.006 + 0.026 * Math.sqrt(i / 12)
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, rot: [Math.random() * 3, Math.random() * 3, Math.random() * 3], s: 0.85 + Math.random() * 0.4 }
  }), [])
  return (
    <group>
      {seeds.slice(0, Math.min(12, count)).map((s, i) => (
        <mesh key={i} geometry={granGeo} position={[s.x, 0.0075 * shrink, s.z]} rotation={s.rot} scale={s.s * Math.max(0.15, shrink)} castShadow>
          <meshStandardMaterial color={color} metalness={0.85} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}
export const granuleSources = count => Array.from({ length: Math.min(12, count) }, (_, i) => {
  const a = i * 2.39996, r = 0.006 + 0.026 * Math.sqrt(i / 12)
  return [Math.cos(a) * r, Math.sin(a) * r]
})

// ── Quyilish oqimi (dunyo koordinatalarida) ─────────────────────────────────
export function PourStream({ streamRef }) {
  const mesh = useRef()
  const ripple = useRef()
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.6, roughness: 0.05, clearcoat: 1, depthWrite: false }), [])
  const rmat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }), [])
  useEffect(() => () => { mat.dispose(); rmat.dispose() }, [mat, rmat])
  const a = useMemo(() => new THREE.Vector3(), [])
  const dir = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock }) => {
    const s = streamRef.current
    if (!mesh.current) return
    const on = s?.active && s.from && s.to
    mesh.current.visible = !!on
    if (ripple.current) {
      rmat.opacity += ((on ? 0.6 : 0) - rmat.opacity) * 0.2
      ripple.current.visible = rmat.opacity > 0.02
    }
    if (!on) return
    mat.color.set(s.color || '#dbeafe')
    mat.opacity = s.opacityHint ?? 0.6
    a.copy(s.from)
    dir.subVectors(s.to, s.from)
    const len = dir.length()
    mesh.current.position.copy(a).addScaledVector(dir, 0.5)
    mesh.current.quaternion.setFromUnitVectors(UP, dir.normalize())
    const w = (s.width || 0.0028) * (1 + Math.sin(clock.elapsedTime * 40) * 0.08)
    mesh.current.scale.set(w, len, w)
    if (ripple.current) {
      ripple.current.position.copy(s.to)
      const t = (clock.elapsedTime * 2.5) % 1
      ripple.current.scale.setScalar(0.006 + t * 0.02)
      rmat.opacity = 0.6 * (1 - t)
    }
  })
  return (
    <group>
      <mesh ref={mesh} material={mat} visible={false} renderOrder={4}>
        <cylinderGeometry args={[1, 0.8, 1, 10, 1, true]} />
      </mesh>
      <mesh ref={ripple} material={rmat} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.8, 1, 32]} />
      </mesh>
    </group>
  )
}

// ── Tomchi (indikator pipetkasidan) ─────────────────────────────────────────
export function Droplet({ dropRef }) {
  const m = useRef()
  useFrame((_, dt) => {
    const d = dropRef.current
    if (!m.current) return
    if (!d?.active) { m.current.visible = false; return }
    m.current.visible = true
    d.t += dt
    d.pos.y -= (0.05 + d.t * 1.6) * dt * 4
    m.current.position.copy(d.pos)
    m.current.material.color.set(d.color || '#ffffff')
    if (d.pos.y <= d.stopY) { d.active = false; d.onLand?.() }
  })
  return (
    <mesh ref={m} visible={false} scale={[0.0028, 0.0038, 0.0028]} renderOrder={4}>
      <sphereGeometry args={[1, 12, 10]} />
      <meshPhysicalMaterial transparent opacity={0.8} roughness={0.05} clearcoat={1} />
    </mesh>
  )
}

// ── Bug' (qizdirilganda) ────────────────────────────────────────────────────
const MAX_STEAM = 26
export function Steam({ strength, origin }) {
  const ref = useRef()
  const sprite = softSprite()
  const mats = useMemo(() => Array.from({ length: MAX_STEAM }, () => new THREE.SpriteMaterial({ map: sprite, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })), [sprite])
  useEffect(() => () => mats.forEach(m => m.dispose()), [mats])
  const st = useRef(Array.from({ length: MAX_STEAM }, (_, i) => ({ t: i / MAX_STEAM, x: 0, z: 0 })))
  useFrame((_, dt) => {
    if (!ref.current) return
    ref.current.children.forEach((spr, i) => {
      const p = st.current[i]
      p.t += dt * 0.35
      if (p.t > 1) { p.t = 0; p.x = (Math.random() - 0.5) * 0.01; p.z = (Math.random() - 0.5) * 0.01 }
      spr.position.set(origin[0] + p.x + Math.sin(p.t * 5 + i) * 0.01 * p.t, origin[1] + p.t * 0.16, origin[2] + p.z)
      const s = 0.02 + p.t * 0.07
      spr.scale.set(s, s, s)
      spr.material.opacity = strength * 0.35 * Math.sin(Math.PI * p.t)
    })
  })
  return (
    <group ref={ref}>
      {mats.map((m, i) => <sprite key={i} material={m} />)}
    </group>
  )
}
