// One quiz round (main game or the retry round): timer bar, A/B/C/D answers,
// speed points, streaks and an explanation sheet after each answer.
import { useEffect, useRef, useState, useCallback } from 'react'
import { Flame, Zap, Check, X, ArrowRight } from 'lucide-react'
import { answerPoints, haptic } from './quizApi'

const LETTERS = ['A', 'B', 'C', 'D']

export default function QuizPlay({ questions, label, onFinish }) {
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState(undefined)   // undefined = not answered, null = time ran out
  const [elapsed, setElapsed] = useState(0)
  const [points, setPoints] = useState(0)
  const [streak, setStreak] = useState(0)
  const [lastGain, setLastGain] = useState(0)
  const answersRef = useRef([])
  const startRef = useRef(performance.now())
  const nextBtnRef = useRef(null)

  const q = questions[index]
  const limitS = q?.time_limit_s || 20
  const answered = chosen !== undefined
  const isCorrect = answered && chosen === q.correct_index
  const remaining = Math.max(0, Math.ceil(limitS - elapsed / 1000))

  const answer = useCallback((choice) => {
    if (chosen !== undefined) return
    const timeMs = Math.round(performance.now() - startRef.current)
    const ok = choice !== null && choice === q.correct_index
    const newStreak = ok ? streak + 1 : 0
    const gain = answerPoints(ok, timeMs, newStreak, limitS)
    answersRef.current.push({ id: q.id, chosen_index: choice, time_ms: Math.min(timeMs, limitS * 1000) })
    setChosen(choice)
    setStreak(newStreak)
    setPoints(p => p + gain)
    setLastGain(gain)
    haptic(ok ? 'success' : 'error')
  }, [chosen, q, streak, limitS])

  // Timer: tick while unanswered, auto-answer "null" when time runs out
  useEffect(() => {
    if (answered) return
    startRef.current = performance.now()
    setElapsed(0)
    const id = setInterval(() => {
      const e = performance.now() - startRef.current
      setElapsed(e)
      if (e >= limitS * 1000) answer(null)
    }, 200)
    return () => clearInterval(id)
  }, [index, answered, limitS, answer])

  useEffect(() => { if (answered) nextBtnRef.current?.focus() }, [answered])

  const next = useCallback(() => {
    if (index + 1 >= questions.length) {
      onFinish(answersRef.current, { points })
      return
    }
    setIndex(i => i + 1)
    setChosen(undefined)
    setLastGain(0)
  }, [index, questions.length, onFinish, points])

  // Keyboard: 1-4 or A-D to answer, Enter to continue
  useEffect(() => {
    const onKey = (e) => {
      if (!answered) {
        const k = e.key.toUpperCase()
        const i = ['1', '2', '3', '4'].indexOf(k) >= 0 ? Number(k) - 1 : LETTERS.indexOf(k)
        if (i >= 0 && i < (q?.options.length || 0)) answer(i)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answered, q, answer, next])

  if (!q) return null
  const lowTime = !answered && remaining <= 5

  return (
    <div className="xq-screen xq-play-bg text-white flex flex-col">
      {/* Top bar */}
      <div className="max-w-lg w-full mx-auto px-4 pt-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-white/80">{label} · {index + 1}/{questions.length}</span>
          <div className="flex items-center gap-2">
            {streak >= 2 && (
              <span key={streak} className="xq-pop flex items-center gap-1 rounded-full bg-amber-400/15 text-amber-300 px-2.5 py-1 text-xs font-bold">
                <Flame className="w-3.5 h-3.5" /> {streak} ketma-ket
              </span>
            )}
            <span className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold tabular-nums">
              <Zap className="w-3.5 h-3.5 text-sky-300" /> {points}
            </span>
          </div>
        </div>

        {/* Timer bar */}
        <div className="mt-3 flex items-center gap-3">
          <div className="flex-1 h-2.5 rounded-full bg-white/10 overflow-hidden" role="progressbar"
            aria-label="Qolgan vaqt" aria-valuemin={0} aria-valuemax={limitS} aria-valuenow={remaining}>
            <div key={`t${index}`}
              className={`xq-timer-fill h-full rounded-full ${lowTime ? 'bg-rose-400' : 'bg-amber-300'} ${answered ? 'is-paused' : ''}`}
              style={{ '--xq-duration': `${limitS}s` }} />
          </div>
          <span className={`w-7 text-right text-sm font-bold tabular-nums ${lowTime ? 'text-rose-300' : 'text-white/80'}`}>{remaining}</span>
        </div>
      </div>

      {/* Question */}
      <div className="max-w-lg w-full mx-auto px-4 flex-1 flex flex-col">
        <div key={`q${index}`} className="xq-enter mt-5 rounded-3xl bg-white text-slate-900 px-5 py-6 shadow-xl shadow-black/20">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-600 mb-2">{index + 1}-savol</p>
          <h2 className="text-lg sm:text-xl font-bold leading-snug">{q.question}</h2>
        </div>

        {/* Options */}
        <div className="mt-4 grid gap-2.5 pb-4">
          {q.options.map((opt, i) => {
            const isRight = answered && i === q.correct_index
            const isWrongPick = answered && i === chosen && !isRight
            const dim = answered && !isRight && !isWrongPick
            return (
              <button key={`${index}-${i}`} onClick={() => answer(i)} disabled={answered}
                className={`xq-enter group flex items-center gap-3 rounded-2xl px-3.5 py-3.5 text-left min-h-[56px] border transition-all duration-200
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300
                  ${isRight ? 'bg-success-500 border-success-400 text-white' : ''}
                  ${isWrongPick ? 'xq-shake bg-danger-500/90 border-danger-400 text-white' : ''}
                  ${dim ? 'opacity-40 bg-white/5 border-white/10' : ''}
                  ${!answered ? 'bg-white/[0.07] border-white/15 hover:bg-white/[0.12] active:scale-[0.98]' : ''}`}
                style={{ animationDelay: `${60 + i * 50}ms` }}>
                <span className={`flex-shrink-0 w-9 h-9 rounded-xl grid place-items-center text-sm font-extrabold
                  ${isRight || isWrongPick ? 'bg-white/25 text-white' : 'bg-sky-400/15 text-sky-200 border border-sky-300/30'}`}>
                  {isRight ? <Check className="w-5 h-5" /> : isWrongPick ? <X className="w-5 h-5" /> : LETTERS[i]}
                </span>
                <span className="text-[15px] font-semibold leading-snug">{opt}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Feedback sheet */}
      {answered && (
        <div className="xq-sheet sticky bottom-0 w-full">
          <div className="max-w-lg mx-auto bg-white text-slate-900 rounded-t-3xl px-5 pt-4 pb-5 shadow-2xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
            <div className="flex items-center justify-between">
              <p className={`text-base font-extrabold ${isCorrect ? 'text-success-600' : 'text-danger-600'}`}>
                {isCorrect ? 'Barakalla, to\'g\'ri!' : chosen === null ? 'Vaqt tugadi' : 'Bu safar xato'}
              </p>
              {isCorrect && <span className="xq-pop text-sm font-extrabold text-primary-600 tabular-nums">+{lastGain} ball</span>}
            </div>
            {!isCorrect && (
              <p className="mt-1 text-sm text-slate-700">
                To'g'ri javob: <b className="text-success-700">{q.options[q.correct_index]}</b>
              </p>
            )}
            {q.explanation && <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{q.explanation}</p>}
            <button ref={nextBtnRef} onClick={next}
              className="mt-4 w-full flex items-center justify-center gap-2 rounded-2xl bg-primary-600 hover:bg-primary-700 text-white font-bold py-3.5 active:scale-[0.98] transition focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-200">
              {index + 1 >= questions.length ? 'Natijani ko\'rish' : 'Keyingi savol'} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
