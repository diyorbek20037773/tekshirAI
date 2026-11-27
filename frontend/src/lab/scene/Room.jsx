// Laboratoriya xonasi — to'liq protsedural (GLB'siz): stollar, deraza, shkaf, javonlar, doska.
import { useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBox, Environment, Lightformer } from '@react-three/drei'
import { BENCH_Y } from '../input/store'
import { floorTexture, hexWallTexture, posterTexture, skyTexture } from './textures'

const ROOM = { w: 7.5, d: 6.5, h: 3.1, back: -2.6 }
const BLUE = '#1d5fd1'

export function LabLights({ quality }) {
  const q = quality
  return (
    <>
      <hemisphereLight args={['#eef4ff', '#b8c2cf', 0.32]} />
      <ambientLight intensity={0.04} />
      <directionalLight
        position={[1.6, 3.6, 1.4]}
        intensity={1.45}
        color="#fffaf2"
        castShadow={q.shadows}
        shadow-mapSize-width={q.shadowMap}
        shadow-mapSize-height={q.shadowMap}
        shadow-camera-left={-1.6}
        shadow-camera-right={1.6}
        shadow-camera-top={1.4}
        shadow-camera-bottom={-1.4}
        shadow-camera-near={0.5}
        shadow-camera-far={8}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* derazadan tushadigan sovuq yorug'lik */}
      <directionalLight position={[-1.5, 2.6, -3]} intensity={0.55} color="#cfe6ff" />
      <Environment resolution={q.envRes} frames={1} environmentIntensity={0.55}>
        {/* shift panellari — shisha va lak yuzalardagi aks */}
        <Lightformer form="rect" intensity={2.4} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[4, 1, 1]} />
        <Lightformer form="rect" intensity={2.0} position={[-2, 3, -1.5]} rotation-x={Math.PI / 2} scale={[3, 0.6, 1]} />
        <Lightformer form="rect" intensity={2.0} position={[2, 3, -1.5]} rotation-x={Math.PI / 2} scale={[3, 0.6, 1]} />
        <Lightformer form="rect" intensity={3.2} color="#d8ecff" position={[0, 1.8, -4]} scale={[5, 2, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[0, 1.2, 4]} rotation-y={Math.PI} scale={[6, 2, 1]} />
        <Lightformer form="ring" intensity={1.2} color="#9ec5ff" position={[3, 1.5, 0]} rotation-y={-Math.PI / 2} scale={1.5} />
      </Environment>
    </>
  )
}

