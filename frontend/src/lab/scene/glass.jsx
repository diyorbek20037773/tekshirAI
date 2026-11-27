// Shisha idishlar: Erlenmeyer kolba, reaktiv shishasi, tomizgich, Petri idishi + suyuqlik geometriyasi.
import { useMemo, useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { labelTexture } from './textures'

const V2 = (x, y) => new THREE.Vector2(x, y)

// ── Materiallar ─────────────────────────────────────────────────────────────
export function makeGlassMaterial(quality) {
  if (quality.glass === 'physical') {
    return new THREE.MeshPhysicalMaterial({
      color: '#ffffff', metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.003, ior: 1.5,
      attenuationColor: new THREE.Color('#e9f6ff'), attenuationDistance: 0.6, clearcoat: 1, clearcoatRoughness: 0.05,
      envMapIntensity: 1.3, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide,
    })
  }
  return new THREE.MeshPhysicalMaterial({
    color: '#eaf6ff', metalness: 0, roughness: 0.05, transparent: true, opacity: 0.2, clearcoat: 1,
    envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
  })
}

export function useGlass(quality) {
  const m = useMemo(() => makeGlassMaterial(quality), [quality])
  useEffect(() => () => m.dispose(), [m])
  return m
}

// ── Erlenmeyer kolba (250 ml) ───────────────────────────────────────────────
// Ichki profil r(y), metrda. Hajm-balandlik jadvali shu profildan integral bilan olinadi.
const FLASK_IN = [[0.003, 0.0418], [0.012, 0.0418], [0.112, 0.0148], [0.118, 0.0138], [0.149, 0.0138]]
const rIn = y => {
  if (y <= FLASK_IN[0][0]) return FLASK_IN[0][1]
  for (let k = 1; k < FLASK_IN.length; k++) {
    const [y1, r1] = FLASK_IN[k]; const [y0, r0] = FLASK_IN[k - 1]
    if (y <= y1) return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
  }
  return FLASK_IN[FLASK_IN.length - 1][1]
}
const VOL_TABLE = (() => {
  const out = [[FLASK_IN[0][0], 0]]
  let v = 0, y = FLASK_IN[0][0]
  const dy = 0.0005
  while (y < 0.149) { const r = rIn(y + dy / 2); v += Math.PI * r * r * dy * 1e6; y += dy; out.push([y, v]) } // ml
  return out
})()
export const FLASK_MAX_ML = VOL_TABLE[VOL_TABLE.length - 1][1]
export const FLASK_MOUTH_Y = 0.156
export function flaskLevelY(ml) {
  if (ml <= 0) return FLASK_IN[0][0]
  for (let k = 1; k < VOL_TABLE.length; k++) if (VOL_TABLE[k][1] >= ml) return VOL_TABLE[k][0]
  return 0.149
}
export const flaskRadiusAt = rIn

const flaskShellGeometry = (() => {
  let g = null
  return () => {
    if (g) return g
    const outer = [[0, 0], [0.04, 0], [0.044, 0.004], [0.044, 0.012], [0.017, 0.112], [0.016, 0.118], [0.016, 0.148], [0.0195, 0.151], [0.0195, 0.156]]
    const inner = [[0.0138, 0.156], [0.0138, 0.118], [0.0148, 0.112], [0.0418, 0.012], [0.0418, 0.003], [0, 0.003]]
    g = new THREE.LatheGeometry([...outer, ...inner].map(([x, y]) => V2(x, y)), 48)
    return g
  }
})()

function liquidGeometry(levelY, profile = rIn, base = 0.003) {
  const pts = [V2(0, base), V2(profile(base) - 0.0004, base)]
  const breaks = [0.012, 0.06, 0.112, 0.118]
  let y = base
  for (const b of breaks) if (b > y && b < levelY) { pts.push(V2(profile(b) - 0.0004, b)); y = b }
  pts.push(V2(profile(levelY) - 0.0004, levelY), V2(0, levelY))
  return new THREE.LatheGeometry(pts, 40)
}

// Suyuqlik mesh — sath yoki rang o'zgarganda geometriya/material yangilanadi
export function Liquid({ ml, color, opacity, levelFn = flaskLevelY, profile = rIn, base = 0.003, renderOrder = 1 }) {
  const levelY = levelFn(ml)
  const geo = useMemo(() => (ml > 0.3 ? liquidGeometry(levelY, profile, base) : null), [Math.round(levelY * 2000), ml > 0.3]) // eslint-disable-line
  useEffect(() => () => geo?.dispose(), [geo])
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    transparent: true, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.1,
  }), [])
  useEffect(() => () => mat.dispose(), [mat])
  const target = useRef({ color: new THREE.Color(color), opacity })
  target.current.color.set(color); target.current.opacity = opacity
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 3)
    mat.color.lerp(target.current.color, k)
    mat.opacity += (target.current.opacity - mat.opacity) * k
  })
  if (!geo) return null
  return <mesh geometry={geo} material={mat} renderOrder={renderOrder} />
}

