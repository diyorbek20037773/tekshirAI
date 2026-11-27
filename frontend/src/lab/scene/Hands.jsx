// 3D qo'llar — anatomik qo'l modeli (25 suyakli skelet) MediaPipe 21 nuqtasi bilan boshqariladi.
//
// Model: WebXR "generic-hand" (immersive-web/webxr-input-profiles, MIT litsenziyasi) —
// public/lab-hands/{left,right}.glb. Suyaklar tekis (hammasi Armature ostida) va WebXR qoidasiga
// ko'ra yo'naltirilgan: suyakning −Z o'qi barmoq uchiga, +Y o'qi qo'l orqasiga qaraydi.
// Biz har kadrda har bir suyakning dunyo holatini (pozitsiya + burilish) hisoblaymiz,
// teri (skinned mesh) suyaklar bilan tabiiy egiladi.
//
// Ko'rinish birinchi shaxsdan: qo'l stol ustiga cho'zilgan, kafti pastga, biz qo'l orqasini ko'ramiz.
// Sichqoncha rejimida yorug' halqa-kursor ko'rsatiladi.
import { Suspense, useMemo, useRef, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { useLabStore, BENCH_Y } from '../input/store'
import { skinTextures } from './textures'

const PALM_LEN = 0.088          // bilak markazidan o'rta barmoq asosigacha (metr)
const TILT = { table: -1.2, vertical: -0.25 }

// MediaPipe indekslari -> WebXR bo'g'inlari. Kaft suyaklari (metacarpal) MediaPipe'da yo'q —
// bilak va barmoq asosi orasidan olinadi.
const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky']
const FINGER_MP = { index: [5, 6, 7, 8], middle: [9, 10, 11, 12], ring: [13, 14, 15, 16], pinky: [17, 18, 19, 20] }
const META_T = { index: 0.2, middle: 0.18, ring: 0.2, pinky: 0.24 }

const STYLES = {
  skin: { color: '#e9b394', rough: 0.52, sheen: '#ffd6c4', sheenAmt: 0.55, clear: 0.12, sleeve: '#f4f6f9', cuff: '#e9b394' },
  glove: { color: '#4a7fe6', rough: 0.4, sheen: '#b9d2ff', sheenAmt: 0.6, clear: 0.35, sleeve: '#f4f6f9', cuff: '#3566cc' },
}

const V = () => new THREE.Vector3()
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), qT = new THREE.Quaternion()
const vX = V(), vY = V(), vZ = V(), vP = V(), vS = V()

function basisQuat(forward, upHint, out) {
  // WebXR: −Z = forward (bo'g'indan keyingi bo'g'inga), +Y = qo'l orqasi
  vZ.copy(forward).multiplyScalar(-1).normalize()
  vY.copy(upHint).addScaledVector(vZ, -upHint.dot(vZ))
  if (vY.lengthSq() < 1e-8) vY.set(0, 1, 0).addScaledVector(vZ, -vZ.y)
  vY.normalize()
  vX.crossVectors(vY, vZ).normalize()
  mA.makeBasis(vX, vY, vZ)
  return out.setFromRotationMatrix(mA)
}

function useHandAssets() {
  const left = useGLTF('/lab-hands/left.glb')
  const right = useGLTF('/lab-hands/right.glb')
  return { left, right }
}