function Bench({ position = [0, 0, 0], w = 2.7, d = 1.05, top = '#e6ebf1', cabinets = true }) {
  const [x, , z] = position
  return (
    <group position={[x, 0, z]}>
      {/* epoksid stol usti */}
      <RoundedBox args={[w, 0.05, d]} radius={0.018} smoothness={4} position={[0, BENCH_Y - 0.025, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial color={top} roughness={0.34} clearcoat={0.7} clearcoatRoughness={0.3} />
      </RoundedBox>
      {/* old chekka — ko'k aksent chiziq */}
      <mesh position={[0, BENCH_Y - 0.05, d / 2 - 0.004]}>
        <boxGeometry args={[w - 0.04, 0.012, 0.01]} />
        <meshStandardMaterial color={BLUE} emissive={BLUE} emissiveIntensity={0.25} roughness={0.4} />
      </mesh>
      {cabinets && (
        <group>
          <mesh position={[0, (BENCH_Y - 0.06) / 2 + 0.06, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[w - 0.06, BENCH_Y - 0.12, d - 0.1]} />
            <meshStandardMaterial color="#dfe5ec" roughness={0.6} />
          </mesh>
          {Array.from({ length: Math.round(w / 0.45) }).map((_, i, arr) => {
            const n = arr.length, cw = (w - 0.1) / n
            return (
              <group key={i} position={[-w / 2 + 0.05 + cw * (i + 0.5), 0.45, d / 2 - 0.068]}>
                <RoundedBox args={[cw - 0.02, 0.68, 0.02]} radius={0.008} smoothness={2}>
                  <meshStandardMaterial color={i % 2 ? '#2a6ee0' : '#1f5fcc'} roughness={0.45} metalness={0.05} />
                </RoundedBox>
                <mesh position={[0, 0.25, 0.016]}>
                  <boxGeometry args={[cw * 0.4, 0.014, 0.012]} />
                  <meshStandardMaterial color="#dfe6ef" metalness={0.9} roughness={0.25} />
                </mesh>
              </group>
            )
          })}
          <mesh position={[0, 0.04, d / 2 - 0.1]}>
            <boxGeometry args={[w - 0.06, 0.08, 0.02]} />
            <meshStandardMaterial color="#1e293b" roughness={0.8} />
          </mesh>
        </group>
      )}
    </group>
  )
}

function Window({ x = 0, w = 3.2, h = 1.45, y = 1.95 }) {
  const sky = skyTexture()
  return (
    <group position={[x, y, ROOM.back + 0.02]}>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={sky} toneMapped={false} />
      </mesh>
      {/* romlar */}
      {[-w / 2, -w / 6, w / 6, w / 2].map((px, i) => (
        <mesh key={i} position={[px, 0, 0.03]}>
          <boxGeometry args={[0.06, h + 0.06, 0.06]} />
          <meshStandardMaterial color="#f4f6f9" roughness={0.4} />
        </mesh>
      ))}
      {[-h / 2, h / 2].map((py, i) => (
        <mesh key={i} position={[0, py, 0.03]}>
          <boxGeometry args={[w + 0.06, 0.06, 0.08]} />
          <meshStandardMaterial color="#f4f6f9" roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, -h / 2 - 0.06, 0.12]}>
        <boxGeometry args={[w + 0.2, 0.04, 0.26]} />
        <meshStandardMaterial color="#f7f9fc" roughness={0.35} />
      </mesh>
    </group>
  )
}

function FumeHood({ position }) {
  return (
    <group position={position} rotation-y={-Math.PI / 2}>
      <mesh position={[0, 1.55, 0]} castShadow>
        <boxGeometry args={[1.5, 1.3, 0.85]} />
        <meshStandardMaterial color="#e8edf3" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.45, 0.43]}>
        <planeGeometry args={[1.32, 0.9]} />
        <meshPhysicalMaterial color="#cfe3ff" transparent opacity={0.35} roughness={0.05} metalness={0} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 2.12, 0.44]}>
        <boxGeometry args={[1.5, 0.16, 0.04]} />
        <meshStandardMaterial color={BLUE} roughness={0.4} emissive={BLUE} emissiveIntensity={0.15} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[1.5, 0.9, 0.85]} />
        <meshStandardMaterial color="#1f5fcc" roughness={0.5} />
      </mesh>
    </group>
  )
}

const DECOR_BOTTLES = [
  ['#2f8fe0', 0.06], ['#f59e0b', 0.05], ['#10b981', 0.07], ['#e11d48', 0.045], ['#8b5cf6', 0.055], ['#0ea5e9', 0.06],
  ['#f97316', 0.05], ['#64748b', 0.065],
]

