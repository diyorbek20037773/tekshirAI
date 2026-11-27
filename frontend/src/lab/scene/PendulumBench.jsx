// Fizika: matematik mayatnik. Shtativ, ip, sharcha, transportir, chizg'ich, sekundomer.
// Harakat: θ'' = −(g/L)·sinθ − c·θ' (yarim-implisit Eyler, kichik qadamlar bilan).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, Html } from '@react-three/drei'
import * as THREE from 'three'
import { BENCH_Y, registerObject, useLabStore } from '../input/store'
import { HoverRing } from './glass'
import { Button3D } from './controls'
import { DisplayTexture } from './textures'

const B = BENCH_Y
const G = 9.81
const PIVOT = new THREE.Vector3(0, B + 0.92, -0.14)
const L_MIN = 0.25, L_MAX = 0.8
const BOB_R = 0.022
const PERIODS = 5
const tmpV = new THREE.Vector3()
const BTN = {
  minus: new THREE.Vector3(-0.28, B + 0.02, -0.02),
  plus: new THREE.Vector3(-0.17, B + 0.02, -0.02),
  record: new THREE.Vector3(0.46, B + 0.02, -0.02),
}

function Protractor() {
  const ticks = useMemo(() => {
    const out = []
    for (let d = -40; d <= 40; d += 5) out.push(d)
    return out
  }, [])
  return (
    <group position={[PIVOT.x, PIVOT.y, PIVOT.z + 0.012]}>
      <mesh>
        <ringGeometry args={[0.07, 0.11, 48, 1, -Math.PI / 2 - 0.75, 1.5]} />
        <meshPhysicalMaterial color="#e0f2fe" transparent opacity={0.45} roughness={0.1} side={THREE.DoubleSide} />
      </mesh>
      {ticks.map(d => {
        const a = -Math.PI / 2 + d * Math.PI / 180
        const long = d % 10 === 0
        const r1 = 0.11, r2 = long ? 0.093 : 0.1
        const mid = (r1 + r2) / 2
        return (
          <mesh key={d} position={[Math.cos(a) * mid, Math.sin(a) * mid, 0.001]} rotation-z={a}>
            <planeGeometry args={[r1 - r2, long ? 0.0016 : 0.001]} />
            <meshBasicMaterial color={d === 0 ? '#dc2626' : '#0f172a'} />
          </mesh>
        )
      })}
    </group>
  )
}