function RealHand({ cursor, store, assets }) {
  const group = useRef()
  const marker = useRef()
  const forearm = useRef()
  const sleeve = useRef()
  const sleeveRim = useRef()
  const skin = skinTextures()

  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    roughness: 0.5, metalness: 0, sheen: 0.55, sheenRoughness: 0.45, clearcoat: 0.12, clearcoatRoughness: 0.6,
    normalMap: skin.normal, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.9,
  }), [skin])
  useEffect(() => {
    mat.onBeforeCompile = shader => {
      shader.uniforms.uSkin = { value: 1 }
      mat.userData.shader = shader
      shader.fragmentShader = 'uniform float uSkin;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
        // Teri chetida yorug'lik ichidan o'tib qizg'ish ko'rinadi (SSS taqlidi) + yumshoq "wrap" diffuz
        float skinRim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.2);
        outgoingLight += vec3(0.92, 0.32, 0.2) * skinRim * 0.28 * uSkin * diffuseColor.rgb;
        outgoingLight += diffuseColor.rgb * vec3(0.10, 0.045, 0.035) * uSkin;
        #include <opaque_fragment>`)
    }
    mat.needsUpdate = true
  }, [mat])
  const nailMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#f3cfc4', roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.15, sheen: 0.3 }), [])
  const nailGeo = useMemo(() => new THREE.SphereGeometry(1, 20, 12), [])
  const nails = useRef([])
  const sleeveMat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#f4f6f9', roughness: 0.85, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.8 }), [])
  const armGeo = useMemo(() => new THREE.CylinderGeometry(1, 1.25, 1, 32, 1, false), [])
  // yeng cheti: halqa qo'l o'qiga (mahalliy Y) perpendikulyar tekislikda yotadi
  const rimGeo = useMemo(() => new THREE.TorusGeometry(1, 0.07, 10, 40).rotateX(Math.PI / 2), [])
  useEffect(() => () => { mat.dispose(); sleeveMat.dispose(); armGeo.dispose(); rimGeo.dispose(); nailMat.dispose(); nailGeo.dispose() }, [mat, sleeveMat, armGeo, rimGeo, nailMat, nailGeo])

  // ikkala qo'l modelining mustaqil nusxasi (har birining o'z skeleti)
  const models = useMemo(() => {
    const make = gltf => {
      const root = cloneSkinned(gltf.scene)
      const bones = {}
      let mesh = null
      root.traverse(o => {
        if (o.isBone) bones[o.name] = o
        if (o.isSkinnedMesh) { mesh = o; o.material = mat; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true }
      })
      const armature = root.getObjectByName('Armature') || root
      return { root, bones, mesh, armature }
    }
    return { left: make(assets.left), right: make(assets.right) }
  }, [assets, mat])

  const target = useMemo(() => Array.from({ length: 21 }, V), [])
  const pts = useMemo(() => Array.from({ length: 21 }, V), [])
  const vis = useRef(0)
  const fresh = useRef(true)
  const styleRef = useRef(null)
  const joint = useMemo(() => ({}), [])

  useFrame((_, dt) => {
    const c = cursor
    const show = c.active && c.source === 'hand' && c.landmarks
    vis.current += ((show ? 1 : 0) - vis.current) * Math.min(1, dt * 10)
    if (group.current) group.current.visible = vis.current > 0.03
    if (marker.current) marker.current.visible = !!show
    if (!show) { fresh.current = true; return }

    // uslub
    const st = STYLES[store.settings.handStyle] || STYLES.skin
    if (styleRef.current !== st) {
      styleRef.current = st
      mat.color.set(st.color); mat.roughness = st.rough; mat.sheenColor.set(st.sheen); mat.sheen = st.sheenAmt; mat.clearcoat = st.clear
      mat.map = st === STYLES.skin ? skin.color : null
      mat.normalScale.setScalar(st === STYLES.skin ? 0.35 : 0.12)
      mat.needsUpdate = true
      if (mat.userData.shader) mat.userData.shader.uniforms.uSkin.value = st === STYLES.skin ? 1 : 0.25
      sleeveMat.color.set(st.sleeve)
    }
    mat.emissive.set(st.color)
    mat.emissiveIntensity += ((c.pinch ? 0.12 : 0) - mat.emissiveIntensity) * 0.2

    // ── nuqtalar: kadr -> izotrop birliklar -> birinchi shaxs -> egilish -> dunyo ──
    const lm = c.landmarks
    const A = store.vision.aspect || 4 / 3
    vP.set(-lm[0].x * A, -lm[0].y, (lm[0].z || 0) * A)
    vS.set(-lm[9].x * A, -lm[9].y, (lm[9].z || 0) * A)
    const k = PALM_LEN / Math.max(vP.distanceTo(vS), 1e-3)
    const ax = (lm[4].x + lm[8].x) / 2, ay = (lm[4].y + lm[8].y) / 2, az = ((lm[4].z || 0) + (lm[8].z || 0)) / 2
    const tilt = TILT[store.settings.handMode] ?? TILT.table
    const cs = Math.cos(tilt), sn = Math.sin(tilt)
    for (let i = 0; i < 21; i++) {
      const p = lm[i]
      const x = -(p.x - ax) * A * k
      const y = -(p.y - ay) * k
      const z = ((p.z || 0) - az) * A * k * 1.1
      target[i].set(c.pos.x + x, c.pos.y + (y * cs - z * sn), c.pos.z + (y * sn + z * cs))
    }
    const a = fresh.current ? 1 : 1 - Math.exp(-dt * 30)
    for (let i = 0; i < 21; i++) pts[i].lerp(target[i], a)
    fresh.current = false

    // ── qaysi qo'l: MediaPipe (ko'zgusiz kadr) 'Left' deb bergani — haqiqiy o'ng qo'l ──
    const isRight = !String(c.handed || '').startsWith('Right')
    const model = isRight ? models.right : models.left
    const other = isRight ? models.left : models.right
    model.root.visible = true
    other.root.visible = false

    // kaft tekisligi va qo'l orqasi yo'nalishi
    const lateral = V().subVectors(pts[5], pts[17]).normalize()        // jimjiloqdan ko'rsatkichga (bosh barmoq tomonga)
    const along = V().subVectors(pts[9], pts[0]).normalize()
    const n = V().crossVectors(lateral, along).normalize()
    const dorsal = isRight ? n.clone().negate() : n.clone()
    const thumbUp = V().copy(dorsal).multiplyScalar(0.5).addScaledVector(lateral, 0.86).normalize()

    // bo'g'in pozitsiyalari (WebXR nomlari)
    joint.wrist = pts[0]
    joint['thumb-metacarpal'] = pts[1]
    joint['thumb-phalanx-proximal'] = pts[2]
    joint['thumb-phalanx-distal'] = pts[3]
    joint['thumb-tip'] = pts[4]
    for (const f of FINGER_NAMES) {
      const [m, p1, p2, t] = FINGER_MP[f]
      joint[`${f}-finger-metacarpal`] = (joint[`${f}-finger-metacarpal`] || V()).lerpVectors(pts[0], pts[m], META_T[f])
      joint[`${f}-finger-phalanx-proximal`] = pts[m]
      joint[`${f}-finger-phalanx-intermediate`] = pts[p1]
      joint[`${f}-finger-phalanx-distal`] = pts[p2]
      joint[`${f}-finger-tip`] = pts[t]
    }
    // tirnoqlar (faqat teri uslubida)
    const showNails = st === STYLES.skin
    const NAILS = [['thumb', 3, 4, thumbUp, 1.12], ['index', 7, 8, dorsal, 1], ['middle', 11, 12, dorsal, 1.04], ['ring', 15, 16, dorsal, 0.98], ['pinky', 19, 20, dorsal, 0.86]]
    NAILS.forEach(([, a, b, up, sz], i) => {
      const nm = nails.current[i]
      if (!nm) return
      nm.visible = showNails
      if (!showNails) return
      const f = V().subVectors(pts[b], pts[a])
      const len = f.length()
      f.normalize()
      basisQuat(f, up, qT)
      const r = 0.0062 * sz
      nm.position.copy(pts[a]).addScaledVector(f, len * 0.6).add(V().set(0, 1, 0).applyQuaternion(qT).multiplyScalar(r * 0.92))
      nm.quaternion.copy(qT)
      nm.scale.set(r * 0.82, r * 0.22, Math.max(len * 0.42, r * 0.9))
    })

    const chains = [
      ['wrist', 'middle-finger-phalanx-proximal', dorsal],
      ['thumb-metacarpal', 'thumb-phalanx-proximal', thumbUp],
      ['thumb-phalanx-proximal', 'thumb-phalanx-distal', thumbUp],
      ['thumb-phalanx-distal', 'thumb-tip', thumbUp],
      ['thumb-tip', null, thumbUp, 'thumb-phalanx-distal'],
    ]
    for (const f of FINGER_NAMES) {
      const nm = s => `${f}-finger-${s}`
      chains.push([nm('metacarpal'), nm('phalanx-proximal'), dorsal])
      chains.push([nm('phalanx-proximal'), nm('phalanx-intermediate'), dorsal])
      chains.push([nm('phalanx-intermediate'), nm('phalanx-distal'), dorsal])
      chains.push([nm('phalanx-distal'), nm('tip'), dorsal])
      chains.push([nm('tip'), null, dorsal, nm('phalanx-distal')])
    }

    // Armature (ota) koordinatalariga o'tkazish
    model.armature.updateWorldMatrix(true, false)
    mB.copy(model.armature.matrixWorld).invert()
    const fwd = V()
    for (const [name, next, up, prev] of chains) {
      const bone = model.bones[name]
      if (!bone) continue
      const p = joint[name]
      if (next) fwd.subVectors(joint[next], p)
      else fwd.subVectors(p, joint[prev])
      if (fwd.lengthSq() < 1e-10) continue
      basisQuat(fwd, up, qT)
      mA.compose(p, qT, vS.set(1, 1, 1))
      mA.premultiply(mB)
      mA.decompose(bone.position, bone.quaternion, bone.scale)
    }

    // ── bilak -> xalat yengi ──
    const W = pts[0]
    const back = V().subVectors(pts[0], pts[9]).normalize()
    const width = pts[5].distanceTo(pts[17])
    if (forearm.current) {
      const len = 0.12
      forearm.current.position.copy(W).addScaledVector(back, len / 2 + 0.01)
      forearm.current.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, back)
      forearm.current.scale.set(width * 0.42, len, width * 0.34)
    }
    if (sleeve.current) {
      const len = 0.4
      sleeve.current.position.copy(W).addScaledVector(back, 0.1 + len / 2)
      sleeve.current.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, back)
      sleeve.current.scale.set(width * 0.62, len, width * 0.56)
    }
    if (sleeveRim.current) {
      sleeveRim.current.position.copy(W).addScaledVector(back, 0.1)
      sleeveRim.current.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, back)
      sleeveRim.current.scale.set(width * 0.63, width * 0.63, width * 0.57)
    }

    // stol ustidagi belgi
    if (marker.current) {
      marker.current.position.set(c.pos.x, BENCH_Y + 0.003, c.pos.z)
      const hgt = Math.max(0, c.pos.y - BENCH_Y)
      marker.current.scale.setScalar(0.018 + hgt * 0.06)
      marker.current.material.opacity = Math.max(0.12, 0.55 - hgt * 1.2) * (c.pinch ? 1.4 : 1)
      marker.current.material.color.set(c.holding ? '#22d3ee' : c.hover ? '#facc15' : '#ffffff')
    }
  })

  return (
    <group>
      <group ref={group} visible={false}>
        <primitive object={models.left.root} />
        <primitive object={models.right.root} />
        {[0, 1, 2, 3, 4].map(i => <mesh key={'n' + i} ref={el => { nails.current[i] = el }} geometry={nailGeo} material={nailMat} frustumCulled={false} />)}
        <mesh ref={forearm} geometry={armGeo} material={mat} castShadow frustumCulled={false} />
        <mesh ref={sleeve} geometry={armGeo} material={sleeveMat} castShadow frustumCulled={false} />
        <mesh ref={sleeveRim} geometry={rimGeo} material={sleeveMat} frustumCulled={false} />
      </group>
      <mesh ref={marker} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.7, 1, 40]} />
        <meshBasicMaterial transparent opacity={0.4} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