function Shelf({ position, width = 2.2 }) {
  const lathe = useMemo(() => {
    const pts = [[0, 0], [0.028, 0], [0.03, 0.004], [0.03, 0.1], [0.014, 0.125], [0.012, 0.15], [0, 0.15]].map(p => new THREE.Vector2(p[0], p[1]))
    return new THREE.LatheGeometry(pts, 20)
  }, [])
  return (
    <group position={position}>
      {[0, 0.42].map((y, row) => (
        <group key={row} position={[0, y, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[width, 0.03, 0.32]} />
            <meshStandardMaterial color="#f3f6fa" roughness={0.5} />
          </mesh>
          {DECOR_BOTTLES.map(([c, s], i) => (
            <group key={i} position={[-width / 2 + 0.15 + i * (width - 0.3) / (DECOR_BOTTLES.length - 1), 0.015, (i % 2 ? 0.04 : -0.05)]} scale={(s / 0.06) * (row ? 0.9 : 1.1)}>
              <mesh geometry={lathe} castShadow>
                <meshPhysicalMaterial color={c} roughness={0.12} transmission={0} transparent opacity={0.85} clearcoat={1} />
              </mesh>
              <mesh position={[0, 0.16, 0]}>
                <cylinderGeometry args={[0.014, 0.014, 0.02, 16]} />
                <meshStandardMaterial color="#111827" roughness={0.6} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {[-width / 2, width / 2].map((x, i) => (
        <mesh key={i} position={[x, 0.2, -0.1]}>
          <boxGeometry args={[0.03, 0.75, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
    </group>
  )
}

function Sink({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, BENCH_Y + 0.002, 0]}>
        <boxGeometry args={[0.5, 0.004, 0.36]} />
        <meshStandardMaterial color="#9aa6b2" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh position={[0, BENCH_Y + 0.15, -0.16]} rotation-x={-0.4}>
        <torusGeometry args={[0.09, 0.012, 12, 24, Math.PI]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.95} roughness={0.15} />
      </mesh>
    </group>
  )
}

export default function Room({ boardTexture }) {
  const floor = floorTexture()
  const hex = hexWallTexture()
  const poster = posterTexture()
  return (
    <group>
      {/* pol */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[ROOM.w, ROOM.d * 1.6]} />
        <meshStandardMaterial map={floor} roughness={0.55} metalness={0.02} />
      </mesh>
      {/* shift */}
      <mesh position={[0, ROOM.h, 0]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[ROOM.w, ROOM.d * 1.6]} />
        <meshStandardMaterial color="#f5f7fa" roughness={0.9} />
      </mesh>
      {[[-1.4, -0.8], [1.4, -0.8], [-1.4, 1.2], [1.4, 1.2]].map(([x, z], i) => (
        <mesh key={i} position={[x, ROOM.h - 0.01, z]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[1.1, 0.5]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      ))}
      {/* orqa devor + olti burchakli aksent */}
      <mesh position={[0, ROOM.h / 2, ROOM.back]} receiveShadow>
        <planeGeometry args={[ROOM.w, ROOM.h]} />
        <meshStandardMaterial map={hex} roughness={0.75} />
      </mesh>
      <mesh position={[0, 1.08, ROOM.back + 0.01]}>
        <planeGeometry args={[ROOM.w, 0.06]} />
        <meshStandardMaterial color={BLUE} emissive={BLUE} emissiveIntensity={0.2} />
      </mesh>
      {/* yon devorlar */}
      <mesh position={[-ROOM.w / 2, ROOM.h / 2, 0]} rotation-y={Math.PI / 2} receiveShadow>
        <planeGeometry args={[ROOM.d * 1.6, ROOM.h]} />
        <meshStandardMaterial color="#eaf0f6" roughness={0.85} />
      </mesh>
      <mesh position={[ROOM.w / 2, ROOM.h / 2, 0]} rotation-y={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[ROOM.d * 1.6, ROOM.h]} />
        <meshStandardMaterial color="#eaf0f6" roughness={0.85} />
      </mesh>
      <mesh position={[0, ROOM.h / 2, 3.2]} rotation-y={Math.PI}>
        <planeGeometry args={[ROOM.w, ROOM.h]} />
        <meshStandardMaterial color="#eef2f7" roughness={0.9} />
      </mesh>

      <Window x={0.6} />

      {/* doska — orqa devorda, derazaning chap tomonida: boshni biroz chapga bursangiz ko'rinadi */}
      <group position={[-2.85, 1.6, ROOM.back + 0.04]} scale={0.8}>
        <mesh position={[0, 0, -0.01]}>
          <boxGeometry args={[2.36, 1.24, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh>
          <planeGeometry args={[2.24, 1.12]} />
          {boardTexture
            ? <meshStandardMaterial map={boardTexture} roughness={0.85} emissiveMap={boardTexture} emissive="#ffffff" emissiveIntensity={0.35} />
            : <meshStandardMaterial color="#0f3d2e" roughness={0.9} />}
        </mesh>
      </group>
      {/* davriy jadval — o'ng devorda */}
      <mesh position={[ROOM.w / 2 - 0.02, 1.85, 0.3]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[1.6, 1.0]} />
        <meshStandardMaterial map={poster} roughness={0.7} />
      </mesh>

      {/* asosiy ish stoli */}
      <Bench position={[0, 0, -0.05]} />
      {/* orqa stol + javonlar */}
      <Bench position={[0, 0, -1.95]} w={4.2} d={0.8} />
      <Shelf position={[-0.9, BENCH_Y + 0.62, -2.2]} />
      <Sink position={[1.35, 0, -1.95]} />
      <FumeHood position={[3.1, 0, -1.1]} />
      {/* yon stol (chapda) */}
      <group position={[-2.6, 0, 0.2]} rotation-y={Math.PI / 2}>
        <Bench w={2.2} d={0.8} />
      </group>
    </group>
  )
}
