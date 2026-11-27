// 3D sahna asosi: renderer, yorug'lik, xona, qo'llar, boshqaruv tizimlari va post-processing.
import { Suspense } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { EffectComposer, Bloom, N8AO, SMAA, Vignette, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import Room, { LabLights } from './Room'
import Hands from './Hands'
import { HandInput, PointerInput, InteractionSystem, CameraRig } from './systems'
import { LabStoreContext } from '../input/store'

// Faqat dev rejimida: avtomatik sinovlar uchun sahna holatini window.__lab ga ochadi
function DevExpose({ store }) {
  const { camera, size, scene } = useThree()
  window.__lab = { store, camera, size, scene }
  return null
}

function PostFX({ quality }) {
  if (quality.post === 'none') return null
  const full = quality.post === 'full'
  return (
    <EffectComposer multisampling={full ? 4 : 0} disableNormalPass>
      {full && <N8AO aoRadius={0.35} intensity={2.2} distanceFalloff={0.6} quality="medium" halfRes />}
      <Bloom mipmapBlur luminanceThreshold={1.0} luminanceSmoothing={0.2} intensity={full ? 0.55 : 0.4} />
      {full && <SMAA />}
      <Vignette offset={0.28} darkness={0.42} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}

export default function LabCanvas({ store, quality, boardTexture, camera, workArea, children }) {
  return (
    <Canvas
      shadows={quality.shadows ? 'soft' : false}
      dpr={quality.dpr}
      gl={{
        antialias: quality.post === 'none',
        powerPreference: 'high-performance',
        toneMapping: quality.post === 'none' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping,
        toneMappingExposure: 1.0,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      camera={{ fov: 52, near: 0.02, far: 40, position: camera?.position || [0, 1.4, 0.92] }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <LabStoreContext.Provider value={store}>
        <color attach="background" args={['#d5dde8']} />
        {import.meta.env.DEV && <DevExpose store={store} />}
        <fog attach="fog" args={['#e4ebf3', 6.5, 15]} />
        <Suspense fallback={null}>
          <LabLights quality={quality} />
          <Room boardTexture={boardTexture} />
          {children}
          <Hands />
        </Suspense>
        <HandInput workArea={workArea} />
        <PointerInput />
        <InteractionSystem />
        <CameraRig position={camera?.position} target={camera?.target} />
        <PostFX quality={quality} />
      </LabStoreContext.Provider>
    </Canvas>
  )
}
