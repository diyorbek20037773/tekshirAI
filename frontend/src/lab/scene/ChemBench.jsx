// Kimyo stoli: kolba, reaktiv shishalari, tomizgich, metall idishi, isitgich.
// Ushlash -> kolba ustiga olib borish -> avtomatik egilib quyish. Reaksiyalar Mixture modelida.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox, Html } from '@react-three/drei'
import * as THREE from 'three'
import { BENCH_Y, registerObject, useLabStore } from '../input/store'
import { Mixture } from '../engine/chemistry'
import { REAGENTS } from '../engine/substances'
import { FlaskModel, BottleModel, DropperModel, DishModel, HoverRing, useGlass, flaskLevelY, FLASK_MOUTH_Y, BOTTLE_MOUTH_Y } from './glass'
import { Precipitate, Bubbles, FlaskGranules, granuleSources, PourStream, Droplet, Steam } from './effects'
import { DisplayTexture } from './textures'

const B = BENCH_Y
const FLASK_HOME = new THREE.Vector3(0.08, B, -0.02)
const HEATER_POS = new THREE.Vector3(0.44, B, -0.08)
const HEATER_TOP = 0.052
const LIQUID_SLOTS = [[-0.32, -0.13], [-0.19, -0.21], [-0.08, -0.1], [-0.38, 0.07], [-0.24, 0.09]]
const DROP_SLOTS = [[0.0, -0.28], [-0.12, 0.1]]
const SOLID_SLOTS = [[0.26, -0.3], [0.13, -0.34]]
const OVERFILL_ML = 235
const UP = new THREE.Vector3(0, 1, 0)

const tmpV = new THREE.Vector3()
const tmpQ = new THREE.Quaternion()

function isClear(hex) {
  const c = new THREE.Color(hex)
  return c.r + c.g + c.b > 2.5
}

// ── Isitgich (magnit aralashtirgichli plita) ────────────────────────────────
function HotPlate({ sim, store }) {
  const coil = useRef()
  const knob = useRef()
  const [hover, setHover] = useState(false)
  const display = useMemo(() => new DisplayTexture({ w: 256, h: 96, font: 58 }), [])
  useEffect(() => () => display.dispose(), [display])
  useEffect(() => registerObject(store, {
    id: 'heater-knob', pressable: true, radius: 0.06, priority: 2,
    getPos: v => v.set(HEATER_POS.x + 0.065, B + 0.03, HEATER_POS.z + 0.105),
    onPress: () => sim.current.toggleHeater(),
  }), [store, sim])
  useFrame((_, dt) => {
    const s = sim.current
    const o = store.objects.get('heater-knob')
    if (o && o.hovered !== hover) setHover(o.hovered)
    const t = s.onHeater ? s.mix.temp : s.plateTemp
    if (!s.onHeater) s.plateTemp += ((s.heaterOn ? 160 : 22) - s.plateTemp) * (1 - Math.exp(-dt * 0.15))
    if (coil.current) {
      const glow = Math.max(0, ((s.onHeater ? Math.max(s.mix.temp, s.heaterOn ? 60 : 0) : s.plateTemp) - 30) / 110)
      coil.current.material.emissiveIntensity = (s.heaterOn ? 0.4 : 0) + glow * 2.4
    }
    if (knob.current) knob.current.rotation.z += ((s.heaterOn ? -2.2 : 0) - knob.current.rotation.z) * 0.15
    display.set(`${Math.round(t)}°C`, s.heaterOn ? '#fb7185' : '#5eead4')
  })
  return (
    <group position={HEATER_POS}>
      <RoundedBox args={[0.2, 0.046, 0.25]} radius={0.012} smoothness={3} position={[0, 0.023, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#f4f6f9" roughness={0.35} clearcoat={0.6} />
      </RoundedBox>
      <mesh position={[0, 0.0465, -0.012]} receiveShadow>
        <cylinderGeometry args={[0.078, 0.078, 0.004, 48]} />
        <meshPhysicalMaterial color="#15171c" roughness={0.18} clearcoat={1} />
      </mesh>
      <mesh ref={coil} position={[0, 0.0485, -0.012]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.03, 0.066, 48]} />
        <meshStandardMaterial color="#2a0d0d" emissive="#ff3b1f" emissiveIntensity={0} transparent opacity={0.9} toneMapped={false} />
      </mesh>
      {/* old panel: displey + tugma */}
      <mesh position={[-0.035, 0.026, 0.1255]}>
        <planeGeometry args={[0.07, 0.026]} />
        <meshBasicMaterial map={display.texture} toneMapped={false} />
      </mesh>
      <group position={[0.065, 0.026, 0.128]}>
        <mesh ref={knob} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.016, 0.018, 0.016, 32]} />
          <meshStandardMaterial color={hover ? '#facc15' : '#1f2937'} roughness={0.4} emissive={hover ? '#facc15' : '#000'} emissiveIntensity={hover ? 0.4 : 0} />
        </mesh>
        <mesh position={[0, 0.011, 0.009]}>
          <boxGeometry args={[0.003, 0.009, 0.002]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      <Html position={[0, 0.12, 0.13]} center distanceFactor={0.9} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
        <div className={`lab-chip ${hover ? 'lab-chip--hot' : ''}`}>{hover ? (sim.current.heaterOn ? "Isitgichni o'chirish" : 'Isitgichni yoqish') : 'Isitgich'}</div>
      </Html>
    </group>
  )
}