function HandsWithModels({ store }) {
  const assets = useHandAssets()
  return store.cursors.map(c => <RealHand key={c.id} cursor={c} store={store} assets={assets} />)
}

function MouseCursor({ cursor }) {
  const g = useRef()
  const ring = useRef()
  const dot = useRef()
  useFrame(({ clock }) => {
    if (!g.current) return
    const show = cursor.active && cursor.source === 'mouse'
    g.current.visible = show
    if (!show) return
    g.current.position.copy(cursor.pos)
    const s = (cursor.pinch ? 0.8 : 1) * (1 + Math.sin(clock.elapsedTime * 5) * 0.04)
    ring.current.scale.setScalar(s)
    ring.current.material.color.set(cursor.holding ? '#22d3ee' : cursor.hover ? '#facc15' : '#ffffff')
    dot.current.material.color.copy(ring.current.material.color)
  })
  return (
    <group ref={g}>
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.014, 0.019, 40]} />
        <meshBasicMaterial transparent opacity={0.95} toneMapped={false} depthTest={false} />
      </mesh>
      <mesh ref={dot}>
        <sphereGeometry args={[0.004, 12, 10]} />
        <meshBasicMaterial toneMapped={false} depthTest={false} />
      </mesh>
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.0006, 0.0006, 0.3, 6]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.25} depthWrite={false} />
      </mesh>
    </group>
  )
}

export default function Hands() {
  const store = useLabStore()
  return (
    <group>
      <Suspense fallback={null}>
        <HandsWithModels store={store} />
      </Suspense>
      {store.cursors.map(c => <MouseCursor key={'m' + c.id} cursor={c} />)}
    </group>
  )
}

useGLTF.preload('/lab-hands/left.glb')
useGLTF.preload('/lab-hands/right.glb')
