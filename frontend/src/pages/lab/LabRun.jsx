// Virtual laboratoriya — tajriba sahifasi (3D sahna + HUD + sessiya + natija yuborish).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, FlaskConical, Droplets, Flame, RotateCcw, HelpCircle, Gauge, Plus, Minus, Power, ClipboardList } from 'lucide-react'
import '../../lab/lab.css'
import LabCanvas from '../../lab/scene/LabCanvas'
import ChemBench from '../../lab/scene/ChemBench'
import OhmBench from '../../lab/scene/OhmBench'
import PendulumBench from '../../lab/scene/PendulumBench'
import { createLabStore } from '../../lab/input/store'
import { VisionTracker } from '../../lab/input/visionTracker'
import { getExperiment, REACTION_TEXT } from '../../lab/engine/experiments'
import { REAGENTS } from '../../lab/engine/substances'
import { LabSession } from '../../lab/engine/session'
import { submitResult, flushOutbox } from '../../lab/engine/labApi'
import { BoardTexture } from '../../lab/scene/textures'
import { voice } from '../../lab/engine/voice'
import { QUALITY, detectQuality, saveQuality } from '../../lab/scene/quality'
import { StepsPanel, TeacherBubble, CameraPip, ReagentPicker, MeasureTable, ResultModal, GestureGuide } from '../../lab/ui/Hud'

const CAMERAS = {
  chem: { position: [0.02, 1.33, 0.74], target: [0.04, 0.93, -0.1] },
  ohm: { position: [0.04, 1.3, 0.62], target: [0.06, 0.9, -0.1] },
  pendulum: { position: [0.02, 1.42, 1.1], target: [0.04, 1.32, -0.14] },
}
const WORK = {
  chem: { mode: 'table', x: 0.72, zNear: 0.22, zFar: -0.36, yLow: 0.08, yHigh: 0.26 },
  ohm: { mode: 'table', x: 0.5, zNear: 0.22, zFar: -0.32, yLow: 0.05, yHigh: 0.2 },
  pendulum: { mode: 'vertical', x: 0.45, zNear: 0.1, zFar: -0.25, yLow: 0.1, yHigh: 0.85 },
}

const readPref = (k, fb) => { try { const v = localStorage.getItem(k); return v == null ? fb : v === '1' } catch { return fb } }
const writePref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0') } catch { /* */ } }

