// Umumiy 3D boshqaruv elementlari (bosiladigan tugma).
import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { registerObject } from '../input/store'

const tmpV = new THREE.Vector3()

export function Button3D({ id, position, label, color = '#2563eb', onPress, store, size = 0.034 }) {
  const [hover, setHover] = useState(false)
  const cap = useRef()
  const pressT = useRef(0)
  useEffect(() => registerObject(store, {
    id, pressable: true, radius: 0.045, priority: 3,
    getPos: v => v.copy(position).add(tmpV.set(0, 0.02, 0)),
    onPress: () => { pressT.current = 0.18; onPress() },
  }), [store, id, position, onPress])
  useFrame((_, dt) => {
    const o = store.objects.get(id)
    if (o && o.hovered !== hover) setHover(o.hovered)
    pressT.current = Math.max(0, pressT.current - dt)
    if (cap.current) cap.current.position.y = 0.014 - (pressT.current > 0 ? 0.006 : 0)
  })
  return (
    <group position={position}>
      <mesh position={[0, 0.005, 0]} castShadow>
        <cylinderGeometry args={[size * 0.62, size * 0.68, 0.01, 32]} />
        <meshStandardMaterial color="#1f2937" roughness={0.5} />
      </mesh>
      <mesh ref={cap} position={[0, 0.014, 0]}>
        <cylinderGeometry args={[size * 0.5, size * 0.5, 0.01, 32]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={hover ? 0.9 : 0.25} roughness={0.35} />
      </mesh>
      <Html position={[0, 0.045, 0]} center distanceFactor={0.8} style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
        <div className={`lab-chip ${hover ? 'lab-chip--hot' : ''}`}>{label}</div>
      </Html>
    </group>
  )
}

