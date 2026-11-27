// Fizika: Om qonuni. Batareya + kalit + rezistor sloti + ampermetr + voltmetr.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, Html } from '@react-three/drei'
import * as THREE from 'three'
import { BENCH_Y, registerObject, useLabStore } from '../input/store'
import { HoverRing } from './glass'
import { Button3D } from './controls'
import { gaugeTexture, resistorTexture, DisplayTexture } from './textures'

const B = BENCH_Y
const VOLTAGES = [1.5, 3, 4.5, 6, 9]
const RESISTORS = [
  { R: 10, bands: ['#8b5a2b', '#111111', '#111111', '#d4af37'] },
  { R: 20, bands: ['#dc2626', '#111111', '#111111', '#d4af37'] },
  { R: 47, bands: ['#eab308', '#7c3aed', '#111111', '#d4af37'] },
  { R: 100, bands: ['#8b5a2b', '#111111', '#8b5a2b', '#d4af37'] },
]
const SLOT = new THREE.Vector3(0.1, B + 0.022, -0.12)
const TRAY = [[0.16, 0.16], [0.24, 0.16], [0.32, 0.16], [0.4, 0.16]]
const P = {
  battery: new THREE.Vector3(-0.27, B + 0.02, -0.06),
  switch: new THREE.Vector3(-0.1, B + 0.02, 0.1),
  amm: new THREE.Vector3(0.28, B + 0.02, 0.0),
  volt: new THREE.Vector3(0.1, B + 0.02, -0.28),
}
const tmpV = new THREE.Vector3()
const BTN = {
  vMinus: new THREE.Vector3(-0.33, B + 0.02, 0.1),
  vPlus: new THREE.Vector3(-0.25, B + 0.02, 0.12),
  record: new THREE.Vector3(0.0, B + 0.02, 0.2),
}

function Meter({ position, letter, max, unit, valueRef, color }) {
  const needle = useRef()
  const tex = gaugeTexture({ letter, max, unit, color })
  const ang = useRef(0)
  const vel = useRef(0)
  useFrame((_, dt) => {
    // strelka prujina-damper bilan harakatlanadi (realistik tebranish)
    const v = Math.min(valueRef.current / max, 1.08)
    const target = -0.7 * Math.PI / 2 + v * 0.7 * Math.PI
    const a = (target - ang.current) * 60 - vel.current * 9
    vel.current += a * Math.min(dt, 0.05)
    ang.current += vel.current * Math.min(dt, 0.05)
    if (needle.current) needle.current.rotation.z = -ang.current
  })
  return (
    <group position={position}>
      <RoundedBox args={[0.15, 0.06, 0.11]} radius={0.01} smoothness={3} position={[0, 0.03, 0]} castShadow>
        <meshPhysicalMaterial color="#111827" roughness={0.4} clearcoat={0.5} />
      </RoundedBox>
      <group position={[0, 0.062, 0]} rotation-x={-Math.PI / 2 + 0.5}>
        <mesh>
          <planeGeometry args={[0.13, 0.13]} />
          <meshStandardMaterial map={tex} roughness={0.5} />
        </mesh>
        <group position={[0, -0.019, 0.002]}>
          <mesh ref={needle}>
            <boxGeometry args={[0.0018, 0.1, 0.001]} />
            <meshBasicMaterial color="#dc2626" />
          </mesh>
          <mesh position={[0, 0, 0.001]}>
            <circleGeometry args={[0.005, 16]} />
            <meshBasicMaterial color="#111827" />
          </mesh>
        </group>
        <mesh position={[0, 0, 0.004]}>
          <planeGeometry args={[0.13, 0.13]} />
          <meshPhysicalMaterial transparent opacity={0.12} roughness={0.02} clearcoat={1} />
        </mesh>
      </group>
    </group>
  )
}

