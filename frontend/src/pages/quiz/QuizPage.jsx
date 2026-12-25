// "Xatodan xotiraga": quiz agent -> mnemonic agent -> retry round -> before/after summary.
// Mobile-first; also runs inside the Telegram Mini App.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Brain, Sparkles, Trophy, Flame, Zap, RotateCcw, Home, ArrowRight, Target, Lightbulb } from 'lucide-react'
import QuizPlay from './QuizPlay'
import { SUBJECTS, MNEMONIC_TYPES, startQuiz, submitQuiz, fetchMnemonics, submitRetry, fetchHistory } from './quizApi'
import './quiz.css'

const STEPS = [
  { icon: Target, title: "O'yna", text: '6 ta savol, tezlik uchun ball' },
  { icon: Brain, title: 'Eslab qol', text: 'Har bir xato — mnemonika' },
  { icon: RotateCcw, title: 'Qayta sina', text: "Natija qanday o'sdi" },
]

function Spinner({ text }) {
  return (
    <div className="xq-screen xq-play-bg text-white grid place-items-center px-6">
      <div className="text-center">
        <div className="mx-auto w-14 h-14 rounded-full border-4 border-white/15 border-t-sky-300 animate-spin" />
        <p className="mt-5 text-base font-semibold">{text}</p>
        <p className="mt-1 text-xs text-white/60">Odatda bir necha soniya oladi</p>
      </div>
    </div>
  )
}

function ErrorBox({ message, onRetry, onBack }) {
  return (
    <div className="xq-screen app-bg grid place-items-center px-6">
      <div className="glass-card max-w-sm w-full rounded-3xl p-6 text-center">
        <p className="text-base font-bold text-gray-800">Nimadir xato ketdi</p>
        <p className="mt-2 text-sm text-gray-500">{message}</p>
        <div className="mt-5 grid gap-2">
          <button onClick={onRetry} className="w-full rounded-2xl bg-primary-600 text-white font-bold py-3">Qayta urinish</button>
          <button onClick={onBack} className="btn-secondary w-full rounded-2xl">Orqaga qaytish</button>
        </div>
      </div>
    </div>
  )
}

function Countdown({ subject, onDone }) {
  const [n, setN] = useState(3)
  useEffect(() => {
    if (n === 0) { onDone(); return }
    const t = setTimeout(() => setN(n - 1), 750)
    return () => clearTimeout(t)
  }, [n, onDone])
  return (
    <div className="xq-screen xq-play-bg text-white grid place-items-center">
      <div className="text-center">
        <p className="text-sm font-semibold text-white/70">{subject?.emoji} {subject?.label}</p>
        <p key={n} className="xq-count mt-4 text-8xl font-black tabular-nums">{n || ''}</p>
      </div>
    </div>
  )
}

function ScoreRing({ value }) {
  const r = 52
  const c = 2 * Math.PI * r
  const [shown, setShown] = useState(0)
  useEffect(() => { const t = setTimeout(() => setShown(value), 80); return () => clearTimeout(t) }, [value])
  return (
    <svg viewBox="0 0 120 120" className="w-36 h-36 -rotate-90" aria-hidden="true">
      <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="10" />
      <circle cx="60" cy="60" r={r} fill="none" stroke="#fbbf24" strokeWidth="10" strokeLinecap="round"
        className="xq-ring" strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)} />
    </svg>
  )
}