export function FlaskModel({ glass, liquid, children }) {
  return (
    <group>
      {liquid && <Liquid ml={liquid.level} color={liquid.color} opacity={liquid.opacity} />}
      {children}
      <mesh geometry={flaskShellGeometry()} material={glass} renderOrder={2} castShadow />
      {/* hajm belgilari (oq chiziqlar) */}
      {[50, 100, 150, 200].map(v => {
        const y = flaskLevelY(v)
        return (
          <mesh key={v} position={[0, y, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[rIn(y) + 0.0024, 0.0005, 4, 24, 0.9]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
          </mesh>
        )
      })}
    </group>
  )
}

// ── Reaktiv shishasi ────────────────────────────────────────────────────────
const BOTTLE_R = 0.03
const BOTTLE_IN = [[0.004, 0.0275], [0.098, 0.0275], [0.112, 0.022], [0.12, 0.011], [0.138, 0.0095]]
const rBottle = y => {
  for (let k = 1; k < BOTTLE_IN.length; k++) {
    const [y1, r1] = BOTTLE_IN[k]; const [y0, r0] = BOTTLE_IN[k - 1]
    if (y <= y1) return r0 + (r1 - r0) * Math.max(0, y - y0) / (y1 - y0)
  }
  return BOTTLE_IN[BOTTLE_IN.length - 1][1]
}
export const BOTTLE_CAPACITY = 200
export const BOTTLE_MOUTH_Y = 0.148
const bottleLevelY = ml => 0.004 + (0.094 * Math.min(ml, BOTTLE_CAPACITY)) / BOTTLE_CAPACITY

const bottleShell = (() => {
  let g = null
  return () => {
    if (g) return g
    const outer = [[0, 0], [0.026, 0], [0.03, 0.004], [0.03, 0.1], [0.024, 0.114], [0.0125, 0.122], [0.0115, 0.142], [0.0135, 0.145], [0.0135, 0.148]]
    const inner = [[0.0095, 0.148], [0.0095, 0.122], [0.022, 0.112], [0.0275, 0.098], [0.0275, 0.004], [0, 0.004]]
    g = new THREE.LatheGeometry([...outer, ...inner].map(([x, y]) => V2(x, y)), 40)
    return g
  }
})()

const labelGeometry = new THREE.CylinderGeometry(BOTTLE_R + 0.0007, BOTTLE_R + 0.0007, 0.058, 40, 1, true, -0.95, 1.9)

export function BottleModel({ glass, reagent, ml, capOff = false }) {
  const label = labelTexture({ formula: reagent.formula, name: reagent.name, conc: reagent.conc, accent: groupAccent(reagent.group) })
  return (
    <group>
      <Liquid ml={ml} color={reagent.color} opacity={reagent.color.toLowerCase().startsWith('#f') || reagent.color.toLowerCase().startsWith('#e') ? 0.28 : 0.72}
        levelFn={bottleLevelY} profile={rBottle} base={0.004} />
      <mesh geometry={bottleShell()} material={glass} renderOrder={2} castShadow />
      <mesh geometry={labelGeometry} position={[0, 0.056, 0]}>
        <meshStandardMaterial map={label} roughness={0.55} />
      </mesh>
      {!capOff && (
        <mesh position={[0, 0.158, 0]} castShadow>
          <cylinderGeometry args={[0.0155, 0.0155, 0.022, 24]} />
          <meshStandardMaterial color="#141821" roughness={0.45} />
        </mesh>
      )}
    </group>
  )
}

export const groupAccent = g => ({ acid: '#dc2626', base: '#2563eb', salt: '#0d9488', metal: '#64748b', indicator: '#c026d3', other: '#0ea5e9' }[g] || '#1e6fd9')

// ── Tomizgichli indikator shishasi ──────────────────────────────────────────
export function DropperModel({ glass, reagent }) {
  const label = labelTexture({ formula: reagent.formula, name: 'Indikator', conc: reagent.conc, accent: groupAccent('indicator') })
  return (
    <group scale={0.8}>
      <mesh position={[0, 0.045, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.026, 0.09, 32]} />
        <meshPhysicalMaterial color="#7a3b12" roughness={0.12} transparent opacity={0.85} clearcoat={1} />
      </mesh>
      <mesh position={[0, 0.048, 0]}>
        <cylinderGeometry args={[0.0262, 0.0262, 0.04, 32, 1, true, -0.95, 1.9]} />
        <meshStandardMaterial map={label} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.098, 0]}>
        <cylinderGeometry args={[0.012, 0.016, 0.014, 24]} />
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </mesh>
      {/* rezina nok */}
      <mesh position={[0, 0.125, 0]} scale={[1, 1.35, 1]} castShadow>
        <sphereGeometry args={[0.014, 24, 16]} />
        <meshPhysicalMaterial color="#b91c1c" roughness={0.35} clearcoat={0.6} />
      </mesh>
    </group>
  )
}