function ResistorBlock({ spec, index, sim, store }) {
  const g = useRef()
  const glow = useRef()
  const [hover, setHover] = useState(false)
  const tex = resistorTexture(spec.bands)
  const home = useMemo(() => new THREE.Vector3(TRAY[index][0], B + 0.02, TRAY[index][1]), [index])
  const pos = useRef(home.clone())
  const id = `res-${spec.R}`
  useEffect(() => registerObject(store, {
    id, grabbable: true, radius: 0.04, priority: 1,
    getPos: v => v.copy(pos.current).add(tmpV.set(0, 0.015, 0)),
    onGrab: () => { if (sim.current.slot === spec.R) sim.current.setSlot(null) },
    onRelease: () => {
      const d = Math.hypot(pos.current.x - SLOT.x, pos.current.z - SLOT.z)
      if (d < 0.09) sim.current.setSlot(spec.R)
    },
  }), [store, id, sim, spec.R])
  useFrame((_, dt) => {
    const o = store.objects.get(id)
    if (o && o.hovered !== hover) setHover(o.hovered)
    const s = sim.current
    let target
    if (o?.held != null) { const c = store.cursors[o.held]; target = tmpV.set(c.pos.x, Math.max(c.pos.y - 0.015, B + 0.08), c.pos.z) }
    else if (s.slot === spec.R) target = tmpV.copy(SLOT).add(new THREE.Vector3(0, 0.012, 0))
    else target = tmpV.copy(home)
    pos.current.lerp(target, 1 - Math.exp(-dt * 12))
    if (g.current) g.current.position.copy(pos.current)
    if (glow.current) {
      const p = s.slot === spec.R && s.switchOn ? (s.voltage * s.voltage) / spec.R : 0
      glow.current.emissiveIntensity += (Math.min(1.5, p / 4) - glow.current.emissiveIntensity) * 0.05
    }
  })
  return (
    <group>
      <group ref={g}>
        <mesh rotation-z={Math.PI / 2} castShadow>
          <capsuleGeometry args={[0.012, 0.055, 8, 16]} />
          <meshStandardMaterial ref={glow} map={tex} roughness={0.5} emissive="#ff6a00" emissiveIntensity={0} />
        </mesh>
        {[-1, 1].map(sd => (
          <mesh key={sd} position={[sd * 0.042, 0, 0]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.0012, 0.0012, 0.03, 8]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
        ))}
        {hover && (
          <Html position={[0, 0.05, 0]} center distanceFactor={0.8} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
            <div className="lab-chip">{spec.R} Ω</div>
          </Html>
        )}
      </group>
      <group position={home}><HoverRing radius={0.03} visible={hover} /></group>
    </group>
  )
}