export default function PendulumBench({ apiRef, onEvent, onSnapshot }) {
  const store = useLabStore()
  const emitRef = useRef(onEvent); emitRef.current = onEvent
  const snapRef = useRef(onSnapshot); snapRef.current = onSnapshot
  const string = useRef()
  const bob = useRef()
  const ruler = useRef()
  const [hover, setHover] = useState(false)
  const [, force] = useState(0)
  const watch = useMemo(() => new DisplayTexture({ w: 320, h: 110, font: 52, fg: '#86efac' }), [])
  useEffect(() => () => watch.dispose(), [watch])

  const sim = useRef(null)
  if (!sim.current) {
    const s = {
      L: 0.5, theta: 0, omega: 0, held: false, released: false, lastAmp: 0, lengthTouched: false,
      crossings: [], prevTheta: 0, measuredT: null, startT: null, elapsed: 0, measurements: [],
      emit: ev => emitRef.current?.(ev),
    }
    s.setLength = d => {
      const nl = Math.max(L_MIN, Math.min(L_MAX, Math.round((s.L + d) * 100) / 100))
      if (nl === s.L) return
      s.L = nl; s.lengthTouched = true
      s.theta = 0; s.omega = 0; s.released = false; s.crossings = []; s.measuredT = null; s.startT = null; s.elapsed = 0
      s.emit({ type: 'length', L: nl })
      force(n => n + 1)
    }
    s.record = () => {
      if (!s.measuredT) { s.emit({ type: 'say', text: `Sekundomer ${PERIODS} ta tebranishni sanab bo'lishini kuting.`, key: 'misc_need_period' }); return }
      const Tth = 2 * Math.PI * Math.sqrt(s.L / G)
      const m = { L: s.L, T: +s.measuredT.toFixed(3), Tth: +Tth.toFixed(3) }
      s.measurements = [...s.measurements, m]
      s.emit({ type: 'measure', m })
    }
    sim.current = s
  }

  useEffect(() => {
    if (!apiRef) return
    apiRef.current = { record: () => sim.current.record(), length: d => sim.current.setLength(d) }
  }, [apiRef])

  const bobPos = useRef(new THREE.Vector3())
  useEffect(() => registerObject(store, {
    id: 'bob', grabbable: true, radius: 0.07, priority: 2,
    getPos: v => v.copy(bobPos.current),
    onGrab: () => { const s = sim.current; s.held = true; s.released = false; s.crossings = []; s.measuredT = null; s.startT = null; s.elapsed = 0 },
    onRelease: () => {
      const s = sim.current
      s.held = false
      s.released = Math.abs(s.theta) > 0.03
      s.omega = 0
      s.lastAmp = Math.abs(s.theta) * 180 / Math.PI
      s.prevTheta = s.theta
      s.startT = performance.now() / 1000
      s.emit({ type: 'release', amp: s.lastAmp })
      if (s.lastAmp > 15) s.emit({ type: 'mistake', code: 'big_angle' })
    },
  }), [store])

  const onMinus = useMemo(() => () => sim.current.setLength(-0.05), [])
  const onPlus = useMemo(() => () => sim.current.setLength(0.05), [])
  const onRecord = useMemo(() => () => sim.current.record(), [])

  const acc = useRef(0)
  useFrame((_, dtRaw) => {
    const s = sim.current
    const dt = Math.min(dtRaw, 0.05)
    const o = store.objects.get('bob')
    if (o && o.hovered !== hover) setHover(o.hovered)
    if (o?.held != null) {
      const c = store.cursors[o.held]
      // burchak faqat gorizontal siljishdan — qo'l ham, sichqoncha ham bir xil ishlaydi
      const dx = c.pos.x - PIVOT.x
      s.theta = Math.asin(Math.max(-0.85, Math.min(0.85, dx / s.L)))
      s.omega = 0
    } else if (s.released || Math.abs(s.theta) > 1e-4) {
      const n = 8, h = dt / n
      for (let k = 0; k < n; k++) {
        s.omega += (-(G / s.L) * Math.sin(s.theta) - 0.012 * s.omega) * h
        s.theta += s.omega * h
      }
      // davr: chapdan o'ngga nol kesishishlar
      if (s.released && s.prevTheta < 0 && s.theta >= 0) {
        s.crossings.push(performance.now() / 1000)
        if (s.crossings.length === PERIODS + 1 && !s.measuredT) {
          s.measuredT = (s.crossings[PERIODS] - s.crossings[0]) / PERIODS
          s.emit({ type: 'period', T: s.measuredT })
        }
      }
      s.prevTheta = s.theta
    }
    // vizual
    const x = PIVOT.x + Math.sin(s.theta) * s.L
    const y = PIVOT.y - Math.cos(s.theta) * s.L
    bobPos.current.set(x, y, PIVOT.z)
    if (bob.current) bob.current.position.copy(bobPos.current)
    if (string.current) {
      string.current.position.set((PIVOT.x + x) / 2, (PIVOT.y + y) / 2, PIVOT.z)
      string.current.rotation.z = s.theta
      string.current.scale.set(1, s.L, 1)
    }
    if (ruler.current) ruler.current.scale.y = s.L
    if (s.startT && s.released && !s.measuredT) s.elapsed = performance.now() / 1000 - s.crossings[0] || 0
    const n = Math.max(0, s.crossings.length - 1)
    if (s.measuredT) watch.set(`T = ${s.measuredT.toFixed(2)} s`, '#fde047')
    else if (s.crossings.length) watch.set(`${(performance.now() / 1000 - s.crossings[0]).toFixed(1)}s  ${n}/${PERIODS}`)
    else watch.set(s.held ? `${(Math.abs(s.theta) * 57.3).toFixed(0)}°` : '0.00 s')
    acc.current += dtRaw
    if (acc.current > 0.15) {
      acc.current = 0
      snapRef.current?.({ length: s.L, lengthTouched: s.lengthTouched, released: s.released, lastAmp: s.lastAmp, measuredT: s.measuredT, measurements: s.measurements, angle: s.theta * 57.3 })
    }
  })

  const s = sim.current
  return (
    <group>
      {/* shtativ */}
      <RoundedBox args={[0.3, 0.025, 0.2]} radius={0.008} smoothness={2} position={[0.08, B + 0.0125, PIVOT.z]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#1f2937" roughness={0.4} clearcoat={0.6} />
      </RoundedBox>
      <mesh position={[0.2, B + 0.49, PIVOT.z]} castShadow>
        <cylinderGeometry args={[0.008, 0.008, 0.97, 16]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
      </mesh>
      <mesh position={[0.1, PIVOT.y + 0.01, PIVOT.z]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.006, 0.006, 0.22, 16]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.18} />
      </mesh>
      <mesh position={[0.2, PIVOT.y + 0.01, PIVOT.z]}>
        <boxGeometry args={[0.03, 0.03, 0.03]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
      </mesh>
      <Protractor />

      {/* ip va sharcha */}
      <mesh ref={string} castShadow>
        <cylinderGeometry args={[0.0007, 0.0007, 1, 6]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.8} />
      </mesh>
      <group ref={bob}>
        <mesh castShadow>
          <sphereGeometry args={[BOB_R, 32, 24]} />
          <meshPhysicalMaterial color="#c9a227" metalness={1} roughness={0.22} clearcoat={0.6} />
        </mesh>
        <HoverRing radius={BOB_R + 0.008} y={0} visible={hover} />
        {hover && (
          <Html position={[0, 0.05, 0]} center distanceFactor={0.8} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
            <div className="lab-chip">Sharchani chimdib og'diring</div>
          </Html>
        )}
      </group>

      {/* chizg'ich (ip uzunligi bilan cho'ziladi) */}
      <group position={[PIVOT.x - 0.06, PIVOT.y, PIVOT.z - 0.01]}>
        <group ref={ruler}>
          <mesh position={[0, -0.5, 0]}>
            <boxGeometry args={[0.022, 1, 0.003]} />
            <meshStandardMaterial color="#fde68a" roughness={0.6} />
          </mesh>
        </group>
        <Html position={[-0.03, -s.L / 2, 0]} center distanceFactor={0.8} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className="lab-chip">L = {s.L.toFixed(2)} m</div>
        </Html>
      </group>

      {/* sekundomer */}
      <group position={[0.3, B + 0.08, 0.02]} rotation-x={-0.35}>
        <RoundedBox args={[0.16, 0.07, 0.03]} radius={0.01} smoothness={3} castShadow>
          <meshPhysicalMaterial color="#0f172a" roughness={0.35} clearcoat={0.8} />
        </RoundedBox>
        <mesh position={[0, 0, 0.0155]}>
          <planeGeometry args={[0.14, 0.048]} />
          <meshBasicMaterial map={watch.texture} toneMapped={false} />
        </mesh>
      </group>

      <Button3D id="l-minus" store={store} position={BTN.minus} label="L −" color="#64748b" onPress={onMinus} />
      <Button3D id="l-plus" store={store} position={BTN.plus} label="L +" color="#f59e0b" onPress={onPlus} />
      <Button3D id="p-record" store={store} position={BTN.record} label="Yozib olish" color="#10b981" size={0.044} onPress={onRecord} />
    </group>
  )
}