// ── Kolba (ichidagi barcha effektlar bilan) ─────────────────────────────────
function Flask({ sim, store, glass }) {
  const g = useRef()
  const [vis, setVis] = useState(() => sim.current.mix.visual())
  const [hover, setHover] = useState(false)
  const acc = useRef(0)
  useEffect(() => registerObject(store, {
    id: 'flask', grabbable: true, radius: 0.085, priority: 0,
    getPos: v => v.copy(sim.current.flaskPos).add(tmpV.set(0, 0.11, 0)),
    onGrab: () => { sim.current.flaskHeld = true },
    onRelease: () => {
      const s = sim.current
      s.flaskHeld = false
      const dHeater = Math.hypot(s.flaskPos.x - HEATER_POS.x, s.flaskPos.z - HEATER_POS.z)
      s.onHeater = dHeater < 0.17
      s.emit({ type: s.onHeater ? 'flask_on_heater' : 'flask_home' })
    },
  }), [store, sim])

  useFrame((_, dt) => {
    const s = sim.current
    const o = store.objects.get('flask')
    if (o && o.hovered !== hover) setHover(o.hovered)
    // joylashuv
    let target
    if (o?.held != null) {
      const c = store.cursors[o.held]
      target = tmpV.set(c.pos.x, Math.max(c.pos.y - 0.11, B + 0.06), c.pos.z)
    } else if (s.onHeater) target = tmpV.set(HEATER_POS.x, B + HEATER_TOP, HEATER_POS.z - 0.012)
    else target = tmpV.copy(FLASK_HOME)
    s.flaskPos.lerp(target, 1 - Math.exp(-dt * 12))
    if (g.current) {
      g.current.position.copy(s.flaskPos)
      // ushlanganda biroz chayqaladi
      const sway = o?.held != null ? Math.sin(performance.now() / 260) * 0.04 : 0
      g.current.rotation.z += (sway - g.current.rotation.z) * 0.1
    }
    acc.current += dt
    if (acc.current > 0.09) { acc.current = 0; setVis(s.mix.visual()) }
  })

  const zn = vis.granules.Zn + vis.granules.Mg + vis.granules.Cu
  const metalColor = vis.granules.Zn ? REAGENTS.Zn.color : vis.granules.Mg ? REAGENTS.Mg.color : REAGENTS.Cu.color
  const shrink = (() => {
    const s = sim.current
    const added = s.metalAdded || 0
    const left = (s.mix.solids.Zn + s.mix.solids.Mg + s.mix.solids.Cu)
    return added > 0 ? Math.cbrt(Math.max(0.05, left / added)) : 1
  })()
  return (
    <group ref={g}>
      <FlaskModel glass={glass} liquid={{ level: vis.level, color: vis.color, opacity: vis.opacity }}>
        {vis.precip.map(p => <Precipitate key={p.id} color={p.color} count={p.count} levelMl={vis.level} />)}
        {zn > 0 && <FlaskGranules count={zn} color={metalColor} shrink={shrink} />}
        <Bubbles intensity={vis.bubbles + (vis.boiling ? 0.6 : 0)} levelMl={vis.level} sources={zn > 0 && vis.bubbles > 0.05 ? granuleSources(zn) : null} />
      </FlaskModel>
      <Steam strength={vis.steam} origin={[0, FLASK_MOUTH_Y, 0]} />
      <HoverRing radius={0.052} visible={hover} />
      <Html position={[0, 0.185, 0]} center distanceFactor={0.85} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
        <div className="lab-flask-chip">
          <span>{Math.round(vis.level)} ml</span>
          {vis.pH != null && <span>pH {vis.pH.toFixed(1)}</span>}
          <span className={vis.temp > 40 ? 'hot' : ''}>{Math.round(vis.temp)}°C</span>
        </div>
      </Html>
    </group>
  )
}

