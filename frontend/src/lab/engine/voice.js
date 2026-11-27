// AI o'qituvchi ovozi: oldindan tayyorlangan o'zbekcha MP3 (public/lab-voice/) -> oflayn ishlaydi.
// Klip bo'lmasa — brauzerning nutq sintezi (uz, bo'lmasa tr ovozi), u ham bo'lmasa jim.
import { speakable } from './voiceLines.js'

const BASE = '/lab-voice/'
let manifestPromise = null
function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(BASE + 'manifest.json')
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({}))
  }
  return manifestPromise
}

const readPref = () => { try { return localStorage.getItem('labVoice') !== '0' } catch { return true } }

function pickSynthVoice() {
  const vs = window.speechSynthesis?.getVoices?.() || []
  return vs.find(v => /^uz/i.test(v.lang)) || vs.find(v => /^tr/i.test(v.lang)) || null
}

class VoiceGuide {
  constructor() {
    this.enabled = readPref()
    this.audio = null
    this.pending = null
    this.listeners = new Set()
    this.speaking = false
    if (typeof window !== 'undefined') loadManifest()
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  emit() { this.listeners.forEach(fn => fn({ speaking: this.speaking, enabled: this.enabled })) }

  setEnabled(v) {
    this.enabled = v
    try { localStorage.setItem('labVoice', v ? '1' : '0') } catch { /* */ }
    if (!v) this.stop()
    this.emit()
  }

  stop() {
    this.pending = null
    if (this.audio) { this.audio.pause(); this.audio = null }
    try { window.speechSynthesis?.cancel() } catch { /* */ }
    this.setSpeaking(false)
  }

  setSpeaking(v) { if (this.speaking !== v) { this.speaking = v; this.emit() } }

  // priority: 'high' — darhol (xato, qadam), 'normal' — joriy gap tugagach (oxirgisi qoladi)
  async say(key, text, { priority = 'normal' } = {}) {
    if (!this.enabled) return
    const item = { key, text }
    if (this.speaking && priority !== 'high') { this.pending = item; return }
    this.stop()
    await this.play(item)
  }

  async play({ key, text }) {
    const manifest = await loadManifest()
    const file = key && manifest[key]
    const next = () => {
      this.setSpeaking(false)
      const p = this.pending
      this.pending = null
      if (p) this.play(p)
    }
    if (file) {
      const a = new Audio(BASE + file)
      this.audio = a
      a.onended = next
      a.onerror = () => { this.audio = null; this.synth(text, next) }
      this.setSpeaking(true)
      try { await a.play() } catch { this.audio = null; this.setSpeaking(false) /* autoplay bloklangan */ }
      return
    }
    this.synth(text, next)
  }

  synth(text, done) {
    const s = window.speechSynthesis
    const voice = s && pickSynthVoice()
    if (!s || !voice || !text) { done(); return }
    const u = new SpeechSynthesisUtterance(speakable(text))
    u.voice = voice
    u.lang = voice.lang
    u.rate = 1
    u.onend = done
    u.onerror = done
    this.setSpeaking(true)
    s.speak(u)
  }
}

export const voice = new VoiceGuide()