export default function QuizPage() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState('setup')   // setup | loading | countdown | play | submitting | results | mnemonics | retry | summary | error
  const [subjectKey, setSubjectKey] = useState(() => sessionStorage.getItem('xqSubject') || 'biologiya')
  const [topic, setTopic] = useState('')
  const [quiz, setQuiz] = useState(null)
  const [result, setResult] = useState(null)
  const [mnem, setMnem] = useState(null)       // { items, retry_questions } | null while loading
  const [mnemError, setMnemError] = useState('')
  const [cardIdx, setCardIdx] = useState(0)
  const [summary, setSummary] = useState(null)
  const [error, setError] = useState(null)     // { message, retry }
  const [history, setHistory] = useState([])
  const mnemPromise = useRef(null)

  const subject = SUBJECTS.find(s => s.key === subjectKey) || SUBJECTS[0]
  const grade = localStorage.getItem('studentGrade')

  useEffect(() => { fetchHistory(3).then(setHistory) }, [])

  const goHome = useCallback(() => navigate('/student'), [navigate])

  // Telegram BackButton: leave the game to the student home
  useEffect(() => {
    const tg = window.Telegram?.WebApp
    if (!tg?.BackButton || !tg.isVersionAtLeast?.('6.1')) return
    tg.BackButton.show()
    tg.BackButton.onClick(goHome)
    return () => { tg.BackButton.offClick(goHome) }
  }, [goHome])

  const begin = async () => {
    sessionStorage.setItem('xqSubject', subjectKey)
    setPhase('loading')
    setResult(null); setMnem(null); setMnemError(''); setSummary(null); setCardIdx(0)
    mnemPromise.current = null
    try {
      const data = await startQuiz(subjectKey, topic)
      setQuiz(data)
      setPhase('countdown')
    } catch (e) {
      setError({ message: e.message, retry: begin })
      setPhase('error')
    }
  }

  const loadMnemonics = useCallback((attemptId) => {
    if (!mnemPromise.current) {
      setMnemError('')
      mnemPromise.current = fetchMnemonics(attemptId)
        .then(d => { setMnem(d); return d })
        .catch(e => { mnemPromise.current = null; setMnemError(e.message); throw e })
    }
    return mnemPromise.current
  }, [])

  const finishMain = async (answers) => {
    setPhase('submitting')
    const send = async () => {
      try {
        const data = await submitQuiz(quiz.attempt_id, answers)
        setResult(data)
        setPhase('results')
        fetchHistory(3).then(setHistory)
        // Start the mnemonic agent right away so cards are ready when the student taps
        if (data.mistakes?.length) loadMnemonics(quiz.attempt_id).catch(() => {})
      } catch (e) {
        setError({ message: e.message, retry: () => { setPhase('submitting'); send() } })
        setPhase('error')
      }
    }
    send()
  }

  const finishRetry = async (answers) => {
    setPhase('submitting')
    const send = async () => {
      try {
        setSummary(await submitRetry(quiz.attempt_id, answers))
        setPhase('summary')
      } catch (e) {
        setError({ message: e.message, retry: () => { setPhase('submitting'); send() } })
        setPhase('error')
      }
    }
    send()
  }

  const startCountdownDone = useCallback(() => setPhase('play'), [])

  // ---------------- render ----------------
  if (phase === 'error') return <ErrorBox message={error?.message} onRetry={() => error?.retry?.()} onBack={() => setPhase(result ? 'results' : 'setup')} />
  if (phase === 'loading') return <Spinner text={`${subject.label} bo'yicha savollar tayyorlanmoqda…`} />
  if (phase === 'submitting') return <Spinner text="Natija hisoblanmoqda…" />
  if (phase === 'countdown') return <Countdown subject={subject} onDone={startCountdownDone} />
  if (phase === 'play') return <QuizPlay key="main" questions={quiz.questions} label="Viktorina" onFinish={finishMain} />
  if (phase === 'retry') return <QuizPlay key="retry" questions={mnem.retry_questions} label="Qayta sinov" onFinish={finishRetry} />

  if (phase === 'results' && result) {
    const mistakes = result.mistakes?.length || 0
    return (
      <div className="xq-screen xq-play-bg text-white">
        <div className="max-w-lg mx-auto px-5 pt-8 pb-10 text-center">
          <p className="text-sm font-semibold text-white/70">{subject.emoji} {subject.label}{quiz.topic ? ` · ${quiz.topic}` : ''}</p>
          <div className="relative mx-auto mt-6 w-36 h-36 xq-pop">
            <ScoreRing value={result.score || 0} />
            <div className="absolute inset-0 grid place-items-center">
              <div>
                <p className="text-4xl font-black tabular-nums">{result.correct}/{result.total}</p>
                <p className="text-xs text-white/60 mt-0.5">to'g'ri javob</p>
              </div>
            </div>
          </div>
          <h1 className="mt-5 text-2xl font-extrabold">
            {mistakes === 0 ? 'Mukammal! Hammasi to\'g\'ri' : result.score >= 70 ? 'Ajoyib natija!' : result.score >= 40 ? 'Yaxshi urinish!' : 'Boshlanishi zo\'r!'}
          </h1>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/[0.07] border border-white/10 py-3">
              <p className="flex items-center justify-center gap-1 text-xl font-extrabold tabular-nums"><Zap className="w-4 h-4 text-sky-300" />{result.points}</p>
              <p className="text-[11px] text-white/60 mt-0.5">ball</p>
            </div>
            <div className="rounded-2xl bg-white/[0.07] border border-white/10 py-3">
              <p className="flex items-center justify-center gap-1 text-xl font-extrabold tabular-nums"><Flame className="w-4 h-4 text-amber-300" />{result.best_streak}</p>
              <p className="text-[11px] text-white/60 mt-0.5">eng uzun seriya</p>
            </div>
          </div>

          {mistakes > 0 ? (
            <div className="mt-6 rounded-3xl bg-white text-slate-900 p-5 text-left xq-enter">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 grid place-items-center"><Brain className="w-6 h-6 text-amber-600" /></div>
                <div>
                  <p className="font-extrabold">{mistakes} ta xatoni xotiraga aylantiramiz</p>
                  <p className="text-xs text-slate-500">Har biriga esda qoladigan mnemonika, keyin qayta sinov</p>
                </div>
              </div>
              <button onClick={() => { setCardIdx(0); setPhase('mnemonics'); loadMnemonics(quiz.attempt_id).catch(() => {}) }}
                className="mt-4 w-full flex items-center justify-center gap-2 rounded-2xl bg-primary-600 hover:bg-primary-700 text-white font-bold py-3.5 active:scale-[0.98] transition">
                <Sparkles className="w-4 h-4" /> Xatolarni eslab qolish
              </button>
            </div>
          ) : (
            <p className="mt-6 text-sm text-white/70">Xato yo'q — boshqa fan yoki mavzuni sinab ko'ring.</p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={() => setPhase('setup')} className="rounded-2xl bg-white/10 hover:bg-white/15 py-3 text-sm font-semibold flex items-center justify-center gap-1.5"><RotateCcw className="w-4 h-4" /> Yana o'ynash</button>
            <button onClick={goHome} className="rounded-2xl bg-white/10 hover:bg-white/15 py-3 text-sm font-semibold flex items-center justify-center gap-1.5"><Home className="w-4 h-4" /> Bosh sahifa</button>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'mnemonics') {
    if (!mnem) {
      if (mnemError) {
        return <ErrorBox message={mnemError} onRetry={() => loadMnemonics(quiz.attempt_id).catch(() => {})} onBack={() => setPhase('results')} />
      }
      return <Spinner text="Mnemonika agenti xatolaringiz uchun eslatma tuzmoqda…" />
    }
    const items = mnem.items || []
    const card = items[cardIdx]
    if (!card) return <ErrorBox message="Xatolar ro'yxatini ochib bo'lmadi." onRetry={() => setCardIdx(0)} onBack={() => setPhase('results')} />
    const last = cardIdx === items.length - 1
    return (
      <div className="xq-screen bg-gradient-to-b from-amber-50 via-white to-white">
        <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
          <div className="flex items-center justify-between">
            <button onClick={() => setPhase('results')} className="icon-btn -ml-2" aria-label="Natijaga qaytish"><ArrowLeft className="w-5 h-5" /></button>
            <p className="text-sm font-bold text-slate-700">Xato {cardIdx + 1}/{items.length}</p>
            <div className="flex gap-1">
              {items.map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === cardIdx ? 'w-5 bg-amber-500' : 'w-1.5 bg-amber-200'}`} />)}
            </div>
          </div>

          <div key={cardIdx} className="xq-enter mt-4">
            <p className="text-sm text-slate-500 leading-snug">{card.question}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-danger-50 border border-danger-100 px-3.5 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-danger-600">Sizning javobingiz</p>
                <p className={`mt-0.5 text-sm font-semibold text-danger-600 ${card.wrong_answer ? 'line-through decoration-2' : ''}`}>{card.wrong_answer || 'Javob berilmadi — vaqt tugadi'}</p>
              </div>
              <div className="rounded-2xl bg-success-50 border border-success-100 px-3.5 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-success-600">To'g'ri javob</p>
                <p className="mt-0.5 text-base font-extrabold text-success-700">{card.correct_answer}</p>
              </div>
            </div>

            <div className="mt-4 rounded-3xl bg-slate-900 text-white p-6 shadow-xl shadow-amber-900/10 relative overflow-hidden">
              <div className="absolute -right-6 -top-6 w-28 h-28 rounded-full bg-amber-400/20 blur-2xl" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 text-amber-300 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">
                <Brain className="w-3.5 h-3.5" /> {MNEMONIC_TYPES[card.mnemonic?.type] || 'Mnemonika'}
              </span>
              <p className="xq-pop mt-4 text-4xl" aria-hidden="true">{card.mnemonic?.emoji}</p>
              <p className="mt-3 text-xl sm:text-2xl font-extrabold leading-snug">{card.mnemonic?.text}</p>
            </div>

            {card.explanation && (
              <div className="glass-card mt-3 flex items-start gap-2 rounded-2xl px-4 py-3">
                <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-slate-600 leading-relaxed">{card.explanation}</p>
              </div>
            )}
          </div>

          <div className="mt-5 grid grid-cols-[auto,1fr] gap-2">
            <button disabled={cardIdx === 0} onClick={() => setCardIdx(i => i - 1)}
              className="btn-secondary rounded-2xl px-4 py-3.5" aria-label="Oldingi xato">
              <ArrowLeft className="w-4 h-4" />
            </button>
            {last ? (
              <button onClick={() => setPhase('retry')}
                className="rounded-2xl bg-primary-600 hover:bg-primary-700 text-white font-bold py-3.5 flex items-center justify-center gap-2 active:scale-[0.98] transition">
                <RotateCcw className="w-4 h-4" /> Qayta sinab ko'rish
              </button>
            ) : (
              <button onClick={() => setCardIdx(i => i + 1)}
                className="rounded-2xl bg-slate-900 text-white font-bold py-3.5 flex items-center justify-center gap-2 active:scale-[0.98] transition">
                Eslab qoldim, keyingisi <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'summary' && summary) {
    const b = summary.before, a = summary.after
    const fixed = summary.retry_correct || 0
    return (
      <div className="xq-screen xq-play-bg text-white">
        <div className="max-w-lg mx-auto px-5 pt-10 pb-10">
          <div className="text-center xq-pop">
            <div className="mx-auto w-16 h-16 rounded-3xl bg-amber-400/20 grid place-items-center"><Trophy className="w-8 h-8 text-amber-300" /></div>
            <h1 className="mt-4 text-2xl font-extrabold">{fixed === summary.retry_total ? 'Xatolar xotiraga aylandi!' : 'Katta qadam!'}</h1>
            <p className="mt-1 text-sm text-white/70">{summary.retry_total} ta xatodan {fixed} tasini endi to'g'ri topdingiz</p>
          </div>
          <div className="mt-8 grid gap-4">
            {[{ label: 'Oldin', v: b, color: 'bg-white/40' }, { label: 'Keyin', v: a, color: 'bg-success-400' }].map(row => (
              <div key={row.label}>
                <div className="flex justify-between text-sm font-semibold">
                  <span className="text-white/80">{row.label}</span>
                  <span className="tabular-nums">{row.v.correct}/{row.v.total} · {Math.round(row.v.score)}%</span>
                </div>
                <div className="mt-1.5 h-3.5 rounded-full bg-white/10 overflow-hidden">
                  <div className={`xq-bar h-full rounded-full ${row.color}`} style={{ width: `${Math.max(row.v.score, 2)}%` }} />
                </div>
              </div>
            ))}
          </div>
          {a.score > b.score && (
            <p className="mt-6 text-center text-lg font-extrabold text-success-300">+{Math.round(a.score - b.score)}% o'sish</p>
          )}
          <div className="mt-8 grid gap-2">
            <button onClick={() => setPhase('setup')} className="w-full rounded-2xl bg-white text-primary-700 font-bold py-3.5 flex items-center justify-center gap-2"><RotateCcw className="w-4 h-4" /> Yana o'ynash</button>
            <button onClick={goHome} className="w-full rounded-2xl bg-white/10 hover:bg-white/15 font-semibold py-3.5 flex items-center justify-center gap-2"><Home className="w-4 h-4" /> Bosh sahifa</button>
          </div>
        </div>
      </div>
    )
  }

  // ---------------- setup ----------------
  return (
    <div className="xq-screen app-bg">
      <header className="glass-nav sticky top-0 z-10 px-4 py-2 border-t-4 border-t-primary-600">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <button onClick={goHome} className="icon-btn -ml-2" aria-label="Bosh sahifaga qaytish"><ArrowLeft className="w-5 h-5" /></button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-primary-800 leading-tight">Xatodan xotiraga</h1>
            <p className="text-xs text-slate-500 truncate">Har bir xato esda qoladigan bilimga aylanadi</p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-5">
        <div className="grid grid-cols-3 gap-2">
          {STEPS.map((s, i) => (
            <div key={s.title} className="glass-card rounded-2xl px-2.5 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-amber-300 text-primary-900 text-[11px] font-black grid place-items-center">{i + 1}</span>
                <s.icon className="w-4 h-4 text-primary-600" />
              </div>
              <p className="mt-1.5 text-xs font-bold text-slate-900">{s.title}</p>
              <p className="text-[10px] text-slate-500 leading-tight mt-0.5">{s.text}</p>
            </div>
          ))}
        </div>

        <section>
          <h2 className="text-sm font-bold text-slate-800 mb-2">Fanni tanlang</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {SUBJECTS.map(s => {
              const active = s.key === subjectKey
              return (
                <button key={s.key} onClick={() => { setSubjectKey(s.key); setTopic('') }} aria-pressed={active}
                  className={`flex items-center gap-2.5 rounded-2xl px-3 py-3 min-h-[56px] text-left border transition active:scale-[0.98]
                    ${active ? 'bg-primary-600 border-primary-700 text-white shadow-md shadow-primary-600/20' : 'bg-white/70 border-white text-slate-800 hover:border-primary-300 shadow-sm'}`}>
                  <span className={`w-10 h-10 rounded-xl grid place-items-center text-xl ${active ? 'bg-white/20' : 'bg-slate-100'}`}>{s.emoji}</span>
                  <span className="text-sm font-bold">{s.label}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section>
          <h2 className="text-sm font-bold text-slate-800 mb-2">Mavzu <span className="font-normal text-slate-400">(ixtiyoriy)</span></h2>
          <div className="flex flex-wrap gap-2">
            {['', ...subject.topics].map(t => (
              <button key={t || 'mix'} onClick={() => setTopic(t)} aria-pressed={topic === t}
                className={`rounded-full px-3.5 min-h-[36px] text-xs font-semibold border transition
                  ${topic === t ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-white/70 border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                {t || 'Aralash'}
              </button>
            ))}
          </div>
        </section>

        <button onClick={begin}
          className="w-full rounded-2xl bg-primary-600 hover:bg-primary-700 text-white font-extrabold py-4 text-base flex items-center justify-center gap-2 shadow-lg shadow-primary-600/25 active:scale-[0.98] transition">
          <Sparkles className="w-5 h-5" /> O'yinni boshlash
        </button>
        <p className="text-center text-xs text-slate-500 -mt-2">
          {grade ? `${grade}-sinf darajasida` : 'Sinfingizga mos'} · 6 ta savol · har biriga 20 soniya
        </p>

        {history.length > 0 && (
          <section>
            <h2 className="text-sm font-bold text-gray-800 mb-2">Oxirgi o'yinlar</h2>
            <div className="space-y-2">
              {history.map(h => (
                <div key={h.id} className="glass-card flex items-center justify-between rounded-2xl px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{h.subject_label}{h.topic ? ` · ${h.topic}` : ''}</p>
                    <p className="text-[11px] text-gray-400">
                      {h.correct}/{h.total} to'g'ri{h.retry_total ? ` · qayta sinovda ${h.retry_correct}/${h.retry_total}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-primary-600 tabular-nums">{h.points} ball</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