// ── Ushlanadigan reaktiv (shisha / tomizgich / idish) ─────────────────────
function ReagentItem({ id, kind, home, sim, store, glass }) {
  const reagent = REAGENTS[id]
  const g = useRef()
  const [hover, setHover] = useState(false)
  const [ml, setMl] = useState(200)
  const [count, setCount] = useState(8)
  const st = useRef({ pos: new THREE.Vector3(home[0], B, home[1]), tilt: 0, pourT: 0, dropT: 0, solidT: 0, ml: 200, count: 8, axis: new THREE.Vector3(1, 0, 0) })
  const homeV = useMemo(() => new THREE.Vector3(home[0], B, home[1]), [home])
  const grabH = kind === 'liquid' ? 0.095 : kind === 'drops' ? 0.1 : 0.02

  useEffect(() => registerObject(store, {
    id: `r-${id}`, grabbable: true, radius: kind === 'solid' ? 0.07 : 0.06, priority: 1,
    getPos: v => v.copy(st.current.pos).add(tmpV.set(0, grabH, 0)),
    onGrab: () => sim.current.emit({ type: 'grab', reagent: id }),
    onRelease: () => { st.current.pourT = 0; sim.current.stopStream(id) },
  }), [store, sim, id, kind, grabH])

  useFrame((_, dt) => {
    const s = sim.current
    const o = store.objects.get(`r-${id}`)
    if (o && o.hovered !== hover) setHover(o.hovered)
    const p = st.current
    let pouring = false
    const target = tmpV
    let tiltTarget = 0
    if (o?.held != null) {
      const c = store.cursors[o.held]
      target.set(c.pos.x, Math.max(c.pos.y - grabH, B + 0.11), c.pos.z)
      // kolba ustidami?
      const mouth = s.flaskPos
      const dxz = Math.hypot(target.x - mouth.x, target.z - mouth.z)
      if (dxz < 0.14 && target.y > mouth.y + FLASK_MOUTH_Y - 0.06 && !s.flaskHeld) {
        pouring = true
        tiltTarget = kind === 'liquid' ? 1.95 : kind === 'drops' ? 2.7 : 1.5
        // egilish o'qi: kolbaga yo'nalishga perpendikulyar
        const dir = new THREE.Vector3(mouth.x - target.x, 0, mouth.z - target.z)
        if (dir.lengthSq() < 1e-5) dir.set(1, 0, 0)
        dir.normalize()
        p.axis.set(dir.z, 0, -dir.x)
        // og'iz kolba og'zi ustiga tushadigan holat
        const lipLocal = new THREE.Vector3(0, kind === 'liquid' ? BOTTLE_MOUTH_Y : kind === 'drops' ? 0.12 : 0.03, 0)
        tmpQ.setFromAxisAngle(p.axis, p.tilt)
        const lipWorld = lipLocal.applyQuaternion(tmpQ)
        const want = new THREE.Vector3(mouth.x, mouth.y + FLASK_MOUTH_Y + (kind === 'drops' ? 0.05 : 0.035), mouth.z).sub(lipWorld)
        target.lerp(want, 0.85)
      }
    } else {
      target.copy(homeV)
    }
    p.pos.lerp(target, 1 - Math.exp(-dt * (o?.held != null ? 13 : 8)))
    p.tilt += (tiltTarget - p.tilt) * (1 - Math.exp(-dt * 6))
    if (g.current) {
      g.current.position.copy(p.pos)
      g.current.quaternion.setFromAxisAngle(p.axis, p.tilt)
    }

    // Quyish faqat yetarlicha egilganda
    const ready = pouring && p.tilt > (kind === 'drops' ? 2.2 : kind === 'liquid' ? 1.45 : 1.1)
    if (!ready) {
      p.pourT = 0
      if (s.stream.owner === id) s.stopStream(id)
      return
    }
    if (!s.allowPour(id)) return
    const mouthY = s.flaskPos.y + FLASK_MOUTH_Y
    const surfaceY = s.flaskPos.y + flaskLevelY(s.mix.totalVol)
    const lip = new THREE.Vector3(0, kind === 'liquid' ? BOTTLE_MOUTH_Y : kind === 'drops' ? 0.12 : 0.03, 0)
      .applyQuaternion(g.current.quaternion).add(p.pos)

    if (kind === 'liquid') {
      if (p.ml <= 0.5) { s.stopStream(id); emitRef.current?.({ type: 'say', text: `${reagent.formula} shishasi bo'shab qoldi.`, key: 'misc_bottle_empty' }); return }
      p.pourT += dt
      let rate = Math.min(10, 2.5 + p.pourT * 5) // ml/s — boshida sekin, keyin tezlashadi
      if (s.mix.flags.pink && (reagent.group === 'acid')) rate = Math.min(rate, 4.5) // titrlash — sekinroq
      if (performance.now() < s.pauseUntil) { s.stopStream(id); return }
      const amount = Math.min(rate * dt, p.ml, Math.max(0, OVERFILL_ML + 5 - s.mix.totalVol))
      if (amount <= 0) { s.overfill(); s.stopStream(id); return }
      p.ml -= amount
      s.startStream(id, lip, new THREE.Vector3(s.flaskPos.x, Math.min(surfaceY, mouthY), s.flaskPos.z), reagent.color, isClear(reagent.color) ? 0.45 : 0.85)
      s.pour(id, amount)
      if (Math.abs(p.ml - ml) > 1) setMl(p.ml)
    } else if (kind === 'drops') {
      p.dropT += dt
      if (p.dropT > 0.55 && !s.drop.active) {
        p.dropT = 0
        s.drop.active = true
        s.drop.t = 0
        s.drop.pos.copy(lip)
        s.drop.stopY = Math.min(surfaceY, mouthY)
        s.drop.color = reagent.color
        s.drop.onLand = () => s.addDrop(id)
      }
    } else if (kind === 'solid') {
      p.solidT += dt
      if (p.solidT > 0.45 && p.count > 0) {
        p.solidT = 0
        p.count--
        setCount(p.count)
        s.addSolid(id)
      }
    }
  })

  return (
    <group>
      <group ref={g}>
        {kind === 'liquid' && <BottleModel glass={glass} reagent={reagent} ml={ml} capOff={hover || store.objects.get(`r-${id}`)?.held != null} />}
        {kind === 'drops' && <DropperModel glass={glass} reagent={reagent} />}
        {kind === 'solid' && <DishModel glass={glass} reagent={reagent} count={count} />}
      </group>
      <group position={[home[0], B, home[1]]}>
        <HoverRing radius={kind === 'solid' ? 0.05 : 0.038} visible={hover} />
      </group>
      {hover && (
        <Html position={[st.current.pos.x, B + 0.22, st.current.pos.z]} center distanceFactor={0.85} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className="lab-chip">{reagent.formula} — {reagent.name}</div>
        </Html>
      )}
    </group>
  )
}