export default function LabRun() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const exp = getExperiment(slug)
  const assignmentId = params.get('assignment')
  const mode = slug === 'free' ? 'free' : assignmentId ? 'assignment' : 'practice'

  const store = useMemo(() => createLabStore(), [])
  const [qualityKey, setQualityKey] = useState(detectQuality)
  const quality = QUALITY[qualityKey]
  const board = useMemo(() => new BoardTexture(), [])
  useEffect(() => () => board.dispose(), [board])

  const videoRef = useRef(null)
  const trackerRef = useRef(null)
  const [cameraOn, setCameraOn] = useState(() => readPref('labCamera', true))
  const [headLook, setHeadLook] = useState(() => readPref('labHeadLook', true))
  const [skinHands, setSkinHands] = useState(() => readPref('labSkinHands', true))
  const [tracking, setTracking] = useState({ ...store.tracking })

  const [run, setRun] = useState(0)
  const sessionRef = useRef(null)
  if (!sessionRef.current && exp) sessionRef.current = new LabSession(exp, { assignmentId })
  const [hud, setHud] = useState({ stepIndex: 0, mistakes: 0 })
  const [elapsed, setElapsed] = useState(0)
  const [teacher, setTeacher] = useState(null)
  const [selected, setSelected] = useState(() => (slug === 'free' ? ['CuSO4', 'NaOH', 'PHTH', 'HCl'] : []))
  const [showPicker, setShowPicker] = useState(false)
  const [showGuide, setShowGuide] = useState(() => !readPref('labGuideSeen', false))
  const [stepsCollapsed, setStepsCollapsed] = useState(() => window.innerWidth < 640)
  const [result, setResult] = useState(null)
  const [submit, setSubmit] = useState(null)
  const [rows, setRows] = useState([])
  const [heaterOn, setHeaterOn] = useState(false)
  const [switchOn, setSwitchOn] = useState(false)
  const benchApi = useRef(null)
  const hintedStep = useRef(-1)

  // Matn pufakchada ko'rinadi va (kalit bo'lsa) o'zbekcha ovozda aytiladi
  const say = useCallback((text, mood = 'neutral', key = null, priority = 'normal') => {
    setTeacher({ id: Date.now() + Math.random(), text, mood })
    voice.say(key, text, { priority })
  }, [])
  const [voiceState, setVoiceState] = useState({ speaking: false, enabled: voice.enabled })
  useEffect(() => voice.onChange(setVoiceState), [])
  useEffect(() => () => voice.stop(), [])
  const grabbedRef = useRef(new Set())

  // ── Kamera / qo'l kuzatuvi ────────────────────────────────────────────────
  useEffect(() => {
    if (!cameraOn || !videoRef.current) return
    const t = new VisionTracker(store)
    trackerRef.current = t
    t.start(videoRef.current)
    return () => { t.stop(); trackerRef.current = null }
  }, [cameraOn, store])
  useEffect(() => { store.settings.headLook = headLook }, [headLook, store])
  useEffect(() => { store.settings.handStyle = skinHands ? 'skin' : 'glove' }, [skinHands, store])
  useEffect(() => {
    const id = setInterval(() => setTracking({ ...store.tracking }), 400)
    return () => clearInterval(id)
  }, [store])
  useEffect(() => {
    if (tracking.status === 'nocamera') say(`${tracking.error} — sichqoncha yoki barmoq bilan boshqarishingiz mumkin.`, 'neutral', 'misc_nocamera')
  }, [tracking.status]) // eslint-disable-line

  // ── Sessiya ───────────────────────────────────────────────────────────────
  const finish = useCallback(() => {
    const s = sessionRef.current
    const r = s.result()
    setResult(r)
    setSubmit('sending')
    say(`Ajoyib! Tajriba yakunlandi. Bahoyingiz: ${r.score}.`, 'happy', `done_${s.exp.slug}`, 'high')
    voice.say(`score_${r.score}`, `Bahoyingiz: ${r.score}.`)
    submitResult(r).then(x => setSubmit(x.status)).catch(() => setSubmit('queued'))
  }, [say])

  const evaluate = useCallback(snap => {
    const s = sessionRef.current
    if (!s || mode === 'free' || s.completed) return
    const adv = s.evaluate(snap)
    if (adv.length) {
      setHud({ stepIndex: s.stepIndex, mistakes: s.mistakes.length })
      if (s.completed) finish()
      else say(`${s.praise()} Keyingi qadam: ${s.currentStep.title}.`, 'happy', `next_${s.exp.slug}_${s.stepIndex}`)
    }
  }, [mode, finish, say])

  const mistake = useCallback((code, arg, voiceKey) => {
    const s = sessionRef.current
    if (!s || mode === 'free') return
    const text = s.mistake(code, arg)
    if (text) { setHud({ stepIndex: s.stepIndex, mistakes: s.mistakes.length }); say(text, 'warn', voiceKey || `mk_${code}`, 'high') }
  }, [mode, say])

  const onSnapshot = useCallback(snap => {
    if (exp?.bench !== 'chem' && snap.measurements && snap.measurements.length !== rows.length) setRows(snap.measurements)
    if (exp?.bench === 'chem') setHeaterOn(!!snap.heaterOn)
    if (exp?.bench === 'ohm') setSwitchOn(!!snap.switchOn)
    evaluate(snap)
  }, [exp, rows.length, evaluate])

  const onEvent = useCallback(ev => {
    switch (ev.type) {
      case 'say': say(ev.text, 'neutral', ev.key || null); break
      case 'reaction': {
        if (ev.id === 'excess_acid' && exp?.slug === 'neutralization') mistake('excess_acid')
        else if (REACTION_TEXT[ev.id]) say(REACTION_TEXT[ev.id], ev.id === 'excess_acid' ? 'warn' : 'happy', `rx_${ev.id}`, 'high')
        break
      }
      case 'use': {
        const r = REAGENTS[ev.reagent]
        if (mode === 'assignment' && exp?.reagents && !exp.reagents.includes(ev.reagent)) mistake('wrong_reagent', r ? (r.kind === 'drops' ? r.formula.toLowerCase() : r.formula) : ev.reagent, `mk_wrong_${ev.reagent}`)
        else if (mode !== 'free') {
          const s = sessionRef.current
          const text = s?.checkOrder(ev.reagent)
          if (text) { setHud({ stepIndex: s.stepIndex, mistakes: s.mistakes.length }); say(text, 'warn', 'mk_order', 'high') }
        }
        break
      }
      case 'mistake': mistake(ev.code); break
      case 'heater_on': say('Isitgich yoqildi. Haroratni kuzating.', 'neutral', 'misc_heater_on'); break
      case 'flask_on_heater': say("Kolba isitgich ustida. Endi isitgichni yoqing.", 'neutral', 'misc_flask_on_heater'); break
      case 'grab': {
        // birinchi marta olinganda — nima olganini aytadi
        const r = REAGENTS[ev.reagent]
        if (r && !grabbedRef.current.has(ev.reagent)) {
          grabbedRef.current.add(ev.reagent)
          say(`${r.formula} — ${r.name}. Kolba ustiga olib boring.`, 'neutral', `grab_${ev.reagent}`)
        }
        break
      }
      case 'measure':
        if (ev.m?.R) say(`Yozildi: U = ${ev.m.U} V, R = ${ev.m.R} Ω, I = ${ev.m.I.toFixed(3)} A. U/I = ${(ev.m.U / ev.m.I).toFixed(1)} Ω.`, 'happy', 'misc_measured')
        else if (ev.m?.L) say(`Yozildi: L = ${ev.m.L.toFixed(2)} m, T = ${ev.m.T.toFixed(2)} s (nazariy ${ev.m.Tth.toFixed(2)} s).`, 'happy', 'misc_measured')
        break
      case 'period': say(`Davr o'lchandi: T ≈ ${ev.T.toFixed(2)} s. «Yozib olish» ni bosing.`, 'neutral', 'misc_period'); break
      case 'resistor_in': say(`${ev.R} Ω rezistor ulandi.`, 'neutral', 'misc_resistor_in'); break
      case 'switch_on': if (sessionRef.current) say('Zanjir ulandi — asboblar ko\'rsatkichlariga qarang.', 'neutral', 'misc_switch_on'); break
      default: break
    }
  }, [exp, mode, mistake, say])

  // Kirish xabari va yordam
  useEffect(() => {
    if (!exp) return
    grabbedRef.current = new Set()
    if (mode === 'free') say("Erkin laboratoriyaga xush kelibsiz! Reaktivlar omboridan istalgan moddalarni oling va aralashtiring.", 'neutral', 'intro_free')
    else say(`Salom! Bugungi tajriba: «${exp.title}». Birinchi qadam: ${exp.steps[0].title}.`, 'neutral', `intro_${exp.slug}`)
    flushOutbox()
  }, [exp, mode, run]) // eslint-disable-line

  // vaqt + "qotib qolganda" maslahat
  useEffect(() => {
    const id = setInterval(() => {
      const s = sessionRef.current
      if (!s || mode === 'free') return
      setElapsed(s.elapsedSec)
      if (!s.completed && Date.now() - s.lastProgressAt > 28000 && hintedStep.current !== s.stepIndex) {
        hintedStep.current = s.stepIndex
        say(`Maslahat: ${s.currentStep.hint}`, 'neutral', `hint_${s.exp.slug}_${s.stepIndex}`)
      }
    }, 1000)
    return () => clearInterval(id)
  }, [mode, say, run])

  // Doska
  useEffect(() => {
    if (!exp) return
    board.draw({
      title: `TekshirAI LAB — ${exp.title}`,
      equation: exp.equation,
      equation2: exp.equation2,
      lines: exp.steps.map((st, i) => ({ text: st.title, done: i < hud.stepIndex, active: i === hud.stepIndex })),
      footer: hud.mistakes ? `Xatolar: ${hud.mistakes}` : null,
    })
  }, [exp, hud, board])

  const retry = () => {
    sessionRef.current?.reset()
    hintedStep.current = -1
    setHud({ stepIndex: 0, mistakes: 0 })
    setResult(null); setSubmit(null); setRows([])
    if (slug !== 'free' && exp?.bench === 'chem') setSelected([])
    setRun(r => r + 1)
  }

  const changeQuality = q => { setQualityKey(q); saveQuality(q) }
  const toggleCamera = () => setCameraOn(v => { writePref('labCamera', !v); return !v })
  const toggleHead = () => setHeadLook(v => { writePref('labHeadLook', !v); return !v })
  const toggleSkin = () => setSkinHands(v => { writePref('labSkinHands', !v); return !v })
  const closeGuide = () => { setShowGuide(false); writePref('labGuideSeen', true) }
  const backTo = () => navigate('/lab')

  if (!exp) {
    return (
      <div className="lab-root grid place-items-center">
        <div className="lab-panel p-6 text-center">
          <p className="text-white font-bold">Tajriba topilmadi</p>
          <button className="lab-btn lab-btn--primary mt-3" onClick={backTo}>Tajribalar ro'yxati</button>
        </div>
      </div>
    )
  }

  const bench = exp.bench
  const camera = CAMERAS[bench]

  return (
    <div className="lab-root">
      <LabCanvas key={`${qualityKey}`} store={store} quality={quality} boardTexture={board.texture} camera={camera} workArea={WORK[bench]}>
        {bench === 'chem' && <ChemBench key={run} quality={quality} selected={selected} experiment={exp} mode={mode} apiRef={benchApi} onEvent={onEvent} onSnapshot={onSnapshot} />}
        {bench === 'ohm' && <OhmBench key={run} apiRef={benchApi} onEvent={onEvent} onSnapshot={onSnapshot} />}
        {bench === 'pendulum' && <PendulumBench key={run} apiRef={benchApi} onEvent={onEvent} onSnapshot={onSnapshot} />}
      </LabCanvas>

      {/* chap yuqori */}
      <div className="absolute left-3 top-3 z-20 flex flex-col gap-2 max-h-[calc(100vh-100px)]">
        <div className="flex items-center gap-2">
          <button className="lab-btn" onClick={backTo}><ArrowLeft className="w-4 h-4" />Orqaga</button>
          <div className="lab-panel px-3 py-1.5 hidden sm:block">
            <div className="text-[13px] font-extrabold tracking-[0.16em] text-sky-300">TEKSHIR<span className="text-white">AI</span> <span className="text-slate-400 tracking-normal font-bold">LAB</span></div>
          </div>
        </div>
        {mode !== 'free'
          ? <StepsPanel exp={exp} stepIndex={hud.stepIndex} mistakes={hud.mistakes} elapsed={elapsed} mode={mode} collapsed={stepsCollapsed} onToggle={() => setStepsCollapsed(c => !c)} />
          : <div className="lab-panel p-3 w-[280px]"><h2 className="text-[15px] font-extrabold text-white">🧫 Erkin laboratoriya</h2><p className="mt-1 text-[12px] text-slate-300">Baho qo'yilmaydi. Masalan: AgNO₃ + NaCl, FeCl₃ + NaOH, Na₂CO₃ + HCl ni sinab ko'ring.</p></div>}
      </div>

      {/* o'ng yuqori */}
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-2 items-end">
        <CameraPip videoRef={videoRef} store={store} tracking={tracking} cameraOn={cameraOn} onToggleCamera={toggleCamera}
          headLook={headLook} onToggleHead={toggleHead} onRecalibrate={() => trackerRef.current?.recalibrate()}
          skinHands={skinHands} onToggleSkin={toggleSkin} />
        {bench !== 'chem' && <MeasureTable kind={bench} rows={rows} />}
      </div>

      {/* o'ng past — AI o'qituvchi */}
      <div className="absolute right-3 bottom-20 z-20">
        <TeacherBubble message={teacher} speaking={voiceState.speaking} voiceOn={voiceState.enabled} onToggleVoice={() => voice.setEnabled(!voiceState.enabled)} />
      </div>

      {/* pastki asboblar paneli */}
      <div className="absolute left-1/2 -translate-x-1/2 bottom-3 z-20 max-w-[calc(100vw-24px)]">
        <div className="lab-panel flex items-center gap-1.5 p-1.5 overflow-x-auto lab-scroll">
          {bench === 'chem' && (
            <>
              <button className="lab-btn lab-btn--primary" onClick={() => setShowPicker(true)}><FlaskConical className="w-4 h-4" />Reaktivlar ombori</button>
              <button className="lab-btn" onClick={() => benchApi.current?.resetFlask()}><Droplets className="w-4 h-4" />Kolbani yuvish</button>
              <button className={`lab-btn ${heaterOn ? 'lab-btn--warn' : ''}`} onClick={() => benchApi.current?.toggleHeater()}><Flame className="w-4 h-4" />{heaterOn ? "Isitgich: yoniq" : 'Isitgich'}</button>
            </>
          )}
          {bench === 'ohm' && (
            <>
              <button className="lab-btn" onClick={() => benchApi.current?.voltage(-1)} aria-label="Kuchlanishni kamaytirish"><Minus className="w-4 h-4" />U</button>
              <button className="lab-btn" onClick={() => benchApi.current?.voltage(1)} aria-label="Kuchlanishni oshirish"><Plus className="w-4 h-4" />U</button>
              <button className={`lab-btn ${switchOn ? 'lab-btn--on' : ''}`} onClick={() => benchApi.current?.toggleSwitch()}><Power className="w-4 h-4" />{switchOn ? 'Kalit: yopiq' : 'Kalit: ochiq'}</button>
              <button className="lab-btn lab-btn--primary" onClick={() => benchApi.current?.record()}><ClipboardList className="w-4 h-4" />Yozib olish</button>
            </>
          )}
          {bench === 'pendulum' && (
            <>
              <button className="lab-btn" onClick={() => benchApi.current?.length(-0.05)} aria-label="Ipni qisqartirish"><Minus className="w-4 h-4" />L</button>
              <button className="lab-btn" onClick={() => benchApi.current?.length(0.05)} aria-label="Ipni uzaytirish"><Plus className="w-4 h-4" />L</button>
              <button className="lab-btn lab-btn--primary" onClick={() => benchApi.current?.record()}><ClipboardList className="w-4 h-4" />Yozib olish</button>
            </>
          )}
          <span className="w-px h-6 bg-white/10 mx-1" />
          <button className="lab-btn" onClick={retry}><RotateCcw className="w-4 h-4" />Qayta bajarish</button>
          <button className="lab-btn" onClick={() => setShowGuide(true)} aria-label="Boshqaruv qo'llanmasi"><HelpCircle className="w-4 h-4" /></button>
          <label className="lab-btn !py-1.5" title="Grafika sifati">
            <Gauge className="w-4 h-4" />
            <select value={qualityKey} onChange={e => changeQuality(e.target.value)} className="bg-transparent text-[12px] font-bold outline-none cursor-pointer" aria-label="Grafika sifati">
              {Object.entries(QUALITY).map(([k, v]) => <option key={k} value={k} className="text-slate-900">{v.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {showPicker && <ReagentPicker selected={selected} onClose={() => setShowPicker(false)} onApply={ids => { setSelected(ids); setShowPicker(false) }} />}
      {showGuide && <GestureGuide bench={bench} onClose={closeGuide} />}
      {result && <ResultModal exp={exp} result={result} submit={submit} onRetry={retry} onContinue={() => setResult(null)} onExit={backTo} />}
    </div>
  )
}