// ── Petri idishi (metall donachalari bilan) ────────────────────────────────
const granuleGeo = new THREE.DodecahedronGeometry(0.0055, 0)
export function DishModel({ glass, reagent, count = 8 }) {
  const seeds = useMemo(() => Array.from({ length: 10 }, (_, i) => ({
    x: Math.cos(i * 2.4) * 0.018 * Math.sqrt((i + 1) / 10) * 1.6,
    z: Math.sin(i * 2.4) * 0.018 * Math.sqrt((i + 1) / 10) * 1.6,
    r: [Math.random() * 3, Math.random() * 3, Math.random() * 3],
    s: 0.8 + Math.random() * 0.5,
  })), [])
  return (
    <group>
      <mesh position={[0, 0.006, 0]} material={glass} renderOrder={2}>
        <cylinderGeometry args={[0.045, 0.045, 0.012, 40, 1, true]} />
      </mesh>
      <mesh position={[0, 0.0008, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.045, 40]} />
        <meshPhysicalMaterial color="#eaf6ff" transparent opacity={0.35} roughness={0.05} />
      </mesh>
      {seeds.slice(0, count).map((s, i) => (
        <mesh key={i} geometry={granuleGeo} position={[s.x, 0.005, s.z]} rotation={s.r} scale={s.s} castShadow>
          <meshStandardMaterial color={reagent.color} metalness={0.85} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

// ── Tanlov halqasi (sariq) — kursor yaqin kelganda ─────────────────────────
export function HoverRing({ radius = 0.05, y = 0.002, visible, color = '#facc15' }) {
  const ref = useRef()
  useFrame(({ clock }) => {
    if (!ref.current) return
    const s = 1 + Math.sin(clock.elapsedTime * 6) * 0.05
    ref.current.scale.setScalar(s)
    ref.current.material.opacity += ((visible ? 0.95 : 0) - ref.current.material.opacity) * 0.25
    ref.current.visible = ref.current.material.opacity > 0.02
  })
  return (
    <mesh ref={ref} position={[0, y, 0]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[radius, radius + 0.006, 48]} />
      <meshBasicMaterial color={color} transparent opacity={0} toneMapped={false} depthWrite={false} />
    </mesh>
  )
}