// ── Asosiy komponent ────────────────────────────────────────────────────────
export default function ChemBench({ quality, selected, experiment, mode, apiRef, onEvent, onSnapshot }) {
  const store = useLabStore()
  const glass = useGlass(quality)
  const emitRef = useRef(onEvent)
  emitRef.current = onEvent
  const snapRef = useRef(onSnapshot)
  snapRef.current = onSnapshot
  const streamRef = useRef({ active: false, from: new THREE.Vector3(), to: new THREE.Vector3(), color: '#fff', owner: null })
  const dropRef = useRef({ active: false, pos: new THREE.Vector3(), stopY: 0, t: 0, color: '#fff', onLand: null })

  const sim = useRef(null)
  if (!sim.current) {
    const s = {
      mix: new Mixture(250),
      flaskPos: FLASK_HOME.clone(),
      flaskHeld: false,
      onHeater: false,
      heaterOn: false,
      plateTemp: 22,
      seen: new Set(),
      h2Seconds: 0,
      pauseUntil: 0,
      used: new Set(),
      metalAdded: 0,
      emptyHeatT: 0,
      stream: streamRef.current,
      drop: dropRef.current,
      selected: [],
      emit: ev => emitRef.current?.(ev),
      say: text => emitRef.current?.({ type: 'say', text }),
    }
    s.handleReactions = evs => {
      for (const e of evs) {
        s.seen.add(e.id)
        if (e.id === 'pink_off' && s.stream.active) s.pauseUntil = performance.now() + 1300 // rang o'zgardi — to'xtash imkoniyati
        s.emit(e)
      }
    }
    s.noteUse = id => {
      if (s.used.has(id)) return
      s.used.add(id)
      s.emit({ type: 'use', reagent: id })
    }
    s.pour = (id, ml) => { s.noteUse(id); s.handleReactions(s.mix.addLiquid(id, ml)) }
    s.addDrop = id => { s.noteUse(id); s.handleReactions(s.mix.addDrops(id, 1)); s.emit({ type: 'drop', reagent: id }) }
    s.addSolid = id => { s.noteUse(id); s.metalAdded += 0.2; s.handleReactions(s.mix.addSolid(id, 0.2, 1)) }
    s.allowPour = () => !s.flaskHeld
    s.overfill = () => { if (!s.overfilled) { s.overfilled = true; s.emit({ type: 'mistake', code: 'overfill' }) } }
    s.startStream = (owner, from, to, color, op) => {
      const st = s.stream
      st.active = true; st.owner = owner; st.from.copy(from); st.to.copy(to); st.color = color; st.opacityHint = op
    }
    s.stopStream = owner => { if (!owner || s.stream.owner === owner) { s.stream.active = false; s.stream.owner = null } }
    s.toggleHeater = () => {
      s.heaterOn = !s.heaterOn
      s.emit({ type: s.heaterOn ? 'heater_on' : 'heater_off' })
    }
    s.resetFlask = () => {
      s.mix.reset(); s.seen.clear(); s.h2Seconds = 0; s.overfilled = false; s.metalAdded = 0; s.used.clear()
      s.emit({ type: 'flask_reset' })
    }
    sim.current = s
  }

  // HUD uchun API
  useEffect(() => {
    if (!apiRef) return
    apiRef.current = {
      resetFlask: () => sim.current.resetFlask(),
      toggleHeater: () => sim.current.toggleHeater(),
      isHeaterOn: () => sim.current.heaterOn,
    }
  }, [apiRef])

  useEffect(() => { sim.current.selected = selected }, [selected])

  const layout = useMemo(() => {
    let li = 0, di = 0, si = 0
    return selected.map(id => {
      const r = REAGENTS[id]
      if (!r) return null
      if (r.kind === 'liquid' && li < LIQUID_SLOTS.length) return { id, kind: 'liquid', home: LIQUID_SLOTS[li++] }
      if (r.kind === 'drops' && di < DROP_SLOTS.length) return { id, kind: 'drops', home: DROP_SLOTS[di++] }
      if (r.kind === 'solid' && si < SOLID_SLOTS.length) return { id, kind: 'solid', home: SOLID_SLOTS[si++] }
      return null
    }).filter(Boolean)
  }, [selected])

  // Vaqt jarayonlari + snapshot
  const snapAcc = useRef(0)
  useFrame((_, dt) => {
    const s = sim.current
    const step = Math.min(dt, 0.1)
    const heating = s.heaterOn && s.onHeater && !s.flaskHeld
    s.handleReactions(s.mix.tick(step, { heaterOn: heating, heaterTemp: 98 }))
    if (s.mix.gasRate > 1e-6 && s.seen.has('h2')) s.h2Seconds += step
    if (heating && s.mix.empty) {
      s.emptyHeatT += step
      if (s.emptyHeatT > 1.5 && !s.emptyHeatWarned) { s.emptyHeatWarned = true; s.emit({ type: 'mistake', code: 'empty_heat' }) }
    } else s.emptyHeatT = 0
    snapAcc.current += dt
    if (snapAcc.current > 0.15) {
      snapAcc.current = 0
      snapRef.current?.({
        selected: s.selected,
        mix: s.mix.summary(),
        seen: new Set(s.seen),
        heaterOn: s.heaterOn,
        onHeater: s.onHeater,
        h2Seconds: s.h2Seconds,
        temp: s.mix.temp,
        pH: s.mix.pH,
      })
    }
  })

  return (
    <group>
      <HotPlate sim={sim} store={store} />
      <Flask sim={sim} store={store} glass={glass} />
      {layout.map(it => <ReagentItem key={it.id} {...it} sim={sim} store={store} glass={glass} />)}
      <PourStream streamRef={streamRef} />
      <Droplet dropRef={dropRef} />
      {/* stol ustidagi dekor: yuvish idishi va shtativ */}
      <group position={[0.68, B, 0.08]}>
        <mesh position={[0, 0.06, 0]} castShadow>
          <cylinderGeometry args={[0.032, 0.035, 0.12, 24]} />
          <meshPhysicalMaterial color="#e2f2ff" roughness={0.3} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0, 0.13, 0]}>
          <cylinderGeometry args={[0.012, 0.02, 0.025, 16]} />
          <meshStandardMaterial color="#e11d48" roughness={0.5} />
        </mesh>
      </group>
      <group position={[0.7, B, -0.3]}>
        <mesh position={[0, 0.006, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.14, 0.012, 0.1]} />
          <meshStandardMaterial color="#1f2937" roughness={0.5} />
        </mesh>
        <mesh position={[-0.04, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.005, 0.005, 0.4, 12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0.0, 0.3, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.035, 0.004, 8, 32]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.25} />
        </mesh>
      </group>
    </group>
  )
}
