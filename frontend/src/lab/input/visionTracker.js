// MediaPipe Tasks (lokal WASM + modellar) — ikki qo'l va bosh burilishini kuzatadi.
// Hech qanday CDN ishlatilmaydi: fayllar /mediapipe/ dan (service worker keshlaydi) — oflayn ishlaydi.
import { FilesetResolver, HandLandmarker, FaceDetector } from '@mediapipe/tasks-vision'

const WASM = '/mediapipe/wasm'
const HAND_MODEL = '/mediapipe/models/hand_landmarker.task'
const FACE_MODEL = '/mediapipe/models/blaze_face_short_range.tflite'

async function createWithFallback(factory, opts, onDelegate) {
  try {
    const r = await factory({ ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } })
    onDelegate?.('GPU')
    return r
  } catch {
    const r = await factory({ ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } })
    onDelegate?.('CPU')
    return r
  }
}

// One-Euro filtri: sekin harakatda titroqni yo'qotadi, tez harakatda kechikmaydi.
class OneEuro {
  constructor(minCutoff = 1.0, beta = 6, dCutoff = 1.2) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff
    this.x = null; this.dx = 0; this.t = 0
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt) }
  filter(v, t) {
    if (this.x == null) { this.x = v; this.t = t; return v }
    const dt = Math.max(1e-3, (t - this.t) / 1000)
    this.t = t
    const dx = (v - this.x) / dt
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx)
    this.x += OneEuro.alpha(cutoff, dt) * (v - this.x)
    return this.x
  }
}

// Har bir qo'l (chap/o'ng) uchun 21×3 filtr
class HandFilter {
  constructor() { this.f = Array.from({ length: 63 }, () => new OneEuro()); this.seen = 0 }
  apply(lm, t) {
    this.seen = t
    return lm.map((p, i) => ({
      x: this.f[i * 3].filter(p.x, t),
      y: this.f[i * 3 + 1].filter(p.y, t),
      z: this.f[i * 3 + 2].filter(p.z || 0, t),
    }))
  }
}

export class VisionTracker {
  constructor(store) {
    this.store = store
    this.video = null
    this.stream = null
    this.hand = null
    this.face = null
    this.running = false
    this.frame = 0
    this.lastVideoTime = -1
    this.fps = { n: 0, t: performance.now() }
    this.faceBase = null
    this.faceSamples = []
    this.filters = {}
  }

  setStatus(patch) { Object.assign(this.store.tracking, patch) }

  async start(video) {
    this.video = video
    if (!navigator.mediaDevices?.getUserMedia) { this.setStatus({ status: 'nocamera', error: 'Kamera qo\'llab-quvvatlanmaydi' }); return }
    this.setStatus({ status: 'loading', error: null })
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } },
        audio: false,
      })
    } catch (e) {
      this.setStatus({ status: 'nocamera', error: e?.name === 'NotAllowedError' ? 'Kameraga ruxsat berilmadi' : 'Kamera topilmadi' })
      return
    }
    if (this.stopped) { this.stream.getTracks().forEach(t => t.stop()); return }
    video.srcObject = this.stream
    video.muted = true
    video.playsInline = true
    try { await video.play() } catch { /* autoplay */ }

    try {
      const fileset = await FilesetResolver.forVisionTasks(WASM)
      this.hand = await createWithFallback(o => HandLandmarker.createFromOptions(fileset, o), {
        baseOptions: { modelAssetPath: HAND_MODEL },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }, d => { this.store.tracking.delegate = d })
      try {
        this.face = await createWithFallback(o => FaceDetector.createFromOptions(fileset, o), {
          baseOptions: { modelAssetPath: FACE_MODEL },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.5,
        })
      } catch { this.face = null } // yuz bo'lmasa ham qo'llar ishlaydi
    } catch (e) {
      console.warn('[lab] model yuklanmadi', e)
      this.setStatus({ status: 'error', error: 'Model yuklanmadi' })
      return
    }
    if (this.stopped) { this.dispose(); return }
    this.running = true
    this.setStatus({ status: 'active' })
    this.loop()
  }

  loop = () => {
    if (!this.running) return
    const v = this.video
    if (v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime
      const now = performance.now()
      try {
        const res = this.hand.detectForVideo(v, now)
        this.store.vision.aspect = v.videoWidth / v.videoHeight
        const used = new Set()
        const hands = (res.landmarks || []).map((raw, i) => {
          let handed = res.handednesses?.[i]?.[0]?.categoryName || res.handedness?.[i]?.[0]?.categoryName || '?'
          if (used.has(handed)) handed = handed + '2'
          used.add(handed)
          // eskirgan filtrni tashlaymiz (qo'l 0.4 s ko'rinmagan bo'lsa — sakrash bo'lmasin)
          let f = this.filters[handed]
          if (!f || now - f.seen > 400) f = this.filters[handed] = new HandFilter()
          return { lm: f.apply(raw, now), raw, handed }
        })
        this.store.vision.hands = hands
        this.store.vision.stamp = now
        this.store.tracking.hands = hands.length
      } catch { /* bitta kadr o'tkazib yuboriladi */ }

      // Yuz — har 3-kadrda (tejamkor)
      if (this.face && this.frame % 3 === 0) {
        try {
          const fr = this.face.detectForVideo(v, now)
          this.store.vision.face = this.faceYaw(fr.detections?.[0])
          this.store.tracking.face = !!this.store.vision.face
        } catch { /* skip */ }
      }
      this.frame++
      this.fps.n++
      if (now - this.fps.t > 1000) {
        this.store.tracking.fps = this.fps.n
        this.fps = { n: 0, t: now }
      }
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  // Bosh burilishi: burun uchining ko'zlar o'rtasiga nisbatan siljishi (ko'zlar orasiga bo'lingan)
  faceYaw(det) {
    const k = det?.keypoints
    if (!k || k.length < 3) return null
    const [re, le, nose] = k
    const eyeDist = Math.hypot(le.x - re.x, le.y - re.y) || 0.0001
    const mx = (re.x + le.x) / 2
    const my = (re.y + le.y) / 2
    let yaw = (nose.x - mx) / eyeDist
    let pitch = (nose.y - my) / eyeDist
    // Birinchi ~1 soniyadagi neytral holat — kalibrovka
    if (!this.faceBase) {
      this.faceSamples.push([yaw, pitch])
      if (this.faceSamples.length >= 10) {
        const n = this.faceSamples.length
        this.faceBase = this.faceSamples.reduce((a, s) => [a[0] + s[0] / n, a[1] + s[1] / n], [0, 0])
      }
      return { yaw: 0, pitch: 0 }
    }
    yaw -= this.faceBase[0]
    pitch -= this.faceBase[1]
    return { yaw, pitch }
  }

  recalibrate() { this.faceBase = null; this.faceSamples = [] }

  stop() {
    this.stopped = true
    this.running = false
    if (this.raf) cancelAnimationFrame(this.raf)
    this.dispose()
    this.setStatus({ status: 'off', hands: 0, face: false })
    this.store.vision.hands = []
    this.store.vision.face = null
  }

  dispose() {
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null
    try { this.hand?.close() } catch { /* */ }
    try { this.face?.close() } catch { /* */ }
    this.hand = null
    this.face = null
  }
}
