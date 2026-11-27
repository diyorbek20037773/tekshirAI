// Laboratoriya HUD: qadamlar, AI o'qituvchi, kamera oynasi, reaktivlar ombori, o'lchovlar, natija.
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Circle, PlayCircle, X, Camera, CameraOff, ScanFace, Trophy, RotateCcw, ArrowLeft, Eye, Clock3, AlertTriangle, Send, WifiOff, Hand, MousePointer2, Volume2, VolumeX } from 'lucide-react'
import { REAGENT_GROUPS, reagentList } from '../engine/substances'
import { groupAccent } from '../scene/glass'

const fmtTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// ── Qadamlar paneli ─────────────────────────────────────────────────────────
export function StepsPanel({ exp, stepIndex, mistakes, elapsed, mode, collapsed, onToggle }) {
  const steps = exp.steps
  const cur = steps[stepIndex]
  return (
    <div className="lab-panel w-[300px] max-w-[calc(100vw-24px)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${mode === 'assignment' ? 'bg-amber-400/20 text-amber-300' : 'bg-cyan-400/15 text-cyan-300'}`}>
          {mode === 'assignment' ? "O'qituvchi topshirig'i" : 'Mashq rejimi'}
        </span>
        <button className="text-slate-400 hover:text-white text-[11px] font-semibold" onClick={onToggle} aria-label={collapsed ? "Qadamlarni ko'rsatish" : 'Qadamlarni yashirish'}>
          {collapsed ? "Ko'rsatish" : 'Yashirish'}
        </button>
      </div>
      <h2 className="mt-2 text-[15px] font-extrabold text-white leading-tight">{exp.icon} {exp.title}</h2>
      {!collapsed && (
        <>
          <div className="mt-2 rounded-xl bg-emerald-400/10 border border-emerald-300/25 px-3 py-2 font-mono text-[12.5px] text-emerald-100">{exp.equation}</div>
          <ol className="mt-2 space-y-1">
            {steps.map((st, i) => {
              const done = i < stepIndex
              const active = i === stepIndex
              return (
                <li key={st.id} className={`lab-step ${done ? 'lab-step--done' : active ? 'lab-step--active' : 'lab-step--todo'}`}>
                  {done ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-px" /> : active ? <PlayCircle className="w-4 h-4 shrink-0 mt-px text-sky-300" /> : <Circle className="w-4 h-4 shrink-0 mt-px" />}
                  <span>{st.title}</span>
                </li>
              )
            })}
          </ol>
          {cur && <p className="mt-2 text-[11.5px] text-slate-300 leading-snug">💡 {cur.hint}</p>}
        </>
      )}
      <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-300 font-semibold">
        <span className="inline-flex items-center gap-1"><Clock3 className="w-3.5 h-3.5" />{fmtTime(elapsed)}</span>
        <span className={`inline-flex items-center gap-1 ${mistakes ? 'text-rose-300' : ''}`}><AlertTriangle className="w-3.5 h-3.5" />{mistakes} xato</span>
        <span className="ml-auto">{Math.min(stepIndex, steps.length)}/{steps.length}</span>
      </div>
    </div>
  )
}

// ── AI o'qituvchi (robot avatar) ────────────────────────────────────────────
function RobotAvatar({ mood, speaking }) {
  const eye = mood === 'warn' ? '#fb7185' : mood === 'happy' ? '#4ade80' : '#67e8f9'
  return (
    <svg viewBox="0 0 64 64" className={`w-12 h-12 shrink-0 ${speaking ? 'lab-robot-speaking' : ''}`} aria-hidden="true">
      <defs>
        <linearGradient id="rb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#2563eb" /></linearGradient>
      </defs>
      <line x1="32" y1="6" x2="32" y2="13" stroke="#93c5fd" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="5" r="3.5" fill={eye} />
      <rect x="9" y="13" width="46" height="38" rx="13" fill="url(#rb)" />
      <rect x="15" y="20" width="34" height="22" rx="9" fill="#0b1220" />
      {mood === 'happy'
        ? <><path d="M21 31 q4 -5 8 0" stroke={eye} strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M35 31 q4 -5 8 0" stroke={eye} strokeWidth="3" fill="none" strokeLinecap="round" /></>
        : <><circle cx="25" cy="30" r="3.6" fill={eye} /><circle cx="39" cy="30" r="3.6" fill={eye} /></>}
      <path d={mood === 'warn' ? 'M26 39 q6 -3 12 0' : 'M26 37 q6 4 12 0'} stroke={eye} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <rect x="20" y="51" width="24" height="7" rx="3" fill="#1e3a8a" />
    </svg>
  )
}

export function TeacherBubble({ message, speaking = false, voiceOn = true, onToggleVoice }) {
  const [shown, setShown] = useState(null)
  useEffect(() => { if (message) setShown(message) }, [message])
  if (!shown) return null
  return (
    <div key={shown.id} className={`lab-panel lab-teacher-enter flex gap-3 p-3 w-[330px] max-w-[calc(100vw-24px)] ${shown.mood === 'warn' ? 'lab-shake border-rose-400/50' : ''}`} role="status" aria-live="polite">
      <RobotAvatar mood={shown.mood} speaking={speaking} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-extrabold text-white">AI o'qituvchi</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${shown.mood === 'warn' ? 'bg-rose-500/25 text-rose-200' : shown.mood === 'happy' ? 'bg-emerald-500/25 text-emerald-200' : 'bg-sky-500/20 text-sky-200'}`}>
            {speaking ? 'Gapirmoqda' : shown.mood === 'warn' ? 'Diqqat' : shown.mood === 'happy' ? 'Xursand' : 'Kuzatmoqda'}
          </span>
          {onToggleVoice && (
            <button onClick={onToggleVoice} className="ml-auto p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10" aria-label={voiceOn ? "Ovozni o'chirish" : 'Ovozni yoqish'} title={voiceOn ? "Ovozni o'chirish" : 'Ovozni yoqish'}>
              {voiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}
        </div>
        <p className="mt-1 text-[12.5px] leading-snug text-slate-200">{shown.text}</p>
      </div>
    </div>
  )
}

// ── Kamera oynasi (qo'l nuqtalari bilan) ────────────────────────────────────
const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]]

export function CameraPip({ videoRef, store, tracking, cameraOn, onToggleCamera, headLook, onToggleHead, onRecalibrate, skinHands, onToggleSkin }) {
  const canvasRef = useRef(null)
  useEffect(() => {
    let raf
    const draw = () => {
      const c = canvasRef.current, v = videoRef.current
      if (c && v) {
        const w = c.width = c.clientWidth * (window.devicePixelRatio || 1)
        const h = c.height = c.clientHeight * (window.devicePixelRatio || 1)
        const g = c.getContext('2d')
        g.clearRect(0, 0, w, h)
        const hands = store.vision.hands || []
        hands.forEach((hd, hi) => {
          const col = hi === 0 ? '#22d3ee' : '#a3e635'
          const pinch = store.cursors[hi]?.pinch
          g.strokeStyle = col; g.lineWidth = 2.2 * (window.devicePixelRatio || 1)
          HAND_LINKS.forEach(([a, b]) => { g.beginPath(); g.moveTo(hd.lm[a].x * w, hd.lm[a].y * h); g.lineTo(hd.lm[b].x * w, hd.lm[b].y * h); g.stroke() })
          hd.lm.forEach((p, i) => {
            g.fillStyle = (i === 4 || i === 8) && pinch ? '#facc15' : '#ffffff'
            g.beginPath(); g.arc(p.x * w, p.y * h, (i === 4 || i === 8 ? 4 : 2.6) * (window.devicePixelRatio || 1), 0, Math.PI * 2); g.fill()
          })
        })
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [videoRef, store])

  const status = tracking.status
  const statusText = {
    active: tracking.hands ? `${tracking.hands} ta qo'l` : "Qo'lingizni ko'rsating",
    loading: 'Yuklanmoqda…',
    nocamera: tracking.error || 'Kamera yo\'q',
    error: tracking.error || 'Xato',
    off: "Kamera o'chiq",
  }[status] || status

  return (
    <div className="lab-panel p-2 w-[244px]">
      <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-950">
        {/* video doim DOM'da — kuzatuvchi unga ulanadi */}
        <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" style={{ transform: 'scaleX(-1)', opacity: cameraOn ? 1 : 0 }} playsInline muted />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ transform: 'scaleX(-1)' }} />
        {!cameraOn && (
          <div className="absolute inset-0 grid place-items-center text-center px-3">
            <div>
              <MousePointer2 className="w-6 h-6 mx-auto text-sky-300" />
              <p className="mt-1 text-[11px] text-slate-300 leading-snug">Sichqoncha yoki barmoq bilan boshqaring</p>
            </div>
          </div>
        )}
        <div className="absolute left-1.5 top-1.5 flex gap-1">
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${status === 'active' ? 'bg-emerald-500/80 text-white' : status === 'loading' ? 'bg-amber-500/80 text-white' : 'bg-slate-700/80 text-slate-200'}`}>{statusText}</span>
        </div>
        {status === 'active' && <span className="absolute right-1.5 top-1.5 text-[10px] font-mono text-slate-200 bg-black/50 px-1 rounded" title={tracking.delegate === 'CPU' ? "Protsessorda ishlayapti — sekinroq. Grafikani «O'rta»ga tushiring." : 'Videokartada ishlayapti'}>{tracking.fps} fps{tracking.delegate ? ` · ${tracking.delegate}` : ''}</span>}
        {status === 'active' && tracking.face && headLook && <span className="absolute right-1.5 bottom-1.5 text-[10px] font-bold text-cyan-100 bg-cyan-600/70 px-1.5 rounded inline-flex items-center gap-1"><ScanFace className="w-3 h-3" />bosh</span>}
      </div>
      <div className="mt-2 flex gap-1.5">
        <button className={`lab-btn flex-1 justify-center !px-2 ${cameraOn ? 'lab-btn--on' : ''}`} onClick={onToggleCamera}>
          {cameraOn ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}{cameraOn ? "O'chirish" : 'Yoqish'}
        </button>
        <button className={`lab-btn flex-1 justify-center !px-2 ${headLook ? 'lab-btn--on' : ''}`} onClick={onToggleHead} disabled={!cameraOn} title="Boshni burib atrofga qarash">
          <Eye className="w-3.5 h-3.5" />Bosh
        </button>
        <button className="lab-btn !px-2" onClick={onRecalibrate} disabled={!cameraOn} title="Bosh holatini qayta sozlash (to'g'ri qarang)" aria-label="Bosh holatini qayta sozlash">
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      {cameraOn && (
        <button className="lab-btn w-full justify-center mt-1.5 !py-1.5" onClick={onToggleSkin} title="3D qo'l ko'rinishi">
          <Hand className="w-3.5 h-3.5" />{skinHands ? "Qo'l: teri" : "Qo'l: qo'lqop"}
        </button>
      )}
    </div>
  )
}

// ── Reaktivlar ombori ───────────────────────────────────────────────────────
export function ReagentPicker({ selected, onApply, onClose, max = 6 }) {
  const [sel, setSel] = useState(selected)
  const [q, setQ] = useState('')
  const toggle = id => setSel(s => s.includes(id) ? s.filter(x => x !== id) : s.length >= max ? s : [...s, id])
  const items = reagentList().filter(r => !q || (r.formula + r.name).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-3" role="dialog" aria-modal="true" aria-label="Reaktivlar ombori">
      <div className="lab-panel w-[760px] max-w-full max-h-[86vh] flex flex-col">
        <div className="flex items-center gap-3 p-4 border-b border-white/10">
          <div>
            <h3 className="text-base font-extrabold text-white">Reaktivlar ombori</h3>
            <p className="text-[11.5px] text-slate-400">Tajriba uchun kerakli moddalarni tanlang (ko'pi bilan {max} ta)</p>
          </div>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Nomi yoki formulasi bo'yicha qidiring" aria-label="Reaktiv qidirish"
            className="ml-auto w-48 rounded-xl bg-slate-900/80 border border-slate-600/50 px-3 py-2 text-[12px] text-white outline-none focus:border-sky-400" />
          <button className="lab-btn !p-2" onClick={onClose} aria-label="Yopish"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 overflow-y-auto lab-scroll space-y-4">
          {REAGENT_GROUPS.map(g => {
            const list = items.filter(r => r.group === g.id)
            if (!list.length) return null
            return (
              <div key={g.id}>
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">{g.title}</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {list.map(r => {
                    const on = sel.includes(r.id)
                    return (
                      <button key={r.id} onClick={() => toggle(r.id)} aria-pressed={on}
                        className={`text-left rounded-xl px-3 py-2 border transition ${on ? 'bg-sky-500/20 border-sky-400' : 'bg-slate-900/60 border-slate-700/60 hover:border-slate-500'}`}>
                        <div className="flex items-center gap-2">
                          <span className="w-3 h-3 rounded-full border border-white/40" style={{ background: r.color }} />
                          <span className="text-[13px] font-extrabold text-white">{r.formula}</span>
                          {on && <CheckCircle2 className="w-4 h-4 text-sky-300 ml-auto" />}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">{r.name}{r.conc ? ` · ${r.conc}` : ''}</div>
                        <div className="mt-1 h-0.5 rounded-full" style={{ background: groupAccent(r.group), opacity: 0.7 }} />
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex items-center gap-2 p-4 border-t border-white/10">
          <span className="text-[12px] text-slate-300">Tanlandi: <b className="text-white">{sel.length}</b></span>
          <button className="lab-btn ml-auto" onClick={() => setSel([])}>Tozalash</button>
          <button className="lab-btn lab-btn--primary" onClick={() => onApply(sel)}>Stolga qo'yish</button>
        </div>
      </div>
    </div>
  )
}

// ── Fizika o'lchovlari jadvali ──────────────────────────────────────────────
export function MeasureTable({ kind, rows }) {
  if (!rows?.length) return null
  return (
    <div className="lab-panel p-3 w-[244px]">
      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">O'lchovlar</h4>
      <table className="w-full text-[11.5px] font-mono">
        <thead className="text-slate-400">
          {kind === 'ohm'
            ? <tr><th className="text-left font-semibold">U, V</th><th className="text-left font-semibold">R, Ω</th><th className="text-left font-semibold">I, A</th><th className="text-left font-semibold">U/I</th></tr>
            : <tr><th className="text-left font-semibold">L, m</th><th className="text-left font-semibold">T, s</th><th className="text-left font-semibold">2π√(L/g)</th></tr>}
        </thead>
        <tbody className="text-slate-100">
          {rows.map((r, i) => kind === 'ohm'
            ? <tr key={i}><td>{r.U}</td><td>{r.R}</td><td>{r.I.toFixed(3)}</td><td>{(r.U / r.I).toFixed(1)}</td></tr>
            : <tr key={i}><td>{r.L.toFixed(2)}</td><td>{r.T.toFixed(2)}</td><td>{r.Tth.toFixed(2)}</td></tr>)}
        </tbody>
      </table>
    </div>
  )
}

// ── Natija oynasi ───────────────────────────────────────────────────────────
export function ResultModal({ exp, result, submit, onRetry, onContinue, onExit }) {
  const stars = Math.max(0, result.score - 0)
  const submitView = {
    sending: { icon: <Send className="w-4 h-4" />, text: 'Natija yuborilmoqda…', cls: 'text-sky-200 border-sky-400/30 bg-sky-500/10' },
    sent: { icon: <CheckCircle2 className="w-4 h-4" />, text: "Natija o'qituvchiga yuborildi", cls: 'text-emerald-200 border-emerald-400/40 bg-emerald-500/10' },
    queued: { icon: <WifiOff className="w-4 h-4" />, text: "Internet yo'q — natija saqlandi, ulanish tiklanganda o'qituvchiga yuboriladi", cls: 'text-amber-200 border-amber-400/40 bg-amber-500/10' },
    local: { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Mashq rejimi — natija shu qurilmada saqlandi', cls: 'text-slate-200 border-slate-400/30 bg-slate-500/10' },
  }[submit] || null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-3" role="dialog" aria-modal="true" aria-label="Tajriba natijasi">
      <div className="lab-panel w-[460px] max-w-full p-5 text-center lab-teacher-enter">
        <Trophy className="w-10 h-10 mx-auto text-amber-300" />
        <h3 className="mt-2 text-xl font-extrabold text-white">Tajriba bajarildi!</h3>
        <div className="mt-3 rounded-xl bg-white/5 border border-white/10 px-3 py-2 font-mono text-[13px] text-emerald-100">{exp.equation}</div>
        <p className="mt-3 text-[13px] text-slate-300 leading-relaxed">{exp.conclusion}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/5 py-2"><div className="text-2xl font-extrabold text-white">{result.score}</div><div className="text-[11px] text-slate-400">baho</div></div>
          <div className="rounded-xl bg-white/5 py-2"><div className={`text-2xl font-extrabold ${result.mistakes ? 'text-rose-300' : 'text-white'}`}>{result.mistakes}</div><div className="text-[11px] text-slate-400">xato</div></div>
          <div className="rounded-xl bg-white/5 py-2"><div className="text-2xl font-extrabold text-white">{fmtTime(result.duration_sec)}</div><div className="text-[11px] text-slate-400">vaqt</div></div>
        </div>
        <div className="mt-2 text-amber-300 text-lg tracking-widest" aria-label={`${stars} yulduz`}>{'★'.repeat(stars)}<span className="text-slate-600">{'★'.repeat(5 - stars)}</span></div>
        {result.details?.mistakes?.length > 0 && (
          <ul className="mt-2 text-left text-[11.5px] text-rose-200 space-y-1 max-h-24 overflow-y-auto lab-scroll">
            {result.details.mistakes.map((m, i) => <li key={i}>• {m.text}</li>)}
          </ul>
        )}
        {submitView && <div className={`mt-3 flex items-center gap-2 justify-center text-[12px] font-semibold border rounded-xl px-3 py-2 ${submitView.cls}`}>{submitView.icon}{submitView.text}</div>}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button className="lab-btn" onClick={onContinue}>Sahnaga qaytish</button>
          <button className="lab-btn" onClick={onRetry}><RotateCcw className="w-3.5 h-3.5" />Qayta bajarish</button>
          <button className="lab-btn lab-btn--primary" onClick={onExit}><ArrowLeft className="w-3.5 h-3.5" />Tajribalar ro'yxati</button>
        </div>
      </div>
    </div>
  )
}

// ── Imo-ishoralar qo'llanmasi ───────────────────────────────────────────────
export function GestureGuide({ onClose, bench }) {
  const items = [
    { icon: '🤏', title: 'Chimdish = ushlash', text: "Bosh barmoq va ko'rsatkich barmoqni birlashtiring — yaqindagi buyum qo'lingizga o'tadi." },
    { icon: '🖐️', title: 'Ochish = qo\'yib yuborish', text: "Barmoqlarni oching — buyum joyiga qaytadi yoki o'z uyachasiga tushadi." },
    bench === 'chem'
      ? { icon: '🧪', title: 'Quyish', text: "Shishani kolba ustiga olib boring — u o'zi egilib, eritma quyiladi. Uzoqlashtirsangiz to'xtaydi." }
      : { icon: '🔘', title: 'Tugmalar', text: "Tugma ustida chimdisangiz — bosiladi (kalit, U±, L±, «Yozib olish»)." },
    { icon: '🙂', title: 'Boshni burish', text: "Boshingizni chapga/o'ngga bursangiz ko'rinish ham buriladi. Sichqonchada: o'ng tugma bilan torting." },
  ]
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/55 p-3" role="dialog" aria-modal="true" aria-label="Boshqaruv qo'llanmasi">
      <div className="lab-panel w-[520px] max-w-full p-5">
        <div className="flex items-center gap-2">
          <Hand className="w-5 h-5 text-sky-300" />
          <h3 className="text-base font-extrabold text-white">Qanday boshqariladi?</h3>
          <button className="lab-btn !p-2 ml-auto" onClick={onClose} aria-label="Yopish"><X className="w-4 h-4" /></button>
        </div>
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          {items.map(it => (
            <div key={it.title} className="rounded-xl bg-white/5 border border-white/10 p-3">
              <div className="text-2xl">{it.icon}</div>
              <div className="mt-1 text-[13px] font-extrabold text-white">{it.title}</div>
              <p className="mt-1 text-[12px] text-slate-300 leading-snug">{it.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11.5px] text-slate-400">Kamera bo'lmasa: sichqoncha bilan bosib turing = ushlash, qo'yib yuboring = tashlash. Telefonda barmoq bilan xuddi shunday.</p>
        <button className="lab-btn lab-btn--primary w-full justify-center mt-4" onClick={onClose}>Tushunarli, boshladik!</button>
      </div>
    </div>
  )
}