// Zanjir halqasi bo'ylab harakatlanuvchi elektronlar
function Electrons({ curve, sim }) {
  const ref = useRef()
  const N = 60
  const geo = useMemo(() => new THREE.SphereGeometry(0.0035, 8, 6), [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#67e8f9', toneMapped: false }), [])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  const off = useRef(0)
  const m = useMemo(() => new THREE.Matrix4(), [])
  useFrame((_, dt) => {
    const s = sim.current
    const I = s.switchOn ? s.current : 0
    off.current = (off.current + dt * Math.min(I, 2) * 0.35) % 1
    if (!ref.current) return
    for (let k = 0; k < N; k++) {
      const t = (k / N + off.current) % 1
      const p = curve.getPointAt(t)
      const sc = I > 0.001 ? 1 : 0
      m.makeScale(sc, sc, sc).setPosition(p)
      ref.current.setMatrixAt(k, m)
    }
    ref.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, mat, N]} frustumCulled={false} />
}

function Spark({ sim }) {
  const light = useRef()
  const mesh = useRef()
  useFrame(() => {
    const s = sim.current
    const t = Math.max(0, s.sparkUntil - performance.now()) / 600
    if (light.current) light.current.intensity = t > 0 ? 2 + Math.random() * 6 : 0
    if (mesh.current) { mesh.current.visible = t > 0; mesh.current.scale.setScalar(0.01 + Math.random() * 0.02) }
  })
  return (
    <group position={[SLOT.x, SLOT.y + 0.02, SLOT.z]}>
      <pointLight ref={light} color="#a5f3fc" distance={0.6} intensity={0} />
      <mesh ref={mesh} visible={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color="#e0f2fe" toneMapped={false} />
      </mesh>
    </group>
  )
}

export default function OhmBench({ apiRef, onEvent, onSnapshot }) {
  const store = useLabStore()
  const emitRef = useRef(onEvent); emitRef.current = onEvent
  const snapRef = useRef(onSnapshot); snapRef.current = onSnapshot
  const voltRef = useRef(0)
  const ampRef = useRef(0)
  const lever = useRef()
  const [hoverSwitch, setHoverSwitch] = useState(false)
  const [, force] = useState(0)
  const battDisplay = useMemo(() => new DisplayTexture({ w: 256, h: 96, font: 60, fg: '#fde047' }), [])
  useEffect(() => () => battDisplay.dispose(), [battDisplay])

  const sim = useRef(null)
  if (!sim.current) {
    const s = {
      slot: null, switchOn: false, vIndex: 2, measurements: [], sparkUntil: 0,
      get voltage() { return VOLTAGES[this.vIndex] },
      get current() { return this.slot ? this.voltage / this.slot : (this.switchOn ? 99 : 0) },
      emit: ev => emitRef.current?.(ev),
    }
    s.setSlot = R => { s.slot = R; s.emit({ type: R ? 'resistor_in' : 'resistor_out', R }); force(n => n + 1) }
    s.toggleSwitch = () => {
      s.switchOn = !s.switchOn
      s.emit({ type: s.switchOn ? 'switch_on' : 'switch_off' })
      if (s.switchOn && !s.slot) { s.sparkUntil = performance.now() + 600; s.emit({ type: 'mistake', code: 'short_circuit' }) }
    }
    s.changeVoltage = d => { s.vIndex = Math.max(0, Math.min(VOLTAGES.length - 1, s.vIndex + d)); s.emit({ type: 'voltage', U: s.voltage }) }
    s.record = () => {
      if (!s.switchOn || !s.slot) { s.emit({ type: 'say', text: "Avval rezistorni qo'yib, kalitni yoping — keyin yozib oling.", key: 'misc_need_circuit' }); return }
      const m = { U: s.voltage, R: s.slot, I: +(s.voltage / s.slot).toFixed(3) }
      s.measurements = [...s.measurements, m]
      s.emit({ type: 'measure', m })
    }
    sim.current = s
  }

  useEffect(() => {
    if (!apiRef) return
    apiRef.current = {
      record: () => sim.current.record(),
      voltage: d => sim.current.changeVoltage(d),
      toggleSwitch: () => sim.current.toggleSwitch(),
    }
  }, [apiRef])

  useEffect(() => registerObject(store, {
    id: 'switch', pressable: true, radius: 0.05, priority: 2,
    getPos: v => v.copy(P.switch).add(tmpV.set(0, 0.02, 0)),
    onPress: () => sim.current.toggleSwitch(),
  }), [store])

  // Zanjir simlari: batareya -> kalit -> ampermetr -> rezistor -> batareya; voltmetr parallel
  const loop = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, B + 0.03, -0.06), new THREE.Vector3(-0.17, B + 0.03, 0.1), P.switch.clone().add(new THREE.Vector3(0, 0.01, 0)),
    new THREE.Vector3(0.12, B + 0.03, 0.1), P.amm.clone().add(new THREE.Vector3(-0.07, 0.01, 0)), new THREE.Vector3(0.2, B + 0.03, -0.1),
    SLOT.clone().add(new THREE.Vector3(0.05, 0.01, 0)), SLOT.clone().add(new THREE.Vector3(-0.05, 0.01, 0)),
    new THREE.Vector3(-0.08, B + 0.03, -0.16), new THREE.Vector3(-0.22, B + 0.03, -0.1),
  ], true, 'catmullrom', 0.2), [])
  const loopGeo = useMemo(() => new THREE.TubeGeometry(loop, 200, 0.003, 8, true), [loop])
  const vGeo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    SLOT.clone().add(new THREE.Vector3(0.05, 0.01, 0)), new THREE.Vector3(0.16, B + 0.05, -0.22), P.volt.clone().add(new THREE.Vector3(0.05, 0.02, 0.04)),
  ]), 60, 0.0025, 8), [])
  const vGeo2 = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    SLOT.clone().add(new THREE.Vector3(-0.05, 0.01, 0)), new THREE.Vector3(0.03, B + 0.05, -0.22), P.volt.clone().add(new THREE.Vector3(-0.05, 0.02, 0.04)),
  ]), 60, 0.0025, 8), [])
  useEffect(() => () => { loopGeo.dispose(); vGeo.dispose(); vGeo2.dispose() }, [loopGeo, vGeo, vGeo2])

  const onVMinus = useMemo(() => () => sim.current.changeVoltage(-1), [])
  const onVPlus = useMemo(() => () => sim.current.changeVoltage(1), [])
  const onRecord = useMemo(() => () => sim.current.record(), [])

  const acc = useRef(0)
  useFrame((_, dt) => {
    const s = sim.current
    const o = store.objects.get('switch')
    if (o && o.hovered !== hoverSwitch) setHoverSwitch(o.hovered)
    voltRef.current = s.switchOn && s.slot ? s.voltage : 0
    ampRef.current = s.switchOn ? Math.min(s.current, 1.2) : 0
    if (lever.current) lever.current.rotation.z += ((s.switchOn ? -0.05 : 0.65) - lever.current.rotation.z) * 0.2
    battDisplay.set(`${s.voltage.toFixed(1)} V`)
    acc.current += dt
    if (acc.current > 0.15) {
      acc.current = 0
      snapRef.current?.({ resistor: s.slot, switchOn: s.switchOn, voltage: s.voltage, current: s.slot && s.switchOn ? s.voltage / s.slot : 0, measurements: s.measurements })
    }
  })

  const s = sim.current
  return (
    <group>
      {/* sxema platasi */}
      <RoundedBox args={[0.86, 0.02, 0.6]} radius={0.008} smoothness={2} position={[0.06, B + 0.01, -0.06]} receiveShadow castShadow>
        <meshPhysicalMaterial color="#0f5132" roughness={0.45} clearcoat={0.5} />
      </RoundedBox>
      <mesh position={[0.06, B + 0.0205, -0.06]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.84, 0.58, 42, 29]} />
        <meshBasicMaterial color="#22c55e" wireframe transparent opacity={0.08} />
      </mesh>
      <mesh geometry={loopGeo} castShadow>
        <meshStandardMaterial color="#dc2626" roughness={0.4} />
      </mesh>
      <mesh geometry={vGeo}><meshStandardMaterial color="#111827" roughness={0.4} /></mesh>
      <mesh geometry={vGeo2}><meshStandardMaterial color="#111827" roughness={0.4} /></mesh>
      <Electrons curve={loop} sim={sim} />

      {/* batareya */}
      <group position={P.battery}>
        <RoundedBox args={[0.12, 0.07, 0.16]} radius={0.01} smoothness={3} position={[0, 0.035, 0]} castShadow>
          <meshPhysicalMaterial color="#1e3a8a" roughness={0.35} clearcoat={0.7} />
        </RoundedBox>
        <mesh position={[0, 0.071, 0.02]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.09, 0.034]} />
          <meshBasicMaterial map={battDisplay.texture} toneMapped={false} />
        </mesh>
        <mesh position={[0.035, 0.075, -0.055]}><cylinderGeometry args={[0.008, 0.008, 0.012, 16]} /><meshStandardMaterial color="#dc2626" metalness={0.6} roughness={0.3} /></mesh>
        <mesh position={[-0.035, 0.075, -0.055]}><cylinderGeometry args={[0.008, 0.008, 0.012, 16]} /><meshStandardMaterial color="#111827" metalness={0.6} roughness={0.3} /></mesh>
      </group>
      <Button3D id="v-minus" store={store} position={BTN.vMinus} label="U −" color="#64748b" onPress={onVMinus} />
      <Button3D id="v-plus" store={store} position={BTN.vPlus} label="U +" color="#f59e0b" onPress={onVPlus} />
      <Button3D id="record" store={store} position={BTN.record} label="Yozib olish" color="#10b981" size={0.044} onPress={onRecord} />

      {/* kalit */}
      <group position={P.switch}>
        <mesh position={[0, 0.01, 0]} castShadow>
          <boxGeometry args={[0.08, 0.02, 0.04]} />
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <group position={[-0.03, 0.022, 0]} ref={lever}>
          <mesh position={[0.03, 0, 0]}>
            <boxGeometry args={[0.065, 0.006, 0.012]} />
            <meshStandardMaterial color={hoverSwitch ? '#facc15' : '#cbd5e1'} metalness={0.8} roughness={0.25} emissive={hoverSwitch ? '#facc15' : '#000'} emissiveIntensity={hoverSwitch ? 0.4 : 0} />
          </mesh>
          <mesh position={[0.066, 0, 0]}>
            <sphereGeometry args={[0.008, 16, 12]} />
            <meshStandardMaterial color="#111827" roughness={0.4} />
          </mesh>
        </group>
        <HoverRing radius={0.045} visible={hoverSwitch} />
        <Html position={[0, 0.06, 0]} center distanceFactor={0.8} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className={`lab-chip ${hoverSwitch ? 'lab-chip--hot' : ''}`}>{s.switchOn ? 'Kalit: yopiq' : 'Kalit: ochiq'}</div>
        </Html>
      </group>

      {/* rezistor sloti */}
      <group position={SLOT}>
        {[-1, 1].map(sd => (
          <mesh key={sd} position={[sd * 0.05, 0.006, 0]} castShadow>
            <cylinderGeometry args={[0.008, 0.009, 0.016, 16]} />
            <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.25} />
          </mesh>
        ))}
        {!s.slot && (
          <mesh position={[0, 0.001, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[0.12, 0.04]} />
            <meshBasicMaterial color="#facc15" transparent opacity={0.35} toneMapped={false} />
          </mesh>
        )}
      </group>
      <Spark sim={sim} />

      <Meter position={P.amm} letter="A" max={1} unit="amper" valueRef={ampRef} color="#2563eb" />
      <Meter position={P.volt} letter="V" max={10} unit="volt" valueRef={voltRef} color="#dc2626" />

      {/* rezistorlar patnisi */}
      <mesh position={[0.28, B + 0.004, 0.16]} receiveShadow>
        <boxGeometry args={[0.36, 0.008, 0.08]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
      </mesh>
      {RESISTORS.map((r, i) => <ResistorBlock key={r.R} spec={r} index={i} sim={sim} store={store} />)}
    </group>
  )
}
