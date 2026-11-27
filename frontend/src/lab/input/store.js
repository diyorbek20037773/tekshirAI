// Laboratoriyaning umumiy (React'dan tashqari) holati: kursorlar, ushlanadigan obyektlar,
// qarash burchagi va kuzatuv holati. 30–60 fps da o'zgaradi, shuning uchun React state emas —
// R3F useFrame ichida o'qiladi/yoziladi. HUD esa sekin (throttled) nusxasini oladi.
import { createContext, useContext } from 'react'
import * as THREE from 'three'

export const BENCH_Y = 0.9          // stol usti balandligi (metr)
export const CARRY_Y = BENCH_Y + 0.3 // ko'tarib yurish balandligi

function makeCursor(id) {
  return {
    id,
    active: false,
    source: 'none',          // 'hand' | 'mouse'
    pos: new THREE.Vector3(0, BENCH_Y + 0.2, 0),
    pinch: false,
    pinchPrev: false,
    pinchStrength: 0,        // 0..1 (1 = to'liq chimdilgan)
    holding: null,           // obyekt id
    hover: null,
    landmarks: null,         // MediaPipe 21 nuqta (qo'l rejimida)
    handSize: 0.1,
    planar: false,           // sichqoncha: masofa faqat gorizontal tekislikda
    lastSeen: 0,
  }
}

export function createLabStore() {
  return {
    cursors: [makeCursor(0), makeCursor(1)],
    objects: new Map(),
    look: { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 },
    vision: { hands: [], face: null, stamp: 0 },
    tracking: { status: 'off', fps: 0, hands: 0, face: false, error: null },
    settings: { headLook: true, mirror: true, handStyle: 'skin', handMode: 'table' },
    mouse: { ndc: new THREE.Vector2(), down: false, inside: false, stamp: 0 },
  }
}

export const LabStoreContext = createContext(null)
export const useLabStore = () => useContext(LabStoreContext)

// Obyektni ro'yxatdan o'tkazish (komponent useEffect ichida chaqiradi)
export function registerObject(store, obj) {
  const full = {
    radius: 0.09,
    grabbable: false,
    pressable: false,
    disabled: false,
    held: null,
    hovered: false,
    priority: 0,
    ...obj,
  }
  store.objects.set(obj.id, full)
  return () => {
    const o = store.objects.get(obj.id)
    if (o === full) store.objects.delete(obj.id)
    for (const c of store.cursors) if (c.holding === obj.id) c.holding = null
  }
}
